"""Kairos – Professionelle Zeitprogramme für Home Assistant."""
from __future__ import annotations

import logging

import voluptuous as vol

from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.start import async_at_started
from homeassistant.helpers.storage import Store
from homeassistant.helpers.typing import ConfigType

from .const import DOMAIN, STORAGE_KEY, STORAGE_VERSION
from .data import KairosConfigEntry, KairosData
from .card import async_register_card
from .scheduler import KairosScheduler
from .store import ScheduleStore
from .websocket_api import async_setup_ws

_LOGGER = logging.getLogger(__name__)

# Schema für configuration.yaml
# cv.string statt str: YAML macht aus 2026-05-01 ein date-Objekt
EVENT_DATE_RANGE_SCHEMA = vol.Schema({
    vol.Required("from"): cv.string,
    vol.Required("to"): cv.string,
})

EVENT_SCHEMA = vol.Schema({
    vol.Required("name"): cv.string,
    vol.Optional("date"): cv.string,
    vol.Optional("date_range"): EVENT_DATE_RANGE_SCHEMA,
})

CONFIG_SCHEMA = vol.Schema({
    vol.Optional(DOMAIN): vol.Any(None, vol.Schema({
        vol.Optional("events", default=[]): [EVENT_SCHEMA],
    })),
}, extra=vol.ALLOW_EXTRA)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """YAML-Konfiguration laden und WebSocket-API einmalig registrieren."""
    kairos_config = config.get(DOMAIN) or {}
    hass.data[DOMAIN] = {"custom_events": kairos_config.get("events", [])}

    # WS-Kommandos gehören in async_setup (nicht in setup_entry),
    # sonst werden sie bei jedem Reload erneut registriert.
    async_setup_ws(hass)

    # Dashboard-Karte mitliefern (kein manueller Ressourcen-Eintrag nötig)
    await async_register_card(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: KairosConfigEntry) -> bool:
    """Integration einrichten."""
    store = ScheduleStore(hass)
    await store.async_load()

    scheduler = KairosScheduler(hass, store)
    entry.runtime_data = KairosData(store=store, scheduler=scheduler)

    # Wird beim Entladen automatisch aufgerufen – auch wenn der Scheduler
    # noch gar nicht gestartet wurde.
    entry.async_on_unload(scheduler.async_stop)

    async def _start_scheduler(_hass: HomeAssistant) -> None:
        _LOGGER.debug("HA vollständig gestartet – Scheduler wird initialisiert")
        await scheduler.async_start()

    # Startet sofort, wenn HA schon läuft (Reload), sonst nach dem Start.
    # Die Abmeldung verhindert, dass ein vor dem Start entladener Scheduler
    # trotzdem noch losläuft.
    entry.async_on_unload(async_at_started(hass, _start_scheduler))

    _LOGGER.info("Kairos Integration geladen")
    return True


async def async_unload_entry(hass: HomeAssistant, entry: KairosConfigEntry) -> bool:
    """Integration entladen (Aufräumen erledigen die async_on_unload-Callbacks)."""
    _LOGGER.info("Kairos Integration entladen")
    return True


async def async_remove_entry(hass: HomeAssistant, entry: KairosConfigEntry) -> None:
    """Integration gelöscht: gespeicherte Zeitprogramme entfernen.

    Wird nur beim Löschen aufgerufen, nicht beim Neuladen oder Neustart.
    """
    await Store(hass, STORAGE_VERSION, STORAGE_KEY).async_remove()
    _LOGGER.info("Kairos gelöscht – gespeicherte Zeitprogramme entfernt")
