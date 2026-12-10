"""WebSocket API für Kairos Frontend."""
from __future__ import annotations

import logging
from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant

from .const import (
    DOMAIN,
    WS_GET_SCHEDULES, WS_GET_SCHEDULE,
    WS_CREATE_SCHEDULE, WS_UPDATE_SCHEDULE, WS_DELETE_SCHEDULE,
    WS_ENABLE_SCHEDULE, WS_DISABLE_SCHEDULE, WS_TRIGGER_SCHEDULE,
    WS_GET_EVENTS,
    WEEKDAYS,
)
from .data import KairosData, get_loaded_data
from .events import get_all_events
from .models import Schedule, ScheduleTime, ScheduleAction, ScheduleCondition

_LOGGER = logging.getLogger(__name__)

ERR_NOT_LOADED = "not_loaded"
ERR_NOT_FOUND = "not_found"


def async_setup_ws(hass: HomeAssistant) -> None:
    """WebSocket-Kommandos registrieren (einmalig aus async_setup)."""
    websocket_api.async_register_command(hass, ws_get_schedules)
    websocket_api.async_register_command(hass, ws_get_schedule)
    websocket_api.async_register_command(hass, ws_create_schedule)
    websocket_api.async_register_command(hass, ws_update_schedule)
    websocket_api.async_register_command(hass, ws_delete_schedule)
    websocket_api.async_register_command(hass, ws_enable_schedule)
    websocket_api.async_register_command(hass, ws_disable_schedule)
    websocket_api.async_register_command(hass, ws_trigger_schedule)
    websocket_api.async_register_command(hass, ws_get_events)


def _get_data(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> KairosData | None:
    """Laufzeitdaten holen – sendet einen Fehler, wenn Kairos nicht geladen ist."""
    data = get_loaded_data(hass)
    if data is None:
        connection.send_error(msg["id"], ERR_NOT_LOADED, "Kairos is not loaded")
    return data


def _send_not_found(connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    connection.send_error(msg["id"], ERR_NOT_FOUND, "Schedule not found")


# ──────────────────────────────────────────────
# GET ALL SCHEDULES
# ──────────────────────────────────────────────
@websocket_api.websocket_command({vol.Required("type"): WS_GET_SCHEDULES})
@websocket_api.async_response
async def ws_get_schedules(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    if (data := _get_data(hass, connection, msg)) is None:
        return
    schedules = [s.to_dict() for s in data.store.get_all()]
    connection.send_result(msg["id"], {"schedules": schedules})


# ──────────────────────────────────────────────
# GET SINGLE SCHEDULE
# ──────────────────────────────────────────────
@websocket_api.websocket_command({
    vol.Required("type"): WS_GET_SCHEDULE,
    vol.Required("schedule_id"): str,
})
@websocket_api.async_response
async def ws_get_schedule(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    if (data := _get_data(hass, connection, msg)) is None:
        return
    schedule = data.store.get(msg["schedule_id"])
    if not schedule:
        _send_not_found(connection, msg)
        return
    connection.send_result(msg["id"], {"schedule": schedule.to_dict()})


# ──────────────────────────────────────────────
# CREATE SCHEDULE
# ──────────────────────────────────────────────
ASTRO_EVENT_VALIDATOR = vol.In(["sunrise", "sunset", "dawn", "dusk", "noon", "midnight"])

SCHEDULE_TIMEPOINT_SCHEMA = vol.Schema({
    vol.Required("time_type"): vol.In(["fixed", "astro"]),
    vol.Optional("time"): vol.Any(str, None),
    vol.Optional("astro_event"): vol.Any(ASTRO_EVENT_VALIDATOR, None),
    vol.Optional("astro_offset", default=0): int,
})

SCHEDULE_TIME_SCHEMA = vol.Schema({
    vol.Required("time_type"): vol.In(["fixed", "astro", "window"]),
    vol.Optional("time"): vol.Any(str, None),
    vol.Optional("astro_event"): vol.Any(ASTRO_EVENT_VALIDATOR, None),
    vol.Optional("astro_offset", default=0): int,
    # Fenster-Felder (nur bei time_type=="window")
    vol.Optional("window_start"): vol.Any(SCHEDULE_TIMEPOINT_SCHEMA, None),
    vol.Optional("window_end"):   vol.Any(SCHEDULE_TIMEPOINT_SCHEMA, None),
})

SCHEDULE_ACTION_SCHEMA = vol.Schema({
    vol.Required("service"): str,
    vol.Required("entity_id"): str,
    vol.Optional("service_data", default={}): dict,
})

CONDITION_SCHEMA = vol.Schema({
    vol.Optional("cond_type", default="sensor"): vol.In(["sensor", "astro", "state", "sun", "daterange"]),
    vol.Optional("logic_op", default="and"): vol.In(["and", "or"]),
    # Sensor-Felder
    vol.Optional("sensor_id", default=""): str,
    vol.Optional("operator", default=">"): vol.In([">", "<", ">=", "<=", "="]),
    vol.Optional("value", default=0.0): vol.Coerce(float),
    vol.Optional("compare_entity", default=None): vol.Any(str, None),
    # Daterange-Felder
    vol.Optional("date_from", default=""): str,
    vol.Optional("date_to",   default=""): str,
    # Astro-Felder
    vol.Optional("astro_event", default="sunrise"): ASTRO_EVENT_VALIDATOR,
    vol.Optional("astro_rel", default="before"): vol.In(["before", "after"]),
    vol.Optional("astro_offset", default=0): int,
    # State-Felder
    vol.Optional("state_val", default="on"): vol.In(["on", "off"]),
    # Sun-Felder
    vol.Optional("sun_attr", default="above_horizon"): vol.In([
        "above_horizon", "elevation", "azimuth", "rising",
        "next_rising", "next_setting", "next_dawn", "next_dusk", "next_noon", "next_midnight",
    ]),
})

SCHEDULE_SCHEMA = vol.Schema({
    vol.Required("name"): str,
    vol.Required("entity_id"): str,
    vol.Required("entity_type"): str,
    vol.Optional("enabled", default=True): bool,
    vol.Optional("comment", default=""): str,
    vol.Optional("disabled_until", default=None): vol.Any(str, None),
    vol.Optional("block_sensor", default=None): vol.Any(str, None),
    vol.Optional("block_state", default="on"): vol.In(["on", "off"]),
    vol.Optional("weekdays", default=WEEKDAYS): [vol.In(WEEKDAYS)],
    vol.Required("schedule_time"): SCHEDULE_TIME_SCHEMA,
    vol.Required("action"): SCHEDULE_ACTION_SCHEMA,
    vol.Optional("conditions", default=[]): [CONDITION_SCHEMA],
})


# Anlegen/Ändern/Löschen/Auslösen nur für Admins: Ein Zeitprogramm kann
# jeden beliebigen Service aufrufen (action.service ist frei wählbar).
@websocket_api.websocket_command({
    vol.Required("type"): WS_CREATE_SCHEDULE,
    **SCHEDULE_SCHEMA.schema,
})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_create_schedule(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    if (data := _get_data(hass, connection, msg)) is None:
        return

    schedule = Schedule(
        name=msg["name"],
        entity_id=msg["entity_id"],
        entity_type=msg["entity_type"],
        enabled=msg.get("enabled", True),
        comment=msg.get("comment", ""),
        disabled_until=msg.get("disabled_until") or None,
        block_sensor=msg.get("block_sensor") or None,
        block_state=msg.get("block_state", "on"),
        weekdays=msg.get("weekdays", WEEKDAYS),
        schedule_time=ScheduleTime.from_dict(msg["schedule_time"]),
        action=ScheduleAction.from_dict(msg["action"]),
        conditions=[ScheduleCondition.from_dict(c) for c in msg.get("conditions", [])],
    )

    created = await data.store.async_create(schedule)
    await data.scheduler.async_reload_schedule(created)

    connection.send_result(msg["id"], {"schedule": created.to_dict()})
    _fire_update_event(hass, "created", created.id)


# ──────────────────────────────────────────────
# UPDATE SCHEDULE
# ──────────────────────────────────────────────
@websocket_api.websocket_command({
    vol.Required("type"): WS_UPDATE_SCHEDULE,
    vol.Required("schedule_id"): str,
    **SCHEDULE_SCHEMA.schema,
})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_update_schedule(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    if (data := _get_data(hass, connection, msg)) is None:
        return

    existing = data.store.get(msg["schedule_id"])
    if not existing:
        _send_not_found(connection, msg)
        return

    existing.name = msg["name"]
    existing.entity_id = msg["entity_id"]
    existing.entity_type = msg["entity_type"]
    existing.enabled = msg.get("enabled", existing.enabled)
    existing.comment = msg.get("comment", "")
    existing.disabled_until = msg.get("disabled_until") or None
    existing.block_sensor = msg.get("block_sensor") or None
    existing.block_state = msg.get("block_state", "on")
    existing.weekdays = msg.get("weekdays", existing.weekdays)
    existing.schedule_time = ScheduleTime.from_dict(msg["schedule_time"])
    existing.action = ScheduleAction.from_dict(msg["action"])
    existing.conditions = [ScheduleCondition.from_dict(c) for c in msg.get("conditions", [])]

    updated = await data.store.async_update(existing)
    await data.scheduler.async_reload_schedule(updated)

    connection.send_result(msg["id"], {"schedule": updated.to_dict()})
    _fire_update_event(hass, "updated", updated.id)


# ──────────────────────────────────────────────
# DELETE SCHEDULE
# ──────────────────────────────────────────────
@websocket_api.websocket_command({
    vol.Required("type"): WS_DELETE_SCHEDULE,
    vol.Required("schedule_id"): str,
})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_delete_schedule(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    if (data := _get_data(hass, connection, msg)) is None:
        return

    # Timer UND Window-Listener abbauen
    await data.scheduler.async_unschedule(msg["schedule_id"])
    if not await data.store.async_delete(msg["schedule_id"]):
        _send_not_found(connection, msg)
        return

    connection.send_result(msg["id"], {"success": True})
    _fire_update_event(hass, "deleted", msg["schedule_id"])


# ──────────────────────────────────────────────
# ENABLE / DISABLE
# (bewusst ohne Admin-Pflicht: Pausieren/Fortsetzen ruft nur bestehende,
#  von einem Admin angelegte Programme auf)
# ──────────────────────────────────────────────
@websocket_api.websocket_command({
    vol.Required("type"): WS_ENABLE_SCHEDULE,
    vol.Required("schedule_id"): str,
})
@websocket_api.async_response
async def ws_enable_schedule(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    await _set_enabled(hass, connection, msg, True)


@websocket_api.websocket_command({
    vol.Required("type"): WS_DISABLE_SCHEDULE,
    vol.Required("schedule_id"): str,
})
@websocket_api.async_response
async def ws_disable_schedule(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    await _set_enabled(hass, connection, msg, False)


async def _set_enabled(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
    enabled: bool,
) -> None:
    if (data := _get_data(hass, connection, msg)) is None:
        return

    if not await data.store.async_set_enabled(msg["schedule_id"], enabled):
        _send_not_found(connection, msg)
        return

    schedule = data.store.get(msg["schedule_id"])
    await data.scheduler.async_reload_schedule(schedule)
    connection.send_result(msg["id"], {"success": True, "enabled": enabled})
    _fire_update_event(hass, "updated", msg["schedule_id"])


# ──────────────────────────────────────────────
# TRIGGER NOW (Manueller Test)
# ──────────────────────────────────────────────
@websocket_api.websocket_command({
    vol.Required("type"): WS_TRIGGER_SCHEDULE,
    vol.Required("schedule_id"): str,
})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_trigger_schedule(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    if (data := _get_data(hass, connection, msg)) is None:
        return
    if not await data.scheduler.async_trigger_now(msg["schedule_id"]):
        _send_not_found(connection, msg)
        return
    connection.send_result(msg["id"], {"success": True})


# ──────────────────────────────────────────────
# EVENTS (Datumsbedingungen)
# ──────────────────────────────────────────────
@websocket_api.websocket_command({vol.Required("type"): WS_GET_EVENTS})
@websocket_api.async_response
async def ws_get_events(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Alle verfügbaren Events für Datumsbedingungen zurückgeben."""
    custom_events = hass.data.get(DOMAIN, {}).get("custom_events", [])
    connection.send_result(msg["id"], {"events": get_all_events(custom_events)})


# ──────────────────────────────────────────────
# Helper
# ──────────────────────────────────────────────
def _fire_update_event(hass: HomeAssistant, action: str, schedule_id: str) -> None:
    hass.bus.async_fire(f"{DOMAIN}_schedule_changed", {
        "action": action,
        "schedule_id": schedule_id,
    })
