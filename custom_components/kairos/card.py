"""Kairos-Dashboard-Karte über die Integration ausliefern.

Die Integration stellt kairos-card.js unter CARD_URL bereit und meldet sie im
Frontend an. Ein manueller Eintrag unter Dashboards → Ressourcen ist nicht
nötig.
"""
from __future__ import annotations

import logging
from pathlib import Path

from homeassistant.components.http import StaticPathConfig
from homeassistant.core import HomeAssistant
from homeassistant.loader import async_get_integration

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

CARD_URL = "/kairos/frontend/kairos-card.js"
CARD_PATH = Path(__file__).parent / "frontend" / "kairos-card.js"


async def async_register_card(hass: HomeAssistant) -> None:
    """Karte als statische Datei bereitstellen und im Frontend laden lassen."""
    if hass.http is None:
        # Ohne HTTP-Server (z.B. in manchen Tests) gibt es nichts auszuliefern
        return

    await hass.http.async_register_static_paths(
        [StaticPathConfig(CARD_URL, str(CARD_PATH), cache_headers=False)]
    )

    if "frontend" not in hass.config.components:
        _LOGGER.debug("Frontend nicht geladen – Kairos-Karte wird nicht angemeldet")
        return

    # Import erst hier: frontend ist nur after_dependency
    from homeassistant.components.frontend import add_extra_js_url

    # Versionsparameter, damit Browser nach einem Update die neue Karte laden
    integration = await async_get_integration(hass, DOMAIN)
    add_extra_js_url(hass, f"{CARD_URL}?v={integration.version}")
