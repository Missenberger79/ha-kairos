"""Scheduler: Zeitprogramme planen und ausführen."""
from __future__ import annotations

import asyncio
import logging
from collections.abc import Callable
from datetime import datetime, timedelta

from homeassistant.core import HomeAssistant, callback, Event
from homeassistant.helpers.event import (
    async_call_later,
    async_track_point_in_time,
    async_track_state_change_event,
)
from homeassistant.util import dt as dt_util

from .const import (
    DOMAIN, WEEKDAYS,
    ACTION_TURN_ON, ACTION_TURN_OFF,
    ACTION_COVER_OPEN, ACTION_COVER_CLOSE, ACTION_COVER_POSITION,
)
from .models import Schedule
from .store import ScheduleStore
from .astro import resolve_schedule_time, resolve_timepoint

_LOGGER = logging.getLogger(__name__)

# ISO Wochentag-Mapping (weekday(): 0=Mo, 6=So)
WEEKDAY_ISO = {
    "mon": 0, "tue": 1, "wed": 2, "thu": 3,
    "fri": 4, "sat": 5, "sun": 6,
}


class KairosScheduler:
    """Verwaltet und führt alle Zeitprogramme aus."""

    def __init__(self, hass: HomeAssistant, store: ScheduleStore) -> None:
        self._hass = hass
        self._store = store
        self._cancel_callbacks: dict[str, list[Callable]] = {}
        # Window-Trigger: State-Listener pro Schedule-ID
        self._window_unsubs: dict[str, list[Callable]] = {}
        # Window-Trigger: Cancel-Callbacks für Fenster-Start/Ende-Timer
        self._window_timers: dict[str, list[Callable]] = {}
        # Auto-Stop-Timer (media_player) pro Entity
        self._stop_timers: dict[str, Callable] = {}
        self._daily_replan_cancel: Callable | None = None

    async def async_start(self) -> None:
        """Alle aktiven Zeitprogramme einplanen.

        Astro-Zeiten werden für jeden Tag direkt berechnet (helpers.sun),
        ein Listener auf sun.sun ist daher nicht mehr nötig.
        """
        await self._async_schedule_daily_replan()
        for schedule in self._store.get_all():
            if schedule.enabled:
                if schedule.schedule_time.time_type == "window":
                    await self._async_schedule_window(schedule)
                else:
                    await self._async_schedule_next(schedule)
        _LOGGER.debug("Scheduler gestartet, %d Zeitprogramme aktiv", len(self._store.get_all()))

    async def async_stop(self) -> None:
        """Alle geplanten Callbacks abbrechen."""
        for callbacks in self._cancel_callbacks.values():
            for cancel in callbacks:
                cancel()
        self._cancel_callbacks.clear()
        # Window-Listener aufräumen
        for unsubs in self._window_unsubs.values():
            for unsub in unsubs:
                unsub()
        self._window_unsubs.clear()
        for timers in self._window_timers.values():
            for cancel in timers:
                cancel()
        self._window_timers.clear()
        for cancel in self._stop_timers.values():
            cancel()
        self._stop_timers.clear()
        if self._daily_replan_cancel:
            self._daily_replan_cancel()
            self._daily_replan_cancel = None
        _LOGGER.debug("Scheduler gestoppt")

    async def async_unschedule(self, schedule_id: str) -> None:
        """Alle Timer und Listener eines Zeitprogramms entfernen (z.B. beim Löschen)."""
        await self._async_cancel_schedule(schedule_id)
        self._async_cancel_window(schedule_id)

    async def async_reload_schedule(self, schedule: Schedule) -> None:
        """Einzelnes Zeitprogramm neu einplanen (nach Create/Update/Enable)."""
        await self._async_cancel_schedule(schedule.id)
        self._async_cancel_window(schedule.id)
        if schedule.enabled:
            if schedule.schedule_time.time_type == "window":
                await self._async_schedule_window(schedule)
            else:
                await self._async_schedule_next(schedule)

    async def _async_cancel_schedule(self, schedule_id: str) -> None:
        """Bestehende Callbacks für ein Zeitprogramm abbrechen."""
        for cancel in self._cancel_callbacks.pop(schedule_id, []):
            cancel()

    async def _async_schedule_next(
        self, schedule: Schedule, after: datetime | None = None
    ) -> None:
        """Nächsten Ausführungszeitpunkt berechnen und einplanen."""
        now = after or dt_util.now()
        next_run = self._find_next_run(schedule, now)
        if next_run is None:
            _LOGGER.warning(
                "Kein nächster Ausführungszeitpunkt für '%s' gefunden", schedule.name
            )
            return

        # disabled_until überspringen: next_run vorwärts schieben bis außerhalb des Sperrzeitraums
        if schedule.disabled_until:
            until_date = dt_util.parse_date(schedule.disabled_until)
            if until_date is None:
                _LOGGER.warning(
                    "'%s': ungültiges disabled_until '%s' – wird ignoriert",
                    schedule.name, schedule.disabled_until,
                )
            elif next_run.date() <= until_date:
                # Direkt auf den Tag nach disabled_until springen
                skip_to = datetime(
                    until_date.year, until_date.month, until_date.day,
                    tzinfo=dt_util.DEFAULT_TIME_ZONE,
                ) + timedelta(days=1)
                next_run = self._find_next_run(schedule, skip_to)

        if next_run is None:
            return

        # next_trigger speichern + Karten benachrichtigen
        schedule.next_trigger = next_run.isoformat()
        await self._store.async_update(schedule)
        self._hass.bus.async_fire(
            f"{DOMAIN}_scheduled",
            {"schedule_id": schedule.id, "schedule_name": schedule.name,
             "next_trigger": schedule.next_trigger},
        )
        self._hass.bus.async_fire(
            f"{DOMAIN}_schedule_changed",
            {"schedule_id": schedule.id},
        )

        _LOGGER.debug(
            "Zeitprogramm '%s' eingeplant für %s",
            schedule.name,
            next_run.strftime("%d.%m.%Y %H:%M"),
        )

        @callback
        def _execute(_now: datetime) -> None:
            self._hass.async_create_task(self._async_execute_and_reschedule(schedule))

        cancel = async_track_point_in_time(self._hass, _execute, next_run)
        self._cancel_callbacks.setdefault(schedule.id, []).append(cancel)

    async def _async_execute_and_reschedule(self, schedule: Schedule) -> None:
        """Zeitprogramm ausführen und für den nächsten Tag einplanen."""
        current = self._store.get(schedule.id)
        if not current or not current.enabled:
            return

        await self._async_execute_action(current)

        # Reschedule immer — auch wenn übersprungen
        self._cancel_callbacks.pop(schedule.id, None)
        await self._async_schedule_next(current, after=dt_util.now() + timedelta(minutes=2))

    def _async_cancel_window(self, schedule_id: str) -> None:
        """Window-Listener und -Timer für ein Zeitprogramm abbrechen."""
        for unsub in self._window_unsubs.pop(schedule_id, []):
            unsub()
        for cancel in self._window_timers.pop(schedule_id, []):
            cancel()

    async def _async_schedule_window(self, schedule: Schedule) -> None:
        """
        Window-Trigger einplanen:
        - Timer zum Fenster-Start: Listener aktivieren + Flag zurücksetzen
        - Timer zum Fenster-Ende: Listener deaktivieren
        Läuft täglich automatisch neu an.
        """
        st = schedule.schedule_time
        if not st.window_start or not st.window_end:
            _LOGGER.warning("Window-Schedule '%s' hat kein Start/Ende", schedule.name)
            return

        now = dt_util.now()
        today = now.date()

        # Wochentag prüfen
        day_key = ["mon","tue","wed","thu","fri","sat","sun"][today.weekday()]
        if day_key not in schedule.weekdays:
            # Nächsten aktiven Tag finden und dann einplanen
            for days_ahead in range(1, 8):
                candidate = (now + timedelta(days=days_ahead)).date()
                dk = ["mon","tue","wed","thu","fri","sat","sun"][candidate.weekday()]
                if dk in schedule.weekdays:
                    start_dt = resolve_timepoint(self._hass, st.window_start, candidate)
                    if start_dt:
                        self._async_schedule_window_start_timer(schedule, start_dt, candidate)
                    return
            return

        start_dt = resolve_timepoint(self._hass, st.window_start, today)
        end_dt   = resolve_timepoint(self._hass, st.window_end,   today)

        if not start_dt or not end_dt:
            _LOGGER.debug(
                "Window-Schedule '%s': Start/Ende nicht auflösbar (sun.sun noch nicht bereit) – warte auf Astro-Replan",
                schedule.name
            )
            return

        # Fenster über Mitternacht: Ende am nächsten Tag
        if end_dt <= start_dt:
            end_dt = resolve_timepoint(
                self._hass, st.window_end,
                (now + timedelta(days=1)).date()
            ) or end_dt

            # Sonderfall: HA-Start nach Mitternacht, aber noch im Fenster vom Vortag
            # → start_dt liegt heute in der Zukunft, aber das Fenster hat gestern gestartet
            if now < end_dt and now < start_dt:
                yesterday = (now - timedelta(days=1)).date()
                start_yesterday = resolve_timepoint(self._hass, st.window_start, yesterday)
                end_today = resolve_timepoint(self._hass, st.window_end, today)
                if start_yesterday and end_today and start_yesterday <= now < end_today:
                    # Wir sind noch im gestrigen Fenster
                    day_key_yesterday = ["mon","tue","wed","thu","fri","sat","sun"][yesterday.weekday()]
                    if day_key_yesterday in schedule.weekdays:
                        _LOGGER.debug(
                            "Window '%s': im Übernacht-Fenster (Start gestern %s, Ende heute %s)",
                            schedule.name,
                            start_yesterday.strftime("%H:%M"),
                            end_today.strftime("%H:%M"),
                        )
                        if schedule.window_triggered_today:
                            schedule.window_triggered_today = None
                            await self._store.async_update(schedule)
                        self._async_activate_window_listener(schedule, end_today)
                        self._async_schedule_window_end_timer(schedule, end_today)
                        # Sofort prüfen
                        self._hass.async_create_task(
                            self._async_check_window_conditions(schedule.id)
                        )
                        return

        _LOGGER.debug(
            "Window '%s': Fenster %s – %s",
            schedule.name,
            start_dt.strftime("%H:%M"),
            end_dt.strftime("%H:%M"),
        )

        # Sind wir bereits im Fenster?
        if start_dt <= now < end_dt:
            _LOGGER.debug("Window '%s': bereits im Fenster – Listener sofort aktivieren", schedule.name)
            # Flag zurücksetzen – bei HA-Neustart innerhalb des Fensters soll der Trigger möglich sein
            if schedule.window_triggered_today:
                schedule.window_triggered_today = None
                await self._store.async_update(schedule)
            self._async_activate_window_listener(schedule, end_dt)
            self._async_schedule_window_end_timer(schedule, end_dt)
            # Sofort prüfen – Bedingungen könnten bereits erfüllt sein
            self._hass.async_create_task(
                self._async_check_window_conditions(schedule.id)
            )
        elif now < start_dt:
            # Start-Timer setzen
            self._async_schedule_window_start_timer(schedule, start_dt, today)
        else:
            # Fenster heute schon vorbei → morgen neu einplanen
            _LOGGER.debug("Window '%s': Fenster heute vorbei – morgen neu planen", schedule.name)
            tomorrow = (now + timedelta(days=1)).date()
            start_next = resolve_timepoint(self._hass, st.window_start, tomorrow)
            if start_next:
                self._async_schedule_window_start_timer(schedule, start_next, tomorrow)

    def _async_schedule_window_start_timer(
        self, schedule: Schedule, start_dt: datetime, for_date
    ) -> None:
        """Timer setzen der zum Fenster-Start feuert."""
        @callback
        def _on_window_start(_now: datetime) -> None:
            self._hass.async_create_task(
                self._async_on_window_start(schedule.id)
            )

        cancel = async_track_point_in_time(self._hass, _on_window_start, start_dt)
        self._window_timers.setdefault(schedule.id, []).append(cancel)
        _LOGGER.debug(
            "Window '%s': Start-Timer gesetzt für %s",
            schedule.name, start_dt.strftime("%d.%m. %H:%M")
        )

    def _async_schedule_window_end_timer(self, schedule: Schedule, end_dt: datetime) -> None:
        """Timer setzen der zum Fenster-Ende feuert."""
        @callback
        def _on_window_end(_now: datetime) -> None:
            self._hass.async_create_task(
                self._async_on_window_end(schedule.id)
            )

        cancel = async_track_point_in_time(self._hass, _on_window_end, end_dt)
        self._window_timers.setdefault(schedule.id, []).append(cancel)
        _LOGGER.debug(
            "Window '%s': Ende-Timer gesetzt für %s",
            schedule.name, end_dt.strftime("%d.%m. %H:%M")
        )

    async def _async_on_window_start(self, schedule_id: str) -> None:
        """Fenster öffnet sich: Flag zurücksetzen + Listener aktivieren."""
        schedule = self._store.get(schedule_id)
        if not schedule or not schedule.enabled:
            return

        # Flag zurücksetzen (neuer Tag, neues Fenster)
        if schedule.window_triggered_today:
            schedule.window_triggered_today = None
            await self._store.async_update(schedule)

        st = schedule.schedule_time
        end_dt = resolve_timepoint(
            self._hass, st.window_end, dt_util.now().date()
        )
        if not end_dt:
            return

        # Fenster über Mitternacht?
        now = dt_util.now()
        if end_dt <= now:
            end_dt = resolve_timepoint(
                self._hass, st.window_end, (now + timedelta(days=1)).date()
            ) or end_dt

        self._async_activate_window_listener(schedule, end_dt)
        self._async_schedule_window_end_timer(schedule, end_dt)

        # Bedingungen sofort prüfen (vielleicht sind sie schon alle erfüllt)
        await self._async_check_window_conditions(schedule_id)

    async def _async_on_window_end(self, schedule_id: str) -> None:
        """Fenster schließt sich: Listener abmelden + nächsten Tag einplanen."""
        # Listener abmelden
        for unsub in self._window_unsubs.pop(schedule_id, []):
            unsub()

        schedule = self._store.get(schedule_id)
        if not schedule or not schedule.enabled:
            return

        _LOGGER.debug("Window '%s': Fenster geschlossen", schedule.name)

        # Wenn nicht getriggert → als übersprungen loggen mit Grund
        today_str = dt_util.now().date().isoformat()
        if schedule.window_triggered_today != today_str:
            # Letzte Bedingungswerte für den Grund ermitteln
            reasons = []
            for cond in schedule.conditions:
                if cond.cond_type == "sensor" and cond.sensor_id:
                    state = self._hass.states.get(cond.sensor_id)
                    cur = state.state if state else "unbekannt"
                    reasons.append(
                        f"{cond.sensor_id} = {cur} (Bedingung: {cond.operator} {cond.value})"
                    )
                elif cond.cond_type == "state" and cond.sensor_id:
                    state = self._hass.states.get(cond.sensor_id)
                    cur = state.state if state else "unbekannt"
                    reasons.append(
                        f"{cond.sensor_id} = {cur} (Bedingung: {cond.state_val})"
                    )
            reason = "Bedingungen im Zeitfenster nie erfüllt"
            if reasons:
                reason += ": " + "; ".join(reasons)
            schedule.last_skipped = dt_util.now().isoformat()
            schedule.last_skipped_reason = reason
            await self._store.async_update(schedule)
            self._hass.bus.async_fire(
                f"{DOMAIN}_skipped",
                {"schedule_id": schedule.id, "schedule_name": schedule.name, "reason": reason},
            )
            _LOGGER.info("Window '%s' übersprungen: %s", schedule.name, reason)

        # Morgen neu einplanen
        await asyncio.sleep(2)  # kurz warten damit HA sich stabilisiert
        await self._async_schedule_window(schedule)

    def _async_activate_window_listener(self, schedule: Schedule, end_dt: datetime) -> None:
        """State-Change-Listener für alle Condition-Entities registrieren."""
        # Alle relevanten Entity-IDs aus Conditions sammeln
        entity_ids = list({
            c.sensor_id
            for c in schedule.conditions
            if c.sensor_id and c.cond_type in ("sensor", "state")
        })
        if not entity_ids:
            # Keine Sensor-Bedingungen → nichts zu überwachen
            # Trotzdem sofort prüfen (z.B. nur Astro-Bedingungen)
            _LOGGER.debug(
                "Window '%s': keine Sensor-Conditions, sofort prüfen", schedule.name
            )
            self._hass.async_create_task(
                self._async_check_window_conditions(schedule.id)
            )
            return

        @callback
        def _on_state_change(event: Event) -> None:
            self._hass.async_create_task(
                self._async_check_window_conditions(schedule.id)
            )

        unsub = async_track_state_change_event(
            self._hass, entity_ids, _on_state_change
        )
        self._window_unsubs.setdefault(schedule.id, []).append(unsub)
        _LOGGER.debug(
            "Window '%s': Listener aktiv für %s", schedule.name, entity_ids
        )

    async def _async_check_window_conditions(self, schedule_id: str) -> None:
        """Bedingungen prüfen – wenn alle erfüllt und noch nicht heute ausgelöst → Action."""
        schedule = self._store.get(schedule_id)
        if not schedule or not schedule.enabled:
            _LOGGER.debug("Window-Check '%s': Schedule nicht gefunden oder deaktiviert", schedule_id)
            return

        # Bereits heute ausgelöst?
        today_str = dt_util.now().date().isoformat()
        if schedule.window_triggered_today == today_str:
            _LOGGER.debug("Window-Check '%s': bereits heute ausgelöst (%s)", schedule.name, today_str)
            return

        # Wochentag prüfen
        now = dt_util.now()
        day_key = ["mon","tue","wed","thu","fri","sat","sun"][now.weekday()]
        if day_key not in schedule.weekdays:
            _LOGGER.debug("Window-Check '%s': Wochentag %s nicht aktiv", schedule.name, day_key)
            return

        # Noch im Fenster? – bei Übernacht-Fenstern Ende auf nächsten Tag verschieben
        st = schedule.schedule_time
        end_dt = resolve_timepoint(self._hass, st.window_end, now.date())
        start_dt = resolve_timepoint(self._hass, st.window_start, now.date())
        if end_dt and start_dt and end_dt <= start_dt:
            # Übernacht-Fenster: Ende liegt am nächsten Tag
            end_dt = resolve_timepoint(
                self._hass, st.window_end, (now + timedelta(days=1)).date()
            ) or end_dt
        if end_dt and now >= end_dt:
            _LOGGER.debug("Window-Check '%s': Fenster vorbei (Ende %s)", schedule.name, end_dt.strftime("%H:%M"))
            return

        # Bedingungen prüfen (AND/OR wie bei normalen Schedules)
        # strict=True: unavailable/unknown Sensoren → False (kein versehentlicher Trigger)
        if schedule.conditions:
            result = True
            for idx, cond in enumerate(schedule.conditions):
                val = cond.evaluate(self._hass, strict=True)
                _LOGGER.debug("Window-Check '%s': Bedingung %d = %s", schedule.name, idx, val)
                if idx == 0:
                    result = val
                elif cond.logic_op == "or":
                    result = result or val
                else:
                    result = result and val
            if not result:
                _LOGGER.debug("Window-Check '%s': Bedingungen nicht erfüllt – warten", schedule.name)
                return

        # Alle Bedingungen erfüllt → ausführen
        _LOGGER.info(
            "Window-Trigger '%s': alle Bedingungen erfüllt – einmalig auslösen", schedule.name
        )

        # Flag setzen BEVOR Ausführung (verhindert Doppel-Trigger bei schnellen State-Changes)
        schedule.window_triggered_today = today_str
        await self._store.async_update(schedule)

        # Listener abmelden – nicht mehr nötig bis zum nächsten Fenster
        for unsub in self._window_unsubs.pop(schedule_id, []):
            unsub()

        # Action ausführen
        await self._async_execute_action(schedule)

    def _find_next_run(
        self, schedule: Schedule, after: datetime
    ) -> datetime | None:
        """Nächsten Ausführungszeitpunkt nach 'after' finden."""
        is_midnight_event = (
            schedule.schedule_time.time_type == "astro"
            and schedule.schedule_time.astro_event in ("midnight",)
        )

        # Für midnight: auch gestern als Startpunkt prüfen
        start_offset = -1 if is_midnight_event else 0

        first_astro_miss = None  # Erster Tag für den Astro None zurückgab

        for days_ahead in range(start_offset, 8):
            candidate_date = (after + timedelta(days=days_ahead)).date()
            iso_weekday = candidate_date.weekday()

            day_key = WEEKDAYS[iso_weekday]
            if day_key not in schedule.weekdays:
                continue

            run_dt = resolve_schedule_time(
                self._hass, schedule.schedule_time, candidate_date
            )
            if run_dt is None:
                _LOGGER.debug(
                    "'%s': Kein Zeitpunkt für %s (Astro nicht verfügbar?)",
                    schedule.name, candidate_date
                )
                # Ersten fehlenden Astro-Tag merken
                if first_astro_miss is None and schedule.schedule_time.time_type == "astro":
                    first_astro_miss = candidate_date
                continue

            _LOGGER.debug(
                "'%s': Kandidat %s (after=%s, diff=%.0fmin)",
                schedule.name,
                run_dt.strftime("%d.%m.%Y %H:%M"),
                after.strftime("%H:%M"),
                (run_dt - after).total_seconds() / 60,
            )

            if run_dt > after + timedelta(seconds=5):
                return run_dt

        # Astro-Schedule: sun.sun kennt nur heute/morgen.
        # Wenn der nächste passende Tag keinen Zeitpunkt liefert,
        # beim nächsten täglichen Replan (00:30) neu prüfen.
        if first_astro_miss is not None:
            now = dt_util.now()
            next_replan = now.replace(hour=0, minute=31, second=0, microsecond=0)
            if next_replan <= now:
                next_replan = next_replan + timedelta(days=1)
            _LOGGER.debug(
                "'%s': Astro für %s nicht verfügbar – warte auf Replan um %s",
                schedule.name, first_astro_miss, next_replan.strftime("%d.%m. %H:%M")
            )
            return next_replan

        _LOGGER.warning(
            "'%s': Kein nächster Ausführungszeitpunkt in 8 Tagen gefunden "
            "(after=%s, weekdays=%s)",
            schedule.name, after.strftime("%d.%m.%Y %H:%M"), schedule.weekdays
        )
        return None

    async def _async_execute_action(self, schedule: Schedule) -> None:
        """Service-Aufruf für das Zeitprogramm ausführen."""
        action = schedule.action
        if not action.service or not action.entity_id:
            _LOGGER.warning("Unvollständige Aktion in '%s'", schedule.name)
            return

        try:
            # Cover-Sperre prüfen (vor allen anderen Bedingungen)
            if schedule.block_sensor and schedule.entity_type == "cover":
                sensor_state = self._hass.states.get(schedule.block_sensor)
                if sensor_state and sensor_state.state == schedule.block_state:
                    svc = schedule.action.service
                    blocked = False
                    reason = ""
                    if svc == "cover.close_cover":
                        blocked = True
                        reason = f"Cover-Sperre aktiv ({schedule.block_sensor} = {schedule.block_state})"
                    elif svc == "cover.set_cover_position":
                        # Gesperrt wenn neue Position kleiner als aktuelle
                        cover_state = self._hass.states.get(schedule.entity_id)
                        current_pos = cover_state.attributes.get("current_position") if cover_state else None
                        new_pos = schedule.action.service_data.get("position", 100)
                        if current_pos is not None and new_pos < current_pos:
                            blocked = True
                            reason = f"Cover-Sperre aktiv — Position {new_pos}% < aktuell {current_pos}% ({schedule.block_sensor} = {schedule.block_state})"
                    if blocked:
                        _LOGGER.info("Zeitprogramm '%s' übersprungen: %s", schedule.name, reason)
                        schedule.last_skipped = dt_util.now().isoformat()
                        schedule.last_skipped_reason = reason
                        await self._store.async_update(schedule)
                        self._hass.bus.async_fire(
                            f"{DOMAIN}_skipped",
                            {"schedule_id": schedule.id, "schedule_name": schedule.name, "reason": reason},
                        )
                        return

            # disabled_until prüfen
            if schedule.disabled_until:
                until = dt_util.parse_date(schedule.disabled_until)
                if until is None:
                    _LOGGER.warning(
                        "'%s': ungültiges disabled_until '%s' – wird ignoriert",
                        schedule.name, schedule.disabled_until,
                    )
                else:
                    if dt_util.now().date() <= until:
                        _LOGGER.info(
                            "Zeitprogramm '%s' übersprungen: deaktiviert bis %s",
                            schedule.name, schedule.disabled_until,
                        )
                        schedule.last_skipped = dt_util.now().isoformat()
                        schedule.last_skipped_reason = f"Deaktiviert bis {schedule.disabled_until}"
                        await self._store.async_update(schedule)
                        self._hass.bus.async_fire(
                            f"{DOMAIN}_skipped",
                            {"schedule_id": schedule.id, "schedule_name": schedule.name,
                             "reason": schedule.last_skipped_reason},
                        )
                        return
                    # Ablaufdatum überschritten → automatisch zurücksetzen
                    schedule.disabled_until = None
                    await self._store.async_update(schedule)

            # Bedingungen prüfen (AND/OR je nach logic_op)
            if schedule.conditions:
                result = True
                skipped_reasons = []
                for idx, cond in enumerate(schedule.conditions):
                    val = cond.evaluate(self._hass)
                    if idx == 0:
                        result = val
                    elif cond.logic_op == "or":
                        result = result or val
                    else:
                        result = result and val
                    if not val:
                        skipped_reasons.append(f"Bedingung {idx+1} ({cond.cond_type}) nicht erfüllt")
                if not result:
                    now = dt_util.now()
                    reason = " / ".join(skipped_reasons) if skipped_reasons else "Bedingungen nicht erfüllt"
                    _LOGGER.info(
                        "Zeitprogramm '%s' übersprungen: %s",
                        schedule.name, reason,
                    )
                    schedule.last_skipped = now.isoformat()
                    schedule.last_skipped_reason = reason
                    await self._store.async_update(schedule)
                    self._hass.bus.async_fire(
                        f"{DOMAIN}_skipped",
                        {"schedule_id": schedule.id, "schedule_name": schedule.name, "reason": reason},
                    )
                    return

            domain, service = action.service.split(".", 1)
            service_data = dict(action.service_data)
            service_data["entity_id"] = action.entity_id

            # Interne Felder nicht an HA übergeben
            volume_level   = service_data.pop("volume_level", None)
            twinkly_mode   = service_data.pop("_twinkly_mode", None)
            twinkly_select = service_data.pop("_twinkly_select_entity", None)
            for _k in ("ungroup", "favorite_name", "volume_start", "volume_end", "fade_minutes", "stop_after_minutes"):
                service_data.pop(_k, None)

            # Lautstärke vor dem Play setzen
            if volume_level is not None:
                try:
                    await self._hass.services.async_call(
                        "media_player", "volume_set",
                        {"entity_id": action.entity_id, "volume_level": float(volume_level) / 100},
                        blocking=False,
                    )
                except Exception as err:  # noqa: BLE001 – Play soll trotzdem laufen
                    _LOGGER.warning(
                        "'%s': Lautstärke setzen fehlgeschlagen: %s", schedule.name, err
                    )

            _LOGGER.info(
                "Zeitprogramm '%s' ausführen: %s.%s auf %s",
                schedule.name, domain, service, action.entity_id,
            )

            await self._hass.services.async_call(
                domain, service, service_data, blocking=False
            )

            # Twinkly: Modus via select entity setzen
            if twinkly_mode and domain == "light":
                if twinkly_select:
                    try:
                        await self._hass.services.async_call(
                            "select", "select_option",
                            {"entity_id": twinkly_select, "option": twinkly_mode},
                            blocking=False,
                        )
                        _LOGGER.debug("Twinkly select_option: %s → %s", twinkly_select, twinkly_mode)
                    except Exception as e:
                        _LOGGER.warning("Twinkly select_option fehlgeschlagen: %s", e)
                else:
                    _LOGGER.warning("Twinkly Modus '%s': keine Select-Entität gespeichert", twinkly_mode)

            # Auto-Stop nach X Minuten
            stop_after = action.service_data.get("stop_after_minutes", 0)
            if stop_after and int(stop_after) > 0:
                self._async_schedule_stop_after(action.entity_id, int(stop_after))

            now = dt_util.now()
            schedule.last_triggered = now.isoformat()
            await self._store.async_update(schedule)

            self._hass.bus.async_fire(
                f"{DOMAIN}_triggered",
                {
                    "schedule_id": schedule.id,
                    "schedule_name": schedule.name,
                    "entity_id": action.entity_id,
                    "timestamp": now.isoformat(),
                },
            )

        except Exception:  # noqa: BLE001 – ein defektes Programm darf den Scheduler nicht stoppen
            _LOGGER.exception(
                "Fehler beim Ausführen von Zeitprogramm '%s'", schedule.name
            )

    @callback
    def _async_schedule_stop_after(self, entity_id: str, minutes: int) -> None:
        """media_player nach X Minuten stoppen.

        Timer statt asyncio.sleep in einem Task: blockiert weder den HA-Shutdown
        noch läuft er nach dem Entladen der Integration weiter.
        """
        # Ein neuer Auto-Stop ersetzt einen noch laufenden für dieselbe Entity
        if (old_cancel := self._stop_timers.pop(entity_id, None)) is not None:
            old_cancel()

        async def _do_stop(_now: datetime) -> None:
            self._stop_timers.pop(entity_id, None)
            try:
                await self._hass.services.async_call(
                    "media_player", "media_stop",
                    {"entity_id": entity_id},
                    blocking=False,
                )
                _LOGGER.info("Auto-Stop nach %d min: %s", minutes, entity_id)
            except Exception as err:  # noqa: BLE001
                _LOGGER.warning("Auto-Stop fehlgeschlagen: %s", err)

        self._stop_timers[entity_id] = async_call_later(
            self._hass, timedelta(minutes=minutes), _do_stop
        )

    async def _async_schedule_daily_replan(self) -> None:
        """Tägliche Neuberechnung aller Astro-Programme um 00:05 Uhr planen."""
        now = dt_util.now()
        next_replan = now.replace(hour=0, minute=30, second=0, microsecond=0)
        if next_replan <= now:
            next_replan = next_replan + timedelta(days=1)
        _LOGGER.debug("Astro-Neuberechnung geplant fuer %s",
                      next_replan.strftime("%d.%m.%Y %H:%M"))

        @callback
        def _do_replan(_now: datetime) -> None:
            self._hass.async_create_task(self._async_replan_astro_schedules())

        if self._daily_replan_cancel:
            self._daily_replan_cancel()
        self._daily_replan_cancel = async_track_point_in_time(
            self._hass, _do_replan, next_replan
        )

    async def _async_replan_astro_schedules(self) -> None:
        """Alle Astro-Programme neu einplanen."""
        schedules = self._store.get_all()
        count = 0
        for schedule in schedules:
            if not schedule.enabled:
                continue
            tt = schedule.schedule_time.time_type
            if tt == "astro":
                await self._async_cancel_schedule(schedule.id)
                await self._async_schedule_next(schedule)
                count += 1
            elif tt == "window":
                # Window-Schedules mit Astro-Start/-Ende auch neu berechnen
                self._async_cancel_window(schedule.id)
                await self._async_schedule_window(schedule)
                count += 1
        _LOGGER.info("Astro-Neuberechnung: %d Programme neu eingeplant", count)
        await self._async_schedule_daily_replan()

    async def async_trigger_now(self, schedule_id: str) -> bool:
        """Zeitprogramm sofort manuell auslösen (Test/Debug)."""
        schedule = self._store.get(schedule_id)
        if not schedule:
            return False
        await self._async_execute_action(schedule)
        return True
