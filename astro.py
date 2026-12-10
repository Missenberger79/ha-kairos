"""Astro-Zeitberechnung über den HA-Sun-Helper (für beliebige Tage)."""
from __future__ import annotations

import logging
from datetime import date, datetime, timedelta
from typing import Optional

from homeassistant.core import HomeAssistant
from homeassistant.helpers.sun import get_astral_event_date
from homeassistant.util import dt as dt_util

from .const import ASTRO_EVENTS
from .models import ScheduleTime, ScheduleTimePoint

_LOGGER = logging.getLogger(__name__)


def get_astro_event_local(
    hass: HomeAssistant, event: str, for_date: date
) -> Optional[datetime]:
    """Zeitpunkt eines Astro-Ereignisses am lokalen Kalendertag for_date.

    astral rechnet intern mit UTC-Tagen. Damit z.B. der Sonnentiefstand
    (00:xx lokal = 23:xx UTC am Vortag) dem richtigen lokalen Tag zugeordnet
    wird, prüfen wir Vortag/Tag/Folgetag und nehmen den Treffer mit passendem
    lokalen Datum.
    """
    if event not in ASTRO_EVENTS:
        _LOGGER.warning("Unbekanntes Astro-Ereignis: %s", event)
        return None

    for delta in (0, -1, 1):
        try:
            utc_dt = get_astral_event_date(hass, event, for_date + timedelta(days=delta))
        except (ValueError, AttributeError) as err:
            _LOGGER.debug("Astro %s für %s nicht berechenbar: %s", event, for_date, err)
            continue
        if utc_dt is None:
            # z.B. keine Dämmerung im Hochsommer in nördlichen Breiten
            continue
        local_dt = dt_util.as_local(utc_dt)
        if local_dt.date() == for_date:
            return local_dt
    return None


def resolve_schedule_time(
    hass: HomeAssistant,
    schedule_time: ScheduleTime,
    for_date: Optional[date] = None,
) -> Optional[datetime]:
    """Ermittle den Ausführungszeitpunkt (fixed oder astro)."""
    if schedule_time.time_type == "fixed":
        return _get_fixed_time(schedule_time, for_date)
    if schedule_time.time_type == "astro":
        return _get_astro_time(hass, schedule_time, for_date)
    return None


def resolve_timepoint(
    hass: HomeAssistant,
    tp: ScheduleTimePoint,
    for_date: Optional[date] = None,
) -> Optional[datetime]:
    """Löst einen ScheduleTimePoint (feste Zeit oder Astro) zu einem datetime auf."""
    st = ScheduleTime(
        time_type=tp.time_type,
        time=tp.time,
        astro_event=tp.astro_event,
        astro_offset=tp.astro_offset,
    )
    return resolve_schedule_time(hass, st, for_date)


def _get_fixed_time(
    schedule_time: ScheduleTime,
    for_date: Optional[date] = None,
) -> Optional[datetime]:
    """Feste Uhrzeit als zeitzonenbewusstes datetime in HA-Zeitzone."""
    if not schedule_time.time:
        return None
    try:
        h, m = map(int, schedule_time.time.split(":")[:2])
        target_date = for_date or dt_util.now().date()
        return datetime(
            target_date.year, target_date.month, target_date.day, h, m, 0,
            tzinfo=dt_util.DEFAULT_TIME_ZONE,
        )
    except (ValueError, AttributeError) as err:
        _LOGGER.error("Fehler bei fester Zeit '%s': %s", schedule_time.time, err)
        return None


def _get_astro_time(
    hass: HomeAssistant,
    schedule_time: ScheduleTime,
    for_date: Optional[date] = None,
) -> Optional[datetime]:
    """Astro-Zeit für den gewünschten Tag inkl. Offset."""
    target_date = for_date or dt_util.now().date()
    event = schedule_time.astro_event or "sunrise"
    event_dt = get_astro_event_local(hass, event, target_date)
    if event_dt is None:
        _LOGGER.debug("Astro %s: kein Zeitpunkt am %s", event, target_date)
        return None
    return event_dt + timedelta(minutes=schedule_time.astro_offset or 0)


def format_schedule_time_display(
    hass: HomeAssistant,
    schedule_time: ScheduleTime,
) -> str:
    """Lesbarer Anzeigetext."""
    if schedule_time.time_type == "fixed":
        return schedule_time.time or "?"
    if schedule_time.time_type == "astro":
        event_labels = {
            "sunrise": "Sonnenaufgang", "sunset": "Sonnenuntergang",
            "dawn": "Morgendämmerung", "dusk": "Abenddämmerung",
            "noon": "Sonnenhöchststand", "midnight": "Sonnentiefstand",
        }
        event_name = event_labels.get(schedule_time.astro_event, schedule_time.astro_event)
        if schedule_time.astro_offset == 0:
            return event_name
        sign = "+" if schedule_time.astro_offset > 0 else ""
        return f"{event_name} {sign}{schedule_time.astro_offset} min"
    return "?"
