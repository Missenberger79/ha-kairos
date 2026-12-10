"""Laufzeitdaten der Kairos Config Entry (entry.runtime_data)."""
from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING

from homeassistant.config_entries import ConfigEntry, ConfigEntryState
from homeassistant.core import HomeAssistant

from .const import DOMAIN

if TYPE_CHECKING:
    from .scheduler import KairosScheduler
    from .store import ScheduleStore


@dataclass
class KairosData:
    """Alles, was zur Laufzeit an der Config Entry hängt."""

    store: ScheduleStore
    scheduler: KairosScheduler


KairosConfigEntry = ConfigEntry[KairosData]


def get_loaded_data(hass: HomeAssistant) -> KairosData | None:
    """Laufzeitdaten der (einzigen) geladenen Kairos-Entry oder None."""
    for entry in hass.config_entries.async_entries(DOMAIN):
        if entry.state is ConfigEntryState.LOADED:
            return entry.runtime_data
    return None
