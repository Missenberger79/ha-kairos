"""Persistenter Speicher für Kairos."""
from __future__ import annotations

import logging
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from .const import STORAGE_KEY, STORAGE_VERSION
from .models import Schedule

_LOGGER = logging.getLogger(__name__)


class ScheduleStore:
    """Verwaltet das persistente Speichern von Zeitprogrammen."""

    def __init__(self, hass: HomeAssistant) -> None:
        self._hass = hass
        self._store = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self._schedules: dict[str, Schedule] = {}

    async def async_load(self) -> None:
        """Lade gespeicherte Zeitprogramme."""
        data = await self._store.async_load()
        if data and "schedules" in data:
            for raw in data["schedules"]:
                try:
                    schedule = Schedule.from_dict(raw)
                    self._schedules[schedule.id] = schedule
                except (KeyError, TypeError, ValueError) as err:
                    _LOGGER.warning("Fehler beim Laden eines Zeitprogramms: %s", err)
        _LOGGER.debug("Zeitprogramme geladen: %d Einträge", len(self._schedules))

    def _data_to_save(self) -> dict[str, Any]:
        return {"schedules": [s.to_dict() for s in self._schedules.values()]}

    async def async_save(self) -> None:
        """Speichern anstoßen – gebündelt, max. 1 Schreibvorgang pro Sekunde.

        Store.async_delay_save schreibt beim HA-Shutdown automatisch noch aus.
        """
        self._store.async_delay_save(self._data_to_save, 1)

    def get_all(self) -> list[Schedule]:
        """Alle Zeitprogramme zurückgeben."""
        return list(self._schedules.values())

    def get(self, schedule_id: str) -> Schedule | None:
        """Ein Zeitprogramm nach ID abrufen."""
        return self._schedules.get(schedule_id)

    async def async_create(self, schedule: Schedule) -> Schedule:
        """Neues Zeitprogramm anlegen."""
        self._schedules[schedule.id] = schedule
        await self.async_save()
        _LOGGER.info("Zeitprogramm erstellt: %s (%s)", schedule.name, schedule.id)
        return schedule

    async def async_update(self, schedule: Schedule) -> Schedule | None:
        """Bestehendes Zeitprogramm aktualisieren."""
        if schedule.id not in self._schedules:
            return None
        self._schedules[schedule.id] = schedule
        await self.async_save()
        _LOGGER.info("Zeitprogramm aktualisiert: %s (%s)", schedule.name, schedule.id)
        return schedule

    async def async_delete(self, schedule_id: str) -> bool:
        """Zeitprogramm löschen."""
        if schedule_id not in self._schedules:
            return False
        del self._schedules[schedule_id]
        await self.async_save()
        _LOGGER.info("Zeitprogramm gelöscht: %s", schedule_id)
        return True

    async def async_set_enabled(self, schedule_id: str, enabled: bool) -> bool:
        """Zeitprogramm aktivieren/deaktivieren."""
        schedule = self._schedules.get(schedule_id)
        if not schedule:
            return False
        schedule.enabled = enabled
        await self.async_save()
        return True
