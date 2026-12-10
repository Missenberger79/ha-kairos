"""Konstanten für Kairos Integration."""

DOMAIN = "kairos"
VERSION = "1.0.0"

STORAGE_KEY = f"{DOMAIN}.schedules"
STORAGE_VERSION = 1

# Astro-Ereignisse
ASTRO_SUNRISE = "sunrise"
ASTRO_SUNSET = "sunset"
ASTRO_EVENTS = [ASTRO_SUNRISE, ASTRO_SUNSET, "dawn", "dusk", "noon", "midnight"]

# Unterstützte Entitäts-Domains
SUPPORTED_DOMAINS = ["light", "cover", "switch", "climate", "scene", "input_boolean"]

# Aktionstypen
ACTION_TURN_ON = "turn_on"
ACTION_TURN_OFF = "turn_off"
ACTION_COVER_OPEN = "open_cover"
ACTION_COVER_CLOSE = "close_cover"
ACTION_COVER_POSITION = "set_cover_position"
ACTION_SCENE = "turn_on"
ACTION_CLIMATE_TEMP = "set_temperature"

# Wochentage (ISO: 0=Mo, 6=So)
WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
WEEKDAY_NAMES = {
    "mon": "Montag",
    "tue": "Dienstag",
    "wed": "Mittwoch",
    "thu": "Donnerstag",
    "fri": "Freitag",
    "sat": "Samstag",
    "sun": "Sonntag",
}

# Service-Namen
SERVICE_CREATE_SCHEDULE = "create_schedule"
SERVICE_UPDATE_SCHEDULE = "update_schedule"
SERVICE_DELETE_SCHEDULE = "delete_schedule"
SERVICE_ENABLE_SCHEDULE = "enable_schedule"
SERVICE_DISABLE_SCHEDULE = "disable_schedule"
SERVICE_TRIGGER_SCHEDULE = "trigger_schedule"

# WS-Kommandos
WS_GET_SCHEDULES = f"{DOMAIN}/get_schedules"
WS_GET_SCHEDULE = f"{DOMAIN}/get_schedule"
WS_CREATE_SCHEDULE = f"{DOMAIN}/create_schedule"
WS_UPDATE_SCHEDULE = f"{DOMAIN}/update_schedule"
WS_DELETE_SCHEDULE = f"{DOMAIN}/delete_schedule"
WS_ENABLE_SCHEDULE = f"{DOMAIN}/enable_schedule"
WS_DISABLE_SCHEDULE = f"{DOMAIN}/disable_schedule"
WS_TRIGGER_SCHEDULE = f"{DOMAIN}/trigger_schedule"
WS_GET_EVENTS = f"{DOMAIN}/get_events"
