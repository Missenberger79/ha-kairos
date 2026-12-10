"""Config Flow für Kairos."""
from __future__ import annotations

from typing import Any

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult

from .const import DOMAIN


class KairosConfigFlow(ConfigFlow, domain=DOMAIN):
    """Config Flow für die Kairos Integration.

    Es gibt nichts einzustellen – ein Klick auf „Absenden“ legt die Instanz an.
    Mehrfach-Instanzen verhindert "single_config_entry" im Manifest.
    """

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Bestätigungsschritt."""
        if user_input is not None:
            return self.async_create_entry(title="Kairos", data={})

        return self.async_show_form(step_id="user")
