"""Diagnose-Download für Kairos (Einstellungen → Geräte & Dienste → Kairos → ⋮)."""
from __future__ import annotations

from typing import Any

from homeassistant.core import HomeAssistant

from .const import DOMAIN
from .data import KairosConfigEntry


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant, entry: KairosConfigEntry
) -> dict[str, Any]:
    """Alle Zeitprogramme inkl. nächster Ausführung und letztem Überspring-Grund."""
    data = entry.runtime_data
    return {
        "custom_events": hass.data.get(DOMAIN, {}).get("custom_events", []),
        "schedules": [s.to_dict() for s in data.store.get_all()],
    }
