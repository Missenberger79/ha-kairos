"""Tests für den Kairos Config Flow."""
from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from homeassistant.config_entries import SOURCE_USER
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType

from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.kairos.const import DOMAIN


@pytest.fixture
def mock_setup_entry():
    """async_setup_entry ersetzen – hier wird nur der Flow getestet."""
    with patch(
        "custom_components.kairos.async_setup_entry",
        new=AsyncMock(return_value=True),
    ) as mock:
        yield mock


async def test_user_flow_shows_form(hass: HomeAssistant) -> None:
    """Der Flow startet mit dem Bestätigungsformular ohne Eingabefelder."""
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_USER}
    )

    assert result["type"] is FlowResultType.FORM
    assert result["step_id"] == "user"
    assert result.get("errors") is None
    # Kein Schema bzw. leeres Schema: es gibt nichts einzustellen
    schema = result.get("data_schema")
    assert schema is None or len(schema.schema) == 0


async def test_user_flow_creates_entry(
    hass: HomeAssistant, mock_setup_entry: AsyncMock
) -> None:
    """Absenden legt die Config Entry an und richtet sie ein."""
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_USER}
    )
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {})
    await hass.async_block_till_done()

    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["title"] == "Kairos"
    assert result["data"] == {}
    assert len(mock_setup_entry.mock_calls) == 1

    entries = hass.config_entries.async_entries(DOMAIN)
    assert len(entries) == 1
    assert entries[0].title == "Kairos"


async def test_single_instance_only(
    hass: HomeAssistant, mock_setup_entry: AsyncMock
) -> None:
    """Eine zweite Instanz wird abgelehnt (single_config_entry im Manifest)."""
    MockConfigEntry(domain=DOMAIN, title="Kairos", data={}).add_to_hass(hass)

    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_USER}
    )

    assert result["type"] is FlowResultType.ABORT
    assert result["reason"] == "single_instance_allowed"
    assert len(hass.config_entries.async_entries(DOMAIN)) == 1
    assert len(mock_setup_entry.mock_calls) == 0
