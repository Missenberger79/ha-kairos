"""Datenmodelle für Kairos."""
from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from typing import Any, Optional
from .const import ASTRO_EVENTS, WEEKDAYS


@dataclass
class ScheduleAction:
    """Eine Aktion innerhalb eines Zeitprogramms."""
    service: str          # z.B. "light.turn_on"
    entity_id: str
    service_data: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict:
        return {
            "service": self.service,
            "entity_id": self.entity_id,
            "service_data": self.service_data,
        }

    @classmethod
    def from_dict(cls, data: dict) -> "ScheduleAction":
        return cls(
            service=data["service"],
            entity_id=data["entity_id"],
            service_data=data.get("service_data", {}),
        )


@dataclass
class ScheduleTimePoint:
    """Ein einzelner Zeitpunkt (feste Uhrzeit oder Astro) – verwendet für Fenster-Start/-Ende."""
    time_type: str = "fixed"
    time: Optional[str] = None
    astro_event: Optional[str] = None
    astro_offset: int = 0

    def to_dict(self) -> dict:
        return {
            "time_type": self.time_type,
            "time": self.time,
            "astro_event": self.astro_event,
            "astro_offset": self.astro_offset,
        }

    @classmethod
    def from_dict(cls, data: dict) -> "ScheduleTimePoint":
        return cls(
            time_type=data.get("time_type", "fixed"),
            time=data.get("time"),
            astro_event=data.get("astro_event"),
            astro_offset=data.get("astro_offset", 0),
        )


@dataclass
class ScheduleTime:
    """Zeitangabe: feste Uhrzeit, Astro-Ereignis oder Zeitfenster (window/one-shot)."""
    time_type: str = "fixed"       # "fixed", "astro" oder "window"
    time: Optional[str] = None
    astro_event: Optional[str] = None
    astro_offset: int = 0
    window_start: Optional[ScheduleTimePoint] = None
    window_end: Optional[ScheduleTimePoint] = None

    def to_dict(self) -> dict:
        d = {
            "time_type": self.time_type,
            "time": self.time,
            "astro_event": self.astro_event,
            "astro_offset": self.astro_offset,
        }
        if self.time_type == "window":
            d["window_start"] = self.window_start.to_dict() if self.window_start else None
            d["window_end"] = self.window_end.to_dict() if self.window_end else None
        return d

    @classmethod
    def from_dict(cls, data: dict) -> "ScheduleTime":
        ws = data.get("window_start")
        we = data.get("window_end")
        return cls(
            time_type=data.get("time_type", "fixed"),
            time=data.get("time"),
            astro_event=data.get("astro_event"),
            astro_offset=data.get("astro_offset", 0),
            window_start=ScheduleTimePoint.from_dict(ws) if ws else None,
            window_end=ScheduleTimePoint.from_dict(we) if we else None,
        )

    def validate(self) -> bool:
        if self.time_type == "fixed":
            if not self.time:
                return False
            try:
                h, m = self.time.split(":")
                return 0 <= int(h) <= 23 and 0 <= int(m) <= 59
            except (ValueError, AttributeError):
                return False
        elif self.time_type == "astro":
            return self.astro_event in ASTRO_EVENTS
        elif self.time_type == "window":
            return self.window_start is not None and self.window_end is not None
        return False


@dataclass
class ScheduleCondition:
    """Eine Sensor- oder Astro-Bedingung für ein Zeitprogramm."""
    cond_type: str = "sensor"     # "sensor", "astro", "state", "sun", "daterange"
    logic_op: str = "and"
    # Sensor-Felder
    sensor_id: str = ""
    operator: str = ">"
    value: float = 0.0
    compare_entity: Optional[str] = None
    # Astro-Felder
    astro_event: str = "sunrise"
    astro_rel: str = "before"
    astro_offset: int = 0
    # State-Felder
    state_val: str = "on"
    # Sun-Felder
    sun_attr: str = "above_horizon"
    # Daterange-Felder
    date_from: str = ""
    date_to: str = ""

    def to_dict(self) -> dict:
        base = {"logic_op": self.logic_op}
        if self.cond_type == "astro":
            return {**base, "cond_type":"astro","astro_event":self.astro_event,
                    "astro_rel":self.astro_rel,"astro_offset":self.astro_offset}
        if self.cond_type == "state":
            return {**base, "cond_type":"state","sensor_id":self.sensor_id,"state_val":self.state_val}
        if self.cond_type == "sun":
            return {**base, "cond_type":"sun","sun_attr":self.sun_attr,"operator":self.operator,"value":self.value}
        if self.cond_type == "daterange":
            return {**base, "cond_type":"daterange","date_from":self.date_from,"date_to":self.date_to}
        d = {**base, "cond_type":"sensor","sensor_id":self.sensor_id,"operator":self.operator,"value":self.value}
        if self.compare_entity:
            d["compare_entity"] = self.compare_entity
        return d

    @classmethod
    def from_dict(cls, data: dict) -> "ScheduleCondition":
        logic_op = data.get("logic_op", "and")
        ctype = data.get("cond_type", "sensor")
        if ctype == "astro":
            return cls(cond_type="astro", logic_op=logic_op,
                astro_event=data.get("astro_event","sunrise"),
                astro_rel=data.get("astro_rel","before"),
                astro_offset=int(data.get("astro_offset",0)))
        if ctype == "state":
            return cls(cond_type="state", logic_op=logic_op,
                sensor_id=data.get("sensor_id",""),
                state_val=data.get("state_val","on"))
        if ctype == "sun":
            return cls(cond_type="sun", logic_op=logic_op,
                sun_attr=data.get("sun_attr","above_horizon"),
                operator=data.get("operator","="),
                value=float(data.get("value",1)))
        if ctype == "daterange":
            return cls(cond_type="daterange", logic_op=logic_op,
                date_from=data.get("date_from",""),
                date_to=data.get("date_to",""))
        return cls(cond_type="sensor", logic_op=logic_op,
            sensor_id=data.get("sensor_id",""),
            operator=data.get("operator",">"),
            value=float(data.get("value",0.0)),
            compare_entity=data.get("compare_entity") or None)

    def evaluate(self, hass, strict: bool = False) -> bool:
        """Bedingung prüfen – True = Zeitprogramm ausführen.

        strict=True: unavailable/unknown → False (kein versehentlicher Trigger)
        strict=False: unavailable/unknown → True (im Zweifel ausführen)
        """
        if self.cond_type == "astro":     return self._eval_astro(hass)
        if self.cond_type == "state":     return self._eval_state(hass, strict)
        if self.cond_type == "sun":       return self._eval_sun(hass)
        if self.cond_type == "daterange": return self._eval_daterange(hass)
        return self._eval_sensor(hass, strict)

    def _eval_daterange(self, hass) -> bool:
        """Prüft ob heute im definierten Zeitraum liegt."""
        from .events import is_in_daterange
        custom_events = hass.data.get("kairos", {}).get("custom_events", [])
        return is_in_daterange(self.date_from, self.date_to, custom_events)

    def _eval_sensor(self, hass, strict: bool = False) -> bool:
        state = hass.states.get(self.sensor_id)
        if not state or state.state in ("unknown", "unavailable", ""):
            return False if strict else True
        try:
            current = float(state.state)
            if self.compare_entity:
                cmp_state = hass.states.get(self.compare_entity)
                if not cmp_state or cmp_state.state in ("unknown", "unavailable", ""):
                    return False if strict else True
                compare_val = float(cmp_state.state)
            else:
                compare_val = self.value
            if self.operator == ">":  return current >  compare_val
            if self.operator == "<":  return current <  compare_val
            if self.operator == ">=": return current >= compare_val
            if self.operator == "<=": return current <= compare_val
            if self.operator == "=":  return current == compare_val
        except (ValueError, TypeError):
            return False if strict else True
        return False if strict else True

    def _eval_state(self, hass, strict: bool = False) -> bool:
        """Zustand (on/off) prüfen."""
        state = hass.states.get(self.sensor_id)
        if not state:
            return False if strict else True
        is_on = state.state in ("on", "true", "home", "open", "playing")
        return is_on if self.state_val == "on" else not is_on

    def _eval_sun(self, hass) -> bool:
        """Sonnen-Attribut prüfen."""
        sun = hass.states.get("sun.sun")
        if not sun:
            return True
        attr = self.sun_attr
        if attr == "above_horizon":
            cur = 1.0 if sun.state == "above_horizon" else 0.0
        elif attr == "rising":
            cur = 1.0 if sun.attributes.get("rising", False) else 0.0
        elif attr.startswith("next_"):
            # Minuten bis zum nächsten Ereignis
            raw = sun.attributes.get(attr)
            if not raw:
                return True
            try:
                from homeassistant.util import dt as dt_util
                event_time = dt_util.parse_datetime(str(raw))
                if event_time is None:
                    return True
                diff_min = (event_time - dt_util.utcnow()).total_seconds() / 60
                cur = round(diff_min)
            except Exception:
                return True
        else:
            cur = float(sun.attributes.get(attr, 0))
        v = self.value
        op = self.operator
        if attr in ("above_horizon", "rising"):
            return cur == v
        if op == ">":  return cur >  v
        if op == "<":  return cur <  v
        if op == ">=": return cur >= v
        if op == "<=": return cur <= v
        return cur == v

    def _eval_astro(self, hass) -> bool:
        """
        Astro-Bedingung prüfen.
        Für sunrise/sunset: state-basiert (above_horizon)
        Für dawn/dusk: zeitstempel-basiert (next_dawn/next_dusk)
        """
        sun_state = hass.states.get("sun.sun")
        if not sun_state:
            return True
        sun_up = sun_state.state == "above_horizon"

        if self.astro_event == "sunrise":
            return (not sun_up) if self.astro_rel == "before" else sun_up
        elif self.astro_event == "sunset":
            return sun_up if self.astro_rel == "before" else (not sun_up)
        elif self.astro_event in ("dawn", "dusk"):
            # Zeitstempel-basiert: nächstes Ereignis bestimmen
            attr_key = f"next_{self.astro_event}"
            raw = sun_state.attributes.get(attr_key)
            if not raw:
                return True
            try:
                from homeassistant.util import dt as dt_util
                event_time = dt_util.parse_datetime(str(raw))
                if event_time is None:
                    return True
                now = dt_util.utcnow()
                # "before dawn" = jetzt ist vor der Dämmerung (Ereignis in der Zukunft)
                # "after dawn"  = jetzt ist nach der Dämmerung (Ereignis war in der Vergangenheit → next ist morgen)
                # Heuristik: wenn next_dawn mehr als 12h entfernt ist, haben wir ihn heute schon überschritten
                diff_hours = (event_time - now).total_seconds() / 3600
                if self.astro_rel == "before":
                    return diff_hours > 0  # Ereignis noch in der Zukunft
                else:
                    return diff_hours <= 0 or diff_hours > 12  # Ereignis war heute bereits
            except Exception:
                return True
        return True


@dataclass
class Schedule:
    """Ein vollständiges Zeitprogramm."""
    id: str = field(default_factory=lambda: str(uuid.uuid4()))
    name: str = ""
    entity_id: str = ""
    entity_type: str = ""
    enabled: bool = True
    disabled_until: Optional[str] = None   # ISO-Date "YYYY-MM-DD" — ab diesem Tag wieder aktiv
    comment: str = ""                       # Freitextnotiz
    block_sensor: Optional[str] = None     # Entity-ID des Sicherheitskontakts
    block_state: str = "on"                # State der Sperre ("on" oder "off")
    weekdays: list[str] = field(default_factory=lambda: list(WEEKDAYS))
    schedule_time: ScheduleTime = field(default_factory=ScheduleTime)
    action: ScheduleAction = field(default_factory=ScheduleAction)
    conditions: list[ScheduleCondition] = field(default_factory=list)
    last_triggered: Optional[str] = None
    last_skipped: Optional[str] = None
    last_skipped_reason: Optional[str] = None
    next_trigger: Optional[str] = None
    window_triggered_today: Optional[str] = None  # ISO-Date des letzten Window-Triggers

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "entity_id": self.entity_id,
            "entity_type": self.entity_type,
            "enabled": self.enabled,
            "disabled_until": self.disabled_until,
            "comment": self.comment,
            "block_sensor": self.block_sensor,
            "block_state": self.block_state,
            "weekdays": self.weekdays,
            "schedule_time": self.schedule_time.to_dict(),
            "action": self.action.to_dict(),
            "conditions": [c.to_dict() for c in self.conditions],
            "last_triggered": self.last_triggered,
            "last_skipped": self.last_skipped,
            "last_skipped_reason": self.last_skipped_reason,
            "next_trigger": self.next_trigger,
            "window_triggered_today": self.window_triggered_today,
        }

    @classmethod
    def from_dict(cls, data: dict) -> "Schedule":
        return cls(
            id=data.get("id", str(uuid.uuid4())),
            name=data.get("name", ""),
            entity_id=data.get("entity_id", ""),
            entity_type=data.get("entity_type", ""),
            enabled=data.get("enabled", True),
            disabled_until=data.get("disabled_until") or None,
            comment=data.get("comment", ""),
            block_sensor=data.get("block_sensor") or None,
            block_state=data.get("block_state", "on"),
            weekdays=data.get("weekdays", list(WEEKDAYS)),
            schedule_time=ScheduleTime.from_dict(data.get("schedule_time", {})),
            action=ScheduleAction.from_dict(data.get("action", {})),
            conditions=[ScheduleCondition.from_dict(c) for c in data.get("conditions", [])],
            last_triggered=data.get("last_triggered"),
            last_skipped=data.get("last_skipped"),
            last_skipped_reason=data.get("last_skipped_reason"),
            next_trigger=data.get("next_trigger"),
            window_triggered_today=data.get("window_triggered_today"),
        )
