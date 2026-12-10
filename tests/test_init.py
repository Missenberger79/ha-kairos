"""Tests für Einrichten, Entladen und Löschen der Kairos-Integration."""
from __future__ import annotations

from typing import Any

from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant

from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.kairos.const import DOMAIN, STORAGE_KEY, STORAGE_VERSION


async def test_setup_unload_and_remove(
    hass: HomeAssistant, hass_storage: dict[str, Any]
) -> None:
    """Einrichten lädt den Speicher, Löschen entfernt ihn wieder."""
    hass_storage[STORAGE_KEY] = {
        "version": STORAGE_VERSION,
        "key": STORAGE_KEY,
        "data": {"schedules": []},
    }
    entry = MockConfigEntry(domain=DOMAIN, title="Kairos", data={})
    entry.add_to_hass(hass)

    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    assert entry.state is ConfigEntryState.LOADED
    assert entry.runtime_data.store.get_all() == []

    assert await hass.config_entries.async_unload(entry.entry_id)
    await hass.async_block_till_done()
    assert entry.state is ConfigEntryState.NOT_LOADED
    # Entladen (z.B. Neuladen) darf die Zeitprogramme nicht löschen
    assert STORAGE_KEY in hass_storage

    await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    assert STORAGE_KEY not in hass_storage
