"""Kairos – Vordefinierte und benutzerdefinierte Ereignisse für Datumsbedingungen."""
from __future__ import annotations

import logging
from collections.abc import Callable
from datetime import date, timedelta
from typing import Optional

from homeassistant.util import dt as dt_util

_LOGGER = logging.getLogger(__name__)


def _last_sunday_of_month(year: int, month: int) -> date:
    """Letzter Sonntag eines Monats."""
    # Letzter Tag des Monats
    if month == 12:
        last = date(year, 12, 31)
    else:
        last = date(year, month + 1, 1) - timedelta(days=1)
    # Zurück bis Sonntag (weekday 6)
    offset = last.weekday() + 1  # +1 weil weekday() 0=Mo, 6=So
    if offset == 7:
        offset = 0
    return last - timedelta(days=offset)


def calc_first_advent(year: int) -> date:
    """1. Advent = 4. Sonntag vor dem 25. Dezember."""
    christmas = date(year, 12, 25)
    # Wochentag des 25.12 (0=Mo, 6=So)
    wd = christmas.weekday()
    # Tage bis zum letzten Sonntag VOR dem 25.12 (4. Advent liegt nie auf dem 25.12):
    # Mo=0 → 1 Tag zurück … So=6 → 7 Tage zurück
    days_to_last_sunday = wd + 1
    last_sunday = christmas - timedelta(days=days_to_last_sunday)
    return last_sunday - timedelta(weeks=3)


def calc_dst_start(year: int) -> date:
    """Sommerzeit-Beginn: letzter Sonntag im März."""
    return _last_sunday_of_month(year, 3)


def calc_dst_end(year: int) -> date:
    """Winterzeit-Beginn: letzter Sonntag im Oktober."""
    return _last_sunday_of_month(year, 10)


def parse_fixed_date(value: str, year: int) -> Optional[date]:
    """MM-TT oder YYYY-MM-TT parsen."""
    try:
        parts = value.strip().split("-")
        if len(parts) == 2:
            return date(year, int(parts[0]), int(parts[1]))
        elif len(parts) == 3:
            return date(int(parts[0]), int(parts[1]), int(parts[2]))
    except Exception:
        pass
    return None


# Vordefinierte Ereignisse: Name → Funktion(year) → date
PREDEFINED_EVENTS: dict[str, Callable[[int], date]] = {
    "1. Advent":           calc_first_advent,
    "Heiligabend":         lambda y: date(y, 12, 24),
    "1. Weihnachtstag":    lambda y: date(y, 12, 25),
    "2. Weihnachtstag":    lambda y: date(y, 12, 26),
    "Heilige Drei Könige": lambda y: date(y,  1,  6),
    "Sommerzeit-Beginn":   calc_dst_start,
    "Winterzeit-Beginn":   calc_dst_end,
}


def resolve_event_date(name: str, year: int, custom_events: list[dict]) -> Optional[date]:
    """Ereignisdatum auflösen — vordefiniert, custom oder MM-TT."""
    # Vordefiniert
    if name in PREDEFINED_EVENTS:
        return PREDEFINED_EVENTS[name](year)

    # Custom Events aus configuration.yaml
    for ev in custom_events:
        if ev.get("name") == name:
            # Einzeldatum
            if "date" in ev:
                d = parse_fixed_date(str(ev["date"]), year)
                if d:
                    return d
            # date_range: Von-Datum
            if "date_range" in ev:
                d = parse_fixed_date(str(ev["date_range"].get("from", "")), year)
                if d:
                    return d

    # Festes Datum MM-TT
    return parse_fixed_date(name, year)


def resolve_event_date_end(name: str, year: int, custom_events: list[dict]) -> Optional[date]:
    """Enddatum auflösen — für date_range Events das Bis-Datum."""
    for ev in custom_events:
        if ev.get("name") == name and "date_range" in ev:
            d = parse_fixed_date(str(ev["date_range"].get("to", "")), year)
            if d:
                return d
    # Kein spezielles Enddatum → normales resolve
    return resolve_event_date(name, year, custom_events)


def is_in_daterange(date_from: str, date_to: str, custom_events: list[dict]) -> bool:
    """Prüft ob heute zwischen date_from und date_to liegt (inkl. Jahreswechsel)."""
    today = dt_util.now().date()
    year = today.year

    d_from = resolve_event_date(date_from, year, custom_events)
    d_to = resolve_event_date_end(date_to, year, custom_events)

    if d_from is None or d_to is None:
        _LOGGER.warning("Kairos daterange: Konnte Datum nicht auflösen: %s – %s", date_from, date_to)
        return True  # Im Zweifel ausführen

    if d_from <= d_to:
        # Normaler Zeitraum: z.B. 01.05 – 30.09
        return d_from <= today <= d_to
    else:
        # Jahreswechsel: z.B. 01.11 – 28.02
        # Aktiv ab d_from bis Jahresende ODER ab Jahresanfang bis d_to
        return today >= d_from or today <= d_to


def get_all_events(custom_events: list[dict]) -> list[dict]:
    """Alle Events für das Frontend zusammenstellen."""
    result = []
    today = dt_util.now().date()
    year = today.year

    # Vordefinierte — mit berechnetem Datum für aktuelles Jahr
    for name, fn in PREDEFINED_EVENTS.items():
        try:
            d = fn(year)
            result.append({
                "name": name,
                "type": "predefined",
                "date": d.strftime("%m-%d"),  # MM-DD
            })
        except Exception:
            result.append({"name": name, "type": "predefined"})

    # Custom aus configuration.yaml
    for ev in custom_events:
        name = ev.get("name", "")
        if not name:
            continue
        if "date_range" in ev:
            result.append({"name": name, "type": "custom_range",
                           "from": ev["date_range"].get("from", ""),
                           "to": ev["date_range"].get("to", "")})
        elif "date" in ev:
            result.append({"name": name, "type": "custom_date",
                           "date": str(ev["date"])})

    return result
