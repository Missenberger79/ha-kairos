/**
 * Kairos Card v2.12.0
 * Requires: custom_components/kairos >= 2.0.9
 * Professionelle Zeitprogramme für Home Assistant
 */

const DOMAIN              = "kairos";
const CARD_VERSION        = "2.13.17";
const MIN_BACKEND_VERSION = "2.0.8";
const WS = {
  GET_SCHEDULES:    `${DOMAIN}/get_schedules`,
  CREATE_SCHEDULE:  `${DOMAIN}/create_schedule`,
  UPDATE_SCHEDULE:  `${DOMAIN}/update_schedule`,
  DELETE_SCHEDULE:  `${DOMAIN}/delete_schedule`,
  ENABLE_SCHEDULE:  `${DOMAIN}/enable_schedule`,
  DISABLE_SCHEDULE: `${DOMAIN}/disable_schedule`,
  TRIGGER_SCHEDULE: `${DOMAIN}/trigger_schedule`,
  GET_EVENTS:       `${DOMAIN}/get_events`,
};

const WEEKDAYS  = ["mon","tue","wed","thu","fri","sat","sun"];
const WD_LABELS = ["Mo","Di","Mi","Do","Fr","Sa","So"];

const ENTITY_TYPE_ICONS = {
  light:"mdi:lightbulb", cover:"mdi:window-shutter",
  switch:"mdi:toggle-switch", climate:"mdi:thermostat", scene:"mdi:palette",
  media_player:"mdi:speaker",
};
const ICON_COLORS = {
  light:"#854F0B", cover:"#185FA5", switch:"#3B6D11", climate:"#A32D2D", scene:"#534AB7",
  media_player:"#0a6b5e",
};

function getActionsForType(t) {
  return ({
    light:        [{v:"light.turn_on",l:"Einschalten"},{v:"light.turn_on_brightness",l:"Einschalten mit Helligkeit"},{v:"light.turn_off",l:"Ausschalten"}],
    cover:        [{v:"cover.open_cover",l:"Öffnen / Hochfahren"},{v:"cover.close_cover",l:"Schließen / Runterfahren"},{v:"cover.set_cover_position",l:"Position anfahren"}],
    switch:       [{v:"switch.turn_on",l:"Einschalten"},{v:"switch.turn_off",l:"Ausschalten"}],
    climate:      [{v:"climate.set_temperature",l:"Temperatur setzen"}],
    scene:        [{v:"scene.turn_on",l:"Szene aktivieren"}],
    input_boolean:[{v:"input_boolean.turn_on",l:"Einschalten"},{v:"input_boolean.turn_off",l:"Ausschalten"}],
    media_player: [
      {v:"media_player.play_favorite", l:"Favorit/Playlist spielen"},
      {v:"media_player.media_stop",    l:"Stoppen"},
    ],
  }[t]) || [{v:"homeassistant.turn_on",l:"Einschalten"},{v:"homeassistant.turn_off",l:"Ausschalten"}];
}

function resolveService(v) {
  if (v === "light.turn_on_brightness")   return "light.turn_on";
  if (v === "media_player.play_favorite") return "media_player.play_media";
  return v;
}
function detectActionValue(svc, data) {
  if (svc === "light.turn_on" && data?.brightness_pct) return "light.turn_on_brightness";
  if (svc === "media_player.play_media") return "media_player.play_favorite";
  return svc;
}

// Ist diese Aktion ein Cover-Abwärts-Befehl?
function isCoverDown(svc) {
  return svc === "cover.close_cover" || svc === "cover.set_cover_position";
}
function isNextSunAttr(a) { return a?.startsWith("next_"); }

async function clipboardWrite(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
  } else {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;top:-9999px;left:-9999px";
    document.body.appendChild(ta);
    ta.focus(); ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
  }
}

async function clipboardRead() {
  if (navigator.clipboard?.readText) {
    return await navigator.clipboard.readText();
  }
  throw new Error("Zwischenablage-Lesen nicht verfügbar. Bitte Strg+V in das Import-Feld einfügen.");
}

function _fmtTimePoint(tp, hass) {
  if (!tp) return "?";
  if (tp.time_type === "fixed") return tp.time || "?";
  const _evLabels = {sunrise:"☀ Aufgang", sunset:"🌙 Untergang", dawn:"🌅 Dämmerung↑", dusk:"🌆 Dämmerung↓", noon:"☀ Mittag", midnight:"🌑 Tiefstand"};
  const ev  = _evLabels[tp.astro_event] || tp.astro_event;
  const off = tp.astro_offset || 0;
  const offStr = off ? ` ${off>0?"+":""}${off} min` : "";
  if (hass) {
    const sun = hass.states["sun.sun"];
    const _fmtEvMap = {sunrise:"next_rising", sunset:"next_setting", dawn:"next_dawn", dusk:"next_dusk", noon:"next_noon", midnight:"next_midnight"};
    const raw = sun?.attributes[_fmtEvMap[tp.astro_event] || "next_rising"];
    if (raw) {
      try {
        const dt = new Date(raw);
        dt.setMinutes(dt.getMinutes() + off);
        return dt.toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"});
      } catch(e) {}
    }
  }
  return ev + offStr;
}

function fmtTime(s, hass) {
  const st = s.schedule_time;
  if (!st) return {main:"?", sub:""};
  if (st.time_type === "window") {
    const start = _fmtTimePoint(st.window_start, hass);
    const end   = _fmtTimePoint(st.window_end,   hass);
    return {main: `${start}–<br>${end}`, sub: "⏱ Fenster"};
  }
  if (st.time_type === "fixed") return {main: st.time || "?", sub:""};
  const _evLabels = {sunrise:"☀ Aufgang", sunset:"🌙 Untergang", dawn:"🌅 Dämmerung↑", dusk:"🌆 Dämmerung↓", noon:"☀ Mittag", midnight:"🌑 Tiefstand"};
  const ev  = _evLabels[st.astro_event] || st.astro_event;
  const off = st.astro_offset || 0;
  const offStr = off ? ` ${off>0?"+":""}${off} min` : "";
  if (hass) {
    const sun = hass.states["sun.sun"];
    const _fmtEvMap = {sunrise:"next_rising", sunset:"next_setting", dawn:"next_dawn", dusk:"next_dusk", noon:"next_noon", midnight:"next_midnight"};
    const raw = sun?.attributes[_fmtEvMap[st.astro_event] || "next_rising"];
    if (raw) {
      try {
        const dt = new Date(raw);
        dt.setMinutes(dt.getMinutes() + off);
        const t = dt.toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"});
        return {main: t, sub: ev + offStr};
      } catch(e) {}
    }
  }
  return {main: ev, sub: offStr ? offStr.trim() : ""};
}

function _suggestName(ttype, time, astroEvent, astroOffset, actVal, actData, windowStart, windowEnd) {
  // Zeitanteil
  let timePart = "";
  if (ttype === "fixed") {
    timePart = time || "";
  } else if (ttype === "window") {
    const s = windowStart?.time_type==="fixed" ? windowStart?.time : "Fenster";
    const e = windowEnd?.time_type==="fixed"   ? windowEnd?.time   : "";
    timePart = e ? `${s}–${e}` : s;
  } else {
    const evShort = {sunrise:"Aufgang", sunset:"Untergang", dawn:"Dämmerung↑", dusk:"Dämmerung↓", noon:"Mittag", midnight:"Tiefstand"};
    timePart = evShort[astroEvent] || astroEvent;
    const off = parseInt(astroOffset) || 0;
    if (off) timePart += (off > 0 ? "+" : "") + off;
  }
  // Aktionsanteil
  let actPart = "";
  if (actVal === "light.turn_on_brightness")
    actPart = actData?.brightness_pct ? `Ein ${actData.brightness_pct}%` : "Einschalten";
  else if (actVal === "light.turn_on")
    actPart = "Einschalten";
  else if (actVal === "light.turn_off")    actPart = "Ausschalten";
  else if (actVal === "cover.open_cover")  actPart = "Öffnen";
  else if (actVal === "cover.close_cover") actPart = "Schließen";
  else if (actVal === "cover.set_cover_position") actPart = `Position ${actData?.position ?? ""}%`;
  else if (actVal === "switch.turn_on")    actPart = "Einschalten";
  else if (actVal === "switch.turn_off")   actPart = "Ausschalten";
  else if (actVal === "climate.set_temperature") actPart = `${actData?.temperature ?? ""}°C`;
  else if (actVal === "scene.turn_on")     actPart = "Szene";
  else actPart = actVal.split(".")[1] || "";
  return [timePart, actPart].filter(Boolean).join(" ");
}

function fmtActionLabel(svc, data) {
  return ({
    "light.turn_on":            data?.brightness_pct ? `Einschalten · ${data.brightness_pct}%${data?.rgb_color?" 🎨":""}${data?.color_temp_kelvin?" 🌡":""}` : `Einschalten${data?.rgb_color?" 🎨":""}${data?.color_temp_kelvin?" 🌡":""}`,
    "light.turn_off":           "Ausschalten",
    "cover.open_cover":         "Öffnen / Hochfahren",
    "cover.close_cover":        "Schließen / Runterfahren",
    "cover.set_cover_position": `Position · ${data?.position ?? "?"}%`,
    "switch.turn_on":           "Einschalten",
    "switch.turn_off":          "Ausschalten",
    "climate.set_temperature":  `Temperatur · ${data?.temperature ?? "?"}°C`,
    "scene.turn_on":            "Szene aktivieren",
    "input_boolean.turn_on":    "Einschalten",
    "input_boolean.turn_off":   "Ausschalten",
    "media_player.play_favorite": data?.favorite_name
      ? `▶ ${data.favorite_name}${data.volume_level!=null?" · "+data.volume_level+"%":""}`
      : "Favorit spielen",
    "media_player.media_stop":    "Stoppen",
    "media_player.turn_off":    "Ausschalten",
  }[svc]) || svc;
}

// ─── Shared Bedingungs-Badges ────────────────────
function condBadgesHTML(conditions, hass, events_) {
  if (!conditions?.length) return "";
  return `<div class="zcond-badges">${conditions.map(c => {
        if (c.cond_type === "daterange") {
          // Auswerten ob heute im Zeitraum liegt
          const events = events_ || [];
          const resolveDate = (name) => {
            if (!name) return null;
            const ev = events.find(e => e.name === name);
            if (ev?.date) return ev.date; // "MM-DD" oder "YYYY-MM-DD"
            // Custom-Datum direkt
            return name;
          };
          const toMMDD = (raw) => {
            if (!raw) return null;
            // Format: "MM-DD" oder "YYYY-MM-DD"
            const parts = raw.split("-");
            if (parts.length === 2) return raw; // MM-DD
            if (parts.length === 3) return `${parts[1]}-${parts[2]}`; // YYYY-MM-DD → MM-DD
            return null;
          };
          const now = new Date();
          const todayMMDD = `${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`;
          const fromMMDD = toMMDD(resolveDate(c.date_from));
          const toMMDD2  = toMMDD(resolveDate(c.date_to));
          let met = null;
          if (fromMMDD && toMMDD2) {
            if (fromMMDD <= toMMDD2) {
              met = todayMMDD >= fromMMDD && todayMMDD <= toMMDD2;
            } else {
              // Über Jahreswechsel
              met = todayMMDD >= fromMMDD || todayMMDD <= toMMDD2;
            }
          }
          const col = met===null?"#888":met?"#3B6D11":"#A32D2D";
          // Label mit Datum in Klammer
          const fmtLabel = (name) => {
            if (!name) return "?";
            const ev = events.find(e => e.name === name);
            if (ev?.date) {
              const mmdd = toMMDD(ev.date);
              if (mmdd) {
                const [mm,dd] = mmdd.split("-");
                return `${name} (${dd}.${mm}.)`;
              }
            }
            return name;
          };
          return `<span class="zcond-badge" style="border-color:${col};color:${col}">📅 ${fmtLabel(c.date_from)} – ${fmtLabel(c.date_to)}</span>`;
        }
        if (c.cond_type === "astro") {
          const sun = hass?.states?.["sun.sun"];
          const sunUp = sun?.state === "above_horizon";
          const met = c.astro_rel==="after"?(c.astro_event==="sunset"?!sunUp:sunUp):(c.astro_event==="sunset"?sunUp:!sunUp);
          const col = met?"#3B6D11":"#A32D2D";
          const ev  = c.astro_event==="sunrise"?"Aufgang":"Untergang";
          const rel = c.astro_rel==="after"?"nach":"vor";
          const off = c.astro_offset?(c.astro_offset>0?"+":"")+c.astro_offset+"min":"";
          return '<span class="zcond-badge" style="border-color:'+col+';color:'+col+'">'+rel+' '+ev+off+'</span>';
        }
        if (c.cond_type === "sun") {
          const sun = hass?.states?.["sun.sun"];
          const attr = c.sun_attr||"above_horizon";
          let cur = null;
          if (sun) { cur = attr==="above_horizon"?(sun.state==="above_horizon"?1:0):attr==="rising"?(sun.attributes.rising?1:0):(sun.attributes[attr]??null); }
          let met = null;
          if (cur !== null) {
            const v = parseFloat(c.value)??1, op = c.operator||"=";
            met = (attr==="above_horizon"||attr==="rising") ? cur===v : (op===">"?cur>v:op==="<"?cur<v:op===">="?cur>=v:op==="<="?cur<=v:cur===v);
          }
          const col = met===null?"#888":met?"#3B6D11":"#A32D2D";
          const attrLabel = attr==="above_horizon"?"Horizont":attr==="elevation"?"Elevation":attr==="azimuth"?"Azimuth":"Aufgehend";
          return '<span class="zcond-badge" style="border-color:'+col+';color:'+col+'">☀ '+attrLabel+'</span>';
        }
        if (c.cond_type === "state") {
          const cst = c.sensor_id ? hass?.states?.[c.sensor_id] : null;
          const met = cst ? (c.state_val==="on" ? ["on","true","home","open"].includes(cst.state) : !["on","true","home","open"].includes(cst.state)) : null;
          const col = met===null?"#888":met?"#3B6D11":"#A32D2D";
          const nm  = cst?.attributes?.friendly_name||c.sensor_id?.split(".")?.[1]||"?";
          return '<span class="zcond-badge" style="border-color:'+col+';color:'+col+'">'+nm+' '+(c.state_val||"on")+'</span>';
        }
        const cst = hass?.states[c.sensor_id];
        const cur = cst ? parseFloat(cst.state) : null;
        let met = null;
        if (cur !== null && !isNaN(cur)) {
          if (c.operator===">")  met=cur>c.value;
          if (c.operator==="<")  met=cur<c.value;
          if (c.operator===">=") met=cur>=c.value;
          if (c.operator==="<=") met=cur<=c.value;
          if (c.operator==="=")  met=cur===c.value;
        }
        const col = met===null?"#888":met?"#3B6D11":"#A32D2D";
        const nm  = cst?.attributes?.friendly_name||c.sensor_id.split(".")[1]||c.sensor_id;
        const cmpLabel = c.compare_entity ? (hass?.states[c.compare_entity]?.attributes?.friendly_name||c.compare_entity.split(".")[1]) : c.value;
        return `<span class="zcond-badge" style="border-color:${col};color:${col}"
          data-cond="${encodeURIComponent(JSON.stringify(c))}"
          title="${c.sensor_id}: ${cur??'?'}">${nm} ${c.operator} ${cmpLabel}</span>`;
}).join("")}</div>`;
}

// ─── Shared Zeit-HTML ────────────────────────────
// Feste Breite, Haupt- und Unterzeile immer reserviert → bündige Ausrichtung
function timeHTML(s, hass) {
  const {main, sub} = fmtTime(s, hass);
  const isWindow = s?.schedule_time?.time_type === "window";
  return `<div class="ztime">
    <div class="ztime-main${isWindow?" window":""}">${main}</div>
    <div class="ztime-sub">${sub}</div>
  </div>`;
}

// ─── CSS ────────────────────────────────────────
const BASE_STYLES = `
  :host{display:block}

  /* Zeit-Spalte */
  .ztime{width:80px;min-width:80px;max-width:80px;flex-shrink:0;display:flex;flex-direction:column;justify-content:flex-start;padding-top:1px}
  .ztime-main{font-size:16px;font-weight:500;color:var(--primary-text-color);line-height:1.15;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .ztime-main.window{font-size:13px;white-space:normal;line-height:1.4}
  .ztime-sub{font-size:10px;color:var(--secondary-text-color);line-height:1.3;min-height:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .ztime.blocked .ztime-main{color:var(--error-color,#e53935)}
  .ztime.blocked .ztime-sub{color:var(--error-color,#e53935);opacity:.8}

  /* Wochentag-Pills */
  .zpills{display:flex;gap:3px;margin-top:3px;flex-wrap:wrap}
  .zpill{font-size:10px;padding:1px 5px;border-radius:4px;background:var(--secondary-background-color);color:var(--secondary-text-color);border:1px solid var(--divider-color)}
  .zpill.on{background:#1a5fa0;color:#fff;border-color:#1a5fa0;background:color-mix(in srgb,#185FA5 30%,var(--card-background-color));border-color:color-mix(in srgb,#185FA5 70%,transparent)}

  /* Entitäts-Icon Badge */
  .zdev-icon{border-radius:8px;display:flex;align-items:center;justify-content:center;flex-shrink:0}
  .zdev-icon.light{background:#faeeda;color:#854F0B;background:color-mix(in srgb,#FAEEDA 60%,var(--card-background-color));color:color-mix(in srgb,#854F0B 80%,var(--primary-text-color))}
  .zdev-icon.cover{background:#e6f1fb;color:#185FA5;background:color-mix(in srgb,#E6F1FB 60%,var(--card-background-color));color:color-mix(in srgb,#185FA5 80%,var(--primary-text-color))}
  .zdev-icon.switch{background:#eaf3de;color:#3B6D11;background:color-mix(in srgb,#EAF3DE 60%,var(--card-background-color));color:color-mix(in srgb,#3B6D11 80%,var(--primary-text-color))}
  .zdev-icon.climate{background:#fcebeb;color:#A32D2D;background:color-mix(in srgb,#FCEBEB 60%,var(--card-background-color));color:color-mix(in srgb,#A32D2D 80%,var(--primary-text-color))}
  .zdev-icon.scene{background:#eeedfe;color:#534AB7;background:color-mix(in srgb,#EEEDFE 60%,var(--card-background-color));color:color-mix(in srgb,#534AB7 80%,var(--primary-text-color))}
  .zdev-icon.default{background:var(--secondary-background-color);color:var(--secondary-text-color)}

  /* Toggle */
  .ztgl{position:relative;display:inline-block;flex-shrink:0}
  .ztgl input{opacity:0;width:0;height:0;position:absolute}
  .ztgl-s{position:absolute;inset:0;background:var(--disabled-text-color);border-radius:99px;cursor:pointer;transition:.2s}
  .ztgl input:checked~.ztgl-s{background:var(--primary-color)}
  .ztgl.row .ztgl-s{background:var(--zt-toggle-off,#c0392b)}
  .ztgl.row input:checked~.ztgl-s{background:var(--zt-toggle-on,#27ae60)}
  .ztgl-s:before{content:"";position:absolute;background:#fff;border-radius:50%;transition:.2s}
  .ztgl.lg{width:38px;height:22px;min-width:38px;min-height:44px;display:flex;align-items:center}
  .ztgl.lg .ztgl-s{top:11px;left:0;right:0;bottom:11px;position:absolute}
  .ztgl.lg .ztgl-s:before{height:16px;width:16px;left:3px;bottom:3px}
  .ztgl.lg input:checked~.ztgl-s:before{transform:translateX(16px)}
  .ztgl.sm{width:28px;height:16px}
  .ztgl.sm .ztgl-s:before{height:12px;width:12px;left:2px;bottom:2px}
  .ztgl.sm input:checked~.ztgl-s:before{transform:translateX(12px)}

  /* Icon-Buttons — 44px touch target */
  .zbtn{background:none;border:none;cursor:pointer;color:var(--secondary-text-color);border-radius:6px;padding:0;min-width:44px;min-height:44px;line-height:1;transition:background .12s,color .12s;display:flex;align-items:center;justify-content:center}
  .zbtn ha-icon{--mdc-icon-size:20px}
  .zbtn:hover{background:var(--secondary-background-color);color:var(--primary-text-color)}
  .zbtn.trigger:hover{background:color-mix(in srgb,#EAF3DE 70%,var(--card-background-color));color:color-mix(in srgb,#3B6D11 90%,var(--primary-text-color))}
  .zbtn.danger:hover{background:color-mix(in srgb,#FCEBEB 70%,var(--card-background-color));color:color-mix(in srgb,#A32D2D 90%,var(--primary-text-color))}

  /* Cover Quick-Buttons */
  .zcov{display:flex;align-items:center;gap:3px;flex-wrap:wrap}
  .zcov-pos{font-size:12px;color:var(--secondary-text-color);min-width:32px;text-align:right}
  .zcbtn{background:none;border:1px solid var(--divider-color);border-radius:6px;cursor:pointer;padding:0;min-width:44px;min-height:44px;color:var(--secondary-text-color);display:flex;align-items:center;justify-content:center;transition:background .12s,color .12s}
  .zcbtn:hover{background:var(--primary-color);color:#fff;border-color:var(--primary-color)}
  .zcbtn.blocked{border-color:var(--error-color,#e53935);color:var(--error-color,#e53935);opacity:.7}
  .zcbtn.blocked:hover{background:var(--error-color,#e53935);color:#fff}
  .zblock-badge{font-size:14px}
  .zclim{display:flex;flex-direction:column;align-items:flex-end}
  .zclim-cur{font-size:16px;font-weight:500;color:var(--primary-text-color);line-height:1.2}
  .zclim-tgt{font-size:11px;color:var(--secondary-text-color)}

  /* Konditionen-Badges */
  .zcond-badges{display:flex;gap:4px;flex-wrap:wrap;margin-top:3px}
  .zcond-badge{font-size:10px;padding:1px 5px;border-radius:4px;border:1px solid;background:none}

  /* Dialog */
  .zoverlay{position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:9999;display:flex;align-items:center;justify-content:center;padding:env(safe-area-inset-top,16px) env(safe-area-inset-right,16px) env(safe-area-inset-bottom,16px) env(safe-area-inset-left,16px);padding:max(env(safe-area-inset-top),16px) max(env(safe-area-inset-right),16px) max(env(safe-area-inset-bottom),16px) max(env(safe-area-inset-left),16px);box-sizing:border-box}
  .zdlg{background:var(--card-background-color);border-radius:12px;padding:20px;width:min(480px,100%);max-height:90vh;overflow-y:auto;box-sizing:border-box;-webkit-overflow-scrolling:touch}
  .zdlg-title{font-size:17px;font-weight:500;color:var(--primary-text-color);margin-bottom:16px}
  .zfg{margin-bottom:12px}
  .zfg label{display:block;font-size:11px;font-weight:500;color:var(--secondary-text-color);margin-bottom:5px;text-transform:uppercase;letter-spacing:.5px}
  .zfg input,.zfg select{width:100%;padding:10px 12px;min-height:44px;border-radius:6px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);font-size:14px;box-sizing:border-box}
  .zfg input:focus,.zfg select:focus{outline:2px solid var(--primary-color);border-color:transparent}
  .zrow2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  @media (max-width:400px){.zrow2{grid-template-columns:1fr}}
  .zapreview{margin-top:-6px;margin-bottom:10px;padding:7px 10px;border-radius:6px;background:var(--secondary-background-color);font-size:12px;color:var(--secondary-text-color);border-left:3px solid var(--primary-color);word-break:break-word}
  .zwd-picker{display:flex;gap:5px;flex-wrap:wrap}
  .zdlg-footer{display:flex;flex-direction:column;gap:8px;margin-top:16px}
  .zdlg-footer-name{width:100%;padding:8px 10px;border-radius:6px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);font-size:14px;box-sizing:border-box;min-height:44px}
  .zdlg-footer-btns{display:flex;justify-content:flex-end;gap:10px}
  .zbtn-cancel{padding:10px 18px;min-height:44px;border-radius:6px;border:1px solid var(--divider-color);background:none;color:var(--secondary-text-color);font-size:14px;cursor:pointer}
  .zhelp-overlay{position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box}
  .zhelp-box{background:var(--card-background-color);border-radius:12px;padding:24px;max-width:380px;width:100%}
  .zhelp-title{font-size:15px;font-weight:600;color:var(--primary-text-color);margin-bottom:12px}
  .zhelp-step{display:flex;gap:10px;margin-bottom:10px;font-size:13px;color:var(--secondary-text-color);line-height:1.5}
  .zhelp-num{background:var(--primary-color);color:#fff;border-radius:50%;width:22px;height:22px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;flex-shrink:0;margin-top:1px}
  .zhelp-close{margin-top:16px;width:100%;padding:10px;border-radius:6px;border:none;background:var(--primary-color);color:#fff;font-size:14px;cursor:pointer}
  .zbtn-save{padding:10px 20px;min-height:44px;border-radius:6px;border:none;background:var(--primary-color);color:#fff;font-size:14px;font-weight:500;cursor:pointer}
  .zbtn-save:hover{opacity:.9}
  .zcond-row{display:flex;flex-direction:column;gap:8px;margin-bottom:4px;padding:10px;border-radius:8px;border:1px solid var(--divider-color);background:var(--secondary-background-color)}
  .zcond-logic{display:flex;align-items:center;gap:6px;margin:4px 0}
  .zcond-logic-btn{padding:4px 12px;border-radius:99px;border:1px solid var(--divider-color);background:none;color:var(--secondary-text-color);font-size:11px;font-weight:600;cursor:pointer;min-height:32px;transition:background .12s,color .12s,border-color .12s}
  .zcond-logic-btn.active{background:var(--primary-color);color:#fff;border-color:var(--primary-color)}
  .zcond-logic-line{flex:1;height:1px;background:var(--divider-color)}
  .zcond-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .zcond-picker-wrap{flex:1;min-width:0}
  .zcond-status{width:22px;height:22px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:11px;font-weight:700}
  .zcond-status.met{background:#eaf3de;color:#3B6D11;background:color-mix(in srgb,#EAF3DE 70%,var(--card-background-color));color:color-mix(in srgb,#3B6D11 90%,var(--primary-text-color))}
  .zcond-status.unmet{background:#FCEBEB;color:#A32D2D}
  .zcond-status.unknown{background:var(--secondary-background-color);color:var(--secondary-text-color);border:1px solid var(--divider-color)}
  .zcond-del{background:none;border:1px solid var(--divider-color);border-radius:6px;cursor:pointer;color:var(--secondary-text-color);font-size:12px;padding:6px 10px;white-space:nowrap;flex-shrink:0;min-height:36px;transition:background .12s,color .12s}
  .zcond-del:hover{background:#FCEBEB;color:#A32D2D;border-color:#A32D2D}
  .zcond-cur{font-size:11px;color:var(--secondary-text-color);padding:4px 8px;background:var(--card-background-color);border-radius:4px;border:1px solid var(--divider-color)}
  .zcond-bottom{display:grid;grid-template-columns:auto minmax(44px,60px) 1fr auto;gap:6px;align-items:center}
  @media (max-width:360px){.zcond-bottom{grid-template-columns:auto 1fr;row-gap:4px}.zcond-op{grid-column:1}.zcond-val{grid-column:2}.zcond-unit{grid-column:1 / -1}.zcond-cur{grid-column:1 / -1}}
  .zcond-label{font-size:11px;color:var(--secondary-text-color);white-space:nowrap}
  .zcond-op{padding:7px 6px;border-radius:6px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);font-size:13px;min-height:44px}
  .zcond-val{padding:7px 8px;border-radius:6px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);font-size:13px;box-sizing:border-box;width:100%;min-height:44px}
  .zcond-unit{font-size:11px;color:var(--secondary-text-color);white-space:nowrap}
  .zadd-cond{margin-top:6px;padding:10px;border-radius:6px;border:1px dashed var(--primary-color);background:none;color:var(--primary-color);cursor:pointer;font-size:12px;width:100%;min-height:44px}
`;

const CARD_STYLES = BASE_STYLES + `
  .zc{padding:16px}
  .zh{display:flex;align-items:center;gap:10px;margin-bottom:6px;flex-wrap:nowrap;min-width:0}
  .zh-quick{display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-bottom:10px;justify-content:flex-end}
  .zt{font-size:15px;font-weight:500;color:var(--primary-text-color)}
  .ze{font-size:11px;color:var(--secondary-text-color);margin-top:1px}
  .zlist{display:flex;flex-direction:column}
  ha-card{border-left:none !important;overflow:hidden;container-type:inline-size}

  /* Zeile — responsive ab 400px zweizeilig */
  .zrow{display:flex;align-items:flex-start;gap:10px;padding:10px 14px;min-height:44px;border-bottom:1px solid var(--divider-color);transition:background .1s;flex-wrap:nowrap}
  .zrow:last-child{border-bottom:none}
  .zrow:hover{background:var(--secondary-background-color)}
  .zrow.disabled{opacity:.4}
  .zinfo{flex:1;min-width:0}
  .zname{font-size:13px;font-weight:500;color:var(--primary-text-color);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .zsub{font-size:11px;color:var(--secondary-text-color);margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .zlast{font-size:10px;color:var(--disabled-text-color);margin-top:2px;word-break:break-word;line-height:1.4}
  .zrow-right{display:flex;flex-direction:column;align-items:flex-end;gap:2px;flex-shrink:0}
  .zrow-right-top{display:flex;align-items:center;gap:2px}
  .zrow-right-btns{display:flex;align-items:center;gap:0}

  /* Unter 420px: right-Panel unter info */
  @container (max-width:420px){
    .zrow{flex-wrap:wrap}
    .zrow-right{flex-direction:row;align-items:center;width:100%;justify-content:flex-end;gap:4px;flex-wrap:wrap}
    .zrow-right-top{order:1}
    .zrow-right-btns{order:2}
    .ztime{width:72px;min-width:72px}
  }

  .zfooter{display:flex;flex-direction:column;gap:6px;margin-top:12px}
  .zfooter-row{display:flex;gap:8px}
  .zadd-btn{flex:1;display:flex;align-items:center;justify-content:center;gap:6px;padding:9px;background:none;border:1px dashed var(--primary-color);border-radius:8px;cursor:pointer;color:var(--primary-color);font-size:13px;min-height:44px;transition:background .15s}
  .zadd-btn:hover{background:var(--primary-color);color:#fff}
  .zcopy-btn{flex:1;display:flex;align-items:center;justify-content:center;gap:6px;padding:9px;background:none;border:1px dashed var(--secondary-text-color);border-radius:8px;cursor:pointer;color:var(--secondary-text-color);font-size:13px;min-height:44px;transition:background .15s}
  .zcopy-btn:hover{background:var(--secondary-text-color);color:#fff}
  .zdel-all-btn{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;padding:9px;background:none;border:1px dashed var(--error-color,#e53935);border-radius:8px;cursor:pointer;color:var(--error-color,#e53935);font-size:13px;min-height:44px;transition:background .15s}
  .zdel-all-btn:hover{background:var(--error-color,#e53935);color:#fff}
  .zempty{text-align:center;padding:20px;color:var(--disabled-text-color);font-size:13px}
`;

const OV_STYLES = BASE_STYLES + `
  .zov{padding:16px}
  .zov-hdr{display:flex;align-items:center;gap:8px;margin-bottom:12px;flex-wrap:wrap}
  .zov-title{font-size:15px;font-weight:500;color:var(--primary-text-color)}
  .zov-sub{font-size:11px;color:var(--secondary-text-color);margin-top:1px}
  .zov-refresh{background:none;border:none;cursor:pointer;color:var(--secondary-text-color);border-radius:6px;padding:5px;display:flex;align-items:center;min-width:44px;min-height:44px;justify-content:center;transition:background .12s,color .12s,transform .3s}
  .zov-refresh:hover{background:var(--secondary-background-color);color:var(--primary-text-color)}
  .zov-expbtn{background:none;border:1px solid var(--divider-color);cursor:pointer;color:var(--secondary-text-color);border-radius:6px;padding:6px 10px;font-size:11px;white-space:nowrap;min-height:36px;transition:background .12s,color .12s}
  .zov-expbtn:hover{background:var(--secondary-background-color);color:var(--primary-text-color)}
  .zov-refresh.spinning{animation:spin .6s linear}
  @keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
  .zov-list{display:flex;flex-direction:column}
  .zov-group{border-bottom:1px solid var(--divider-color)}
  .zov-group:last-child{border-bottom:none}
  ha-card{border-left:none !important;overflow:hidden}
  .zov{overflow:hidden;border-radius:var(--ha-card-border-radius,12px)}
  .zov-grp-hdr{display:flex;align-items:center;gap:8px;padding:10px 14px;min-height:44px;cursor:pointer;transition:background .1s;overflow:hidden}
  .zov-grp-hdr:hover{background:var(--secondary-background-color)}
  .zov-grp-name{font-size:13px;font-weight:500;color:var(--primary-text-color);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0}
  .zov-grp-eid{font-size:11px;color:var(--secondary-text-color);margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .zov-grp-meta{font-size:11px;color:var(--secondary-text-color);margin-left:auto;margin-right:4px;white-space:nowrap;flex-shrink:0}
  .zov-grp-del{background:none;border:none;cursor:pointer;color:var(--secondary-text-color);border-radius:6px;padding:4px 5px;display:flex;align-items:center;min-width:36px;min-height:36px;justify-content:center;transition:background .12s,color .12s}
  .zov-grp-del:hover{background:#FCEBEB;color:#A32D2D}
  .zov-row{display:flex;align-items:flex-start;gap:10px;padding:8px 14px 8px 56px;min-height:44px;border-top:1px solid var(--divider-color);transition:background .1s}
  .zov-row:hover{background:var(--secondary-background-color)}
  .zov-row.disabled{opacity:.4}
  .zov-info{flex:1;min-width:0}
  .zov-name{font-size:13px;font-weight:500;color:var(--primary-text-color);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .zov-sub{font-size:11px;color:var(--secondary-text-color);margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  @container (max-width:380px){.zov-row{padding-left:14px}}
  .zflat-row{display:flex;align-items:flex-start;gap:10px;padding:9px 14px;border-bottom:1px solid var(--divider-color);transition:background .1s}
  .zflat-row:last-child{border-bottom:none}
  .zflat-row:hover{background:var(--secondary-background-color)}
  .zflat-row.disabled{opacity:.4}
  .zflat-info{flex:1;min-width:0}
  .zflat-name{font-size:13px;font-weight:500;color:var(--primary-text-color);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .zflat-ent{font-size:11px;color:var(--secondary-text-color);margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .zflat-sub{font-size:11px;color:var(--secondary-text-color);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .zempty{text-align:center;padding:20px;color:var(--disabled-text-color);font-size:13px}
`;

// ─── Haupt-Card ──────────────────────────────────
class KairosCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({mode:"open"});
    this._schedules = [];
    this._hass = null;
    this._config = null;
    this._unsub = null;
    this._initialized = false;
    this._collapsed = true;
  }

  set hass(hass) {
    const prevConn = this._hass?.connection;
    this._hass = hass;
    if (!this._initialized) {
      this._initialized = true;
      this._setup();
      this._load();
      this._subscribe();
    } else {
      // WS-Reconnect: neue Connection → neu subscriben
      if (hass.connection !== prevConn) {
        if (this._unsub) { this._unsub(); this._unsub = null; }
        this._subscribe();
        this._load();
      } else {
        this._updateLive();
      }
    }
  }

  setConfig(config) { this._config = config; }
  disconnectedCallback() { if (this._unsub) { this._unsub(); this._unsub = null; } }

  _setup() {
    const style = document.createElement("style");
    style.textContent = CARD_STYLES;
    this.shadowRoot.appendChild(style);
    this._card = document.createElement("ha-card");
    this.shadowRoot.appendChild(this._card);
  }

  _subscribe() {
    const reload = () => setTimeout(() => this._load(), 500);
    const unsubs = [];
    [`${DOMAIN}_schedule_changed`, `${DOMAIN}_skipped`, `${DOMAIN}_triggered`, `${DOMAIN}_scheduled`].forEach(evt => {
      this._hass?.connection?.subscribeEvents(reload, evt)
        .then(u => unsubs.push(u));
    });
    this._unsub = () => unsubs.forEach(u => u?.());
  }

  async _load() {
    try {
      if (!this._versionChecked) {
        this._versionChecked = true;
        try {
          const info = await this._hass.callWS({type:"manifest/get", integration:DOMAIN});
          const bv = info?.version||"0.0.0";
          const _cmp = (a,b) => a.split(".").map(Number).reduce((r,v,i)=>r||v-(b.split(".").map(Number)[i]||0),0);
          this._versionWarning = _cmp(bv, MIN_BACKEND_VERSION) < 0
            ? `⚠️ Backend v${bv} zu alt – bitte auf v${MIN_BACKEND_VERSION}+ aktualisieren`
            : null;
        } catch(e) { this._versionWarning = null; }
      }
      const r = await this._hass.callWS({type:WS.GET_SCHEDULES});
      let s = r.schedules || [];
      if (this._config?.entity_id)
        s = s.filter(x => x.entity_id === this._config.entity_id);
      this._schedules = s;
      this._render();
    } catch(e) { console.error("[Kairos]", e); }
  }

  _updateLive() {
    if (!this._card) return;
    const eid  = this._config?.entity_id;
    const etyp = eid?.split(".")[0];
    const st   = eid ? this._hass.states[eid] : null;
    if (etyp === "cover" && st) {
      const pos = st.attributes?.current_position;
      const el  = this._card.querySelector(".zcov-pos");
      if (el && pos != null) el.textContent = `${pos}%`;
    }
    if ((etyp === "light" || etyp === "switch") && st) {
      const cb = this._card.querySelector(".zq-toggle input");
      if (cb) cb.checked = st.state === "on";
    }
    // Condition-Badges live aktualisieren
    this._card.querySelectorAll(".zcond-badge[data-cond]").forEach(badge => {
      try {
        const cond = JSON.parse(decodeURIComponent(badge.dataset.cond));
        const met = this._evalCondLive(cond);
        if (met === true)  { badge.style.borderColor="#27ae60"; badge.style.color="#27ae60"; badge.style.background="rgba(39,174,96,.1)"; }
        if (met === false) { badge.style.borderColor="#e53935"; badge.style.color="#e53935"; badge.style.background="rgba(229,57,53,.1)"; }
      } catch(e) {}
    });
  }

  _evalCondLive(c) {
    if (!this._hass) return null;
    if (c.cond_type === "state") {
      const st = this._hass.states[c.sensor_id];
      if (!st) return null;
      return st.state === (c.state_val || "on");
    }
    if (c.cond_type === "sensor") {
      const st = this._hass.states[c.sensor_id];
      if (!st) return null;
      try {
        const cur = c.sensor_id?.startsWith("cover.") ? parseFloat(st.attributes?.current_position) : parseFloat(st.state);
        const cmp = c.compare_entity ? parseFloat(this._hass.states[c.compare_entity]?.state) : c.value;
        if (isNaN(cur) || isNaN(cmp)) return null;
        const op = c.operator || ">";
        return op===">"?cur>cmp:op==="<"?cur<cmp:op===">="?cur>=cmp:op==="<="?cur<=cmp:cur===cmp;
      } catch(e) { return null; }
    }
    if (c.cond_type === "sun") {
      const st = this._hass.states["sun.sun"];
      if (!st) return null;
      try {
        const attr = c.sun_attr || "above_horizon";
        const val = attr==="above_horizon"?st.state==="above_horizon":attr==="rising"?st.attributes?.rising:parseFloat(st.attributes?.[attr]);
        const cmp = c.value ?? 1;
        if (attr==="above_horizon"||attr==="rising") return !!val === (cmp===1);
        const op = c.operator || ">";
        return op===">"?val>cmp:op==="<"?val<cmp:op===">="?val>=cmp:op==="<="?val<=cmp:val===cmp;
      } catch(e) { return null; }
    }
    return null; // astro: zu komplex für Live-Check
  }

  _isCoverBlocked() {
    const s = this._config?.block_sensor;
    if (!s) return false;
    return this._hass.states[s]?.state === (this._config?.block_state || "on");
  }

  _render() {
    if (!this._card) return;
    // Custom Toggle-Farben aus Config
    if (this._config?.toggle_color_on)
      this._card.style.setProperty("--zt-toggle-on",  this._config.toggle_color_on);
    if (this._config?.toggle_color_off)
      this._card.style.setProperty("--zt-toggle-off", this._config.toggle_color_off);
    const eid    = this._config?.entity_id;
    const est    = eid ? this._hass.states[eid] : null;
    const title  = this._config?.title || est?.attributes?.friendly_name || eid || "Kairos";
    const etyp   = eid?.split(".")[0];
    const col    = ICON_COLORS[etyp] || "var(--secondary-text-color)";
    const icon   = this._config?.icon || ENTITY_TYPE_ICONS[etyp] || "mdi:clock-outline";
    const blocked = etyp === "cover" && this._isCoverBlocked();
    const showEnt = this._config?.show_entity_name === true;
    const n = this._schedules.length;
    const nOn = this._schedules.filter(s=>s.enabled).length;

    // Nach Uhrzeit sortieren (vor bodyHTML berechnen)
    const _sun = this._hass?.states?.["sun.sun"];
    const _evMap2 = {sunrise:"next_rising",sunset:"next_setting",dawn:"next_dawn",dusk:"next_dusk",noon:"next_noon",midnight:"next_midnight"};
    const _getMin = s => {
      if (s.schedule_time?.time_type === "fixed") {
        const [h,m] = (s.schedule_time.time||"00:00").split(":").map(Number);
        return h*60+m;
      }
      const raw = _sun?.attributes?.[_evMap2[s.schedule_time?.astro_event]||"next_rising"];
      if (!raw) return 9999;
      const dt = new Date(raw);
      dt.setMinutes(dt.getMinutes()+(s.schedule_time?.astro_offset||0));
      return dt.getHours()*60+dt.getMinutes();
    };
    const sortedSchedules = [...this._schedules].sort((a,b)=>_getMin(a)-_getMin(b));

    // Body HTML (Zeitprogramme + Footer) – nur wenn nicht eingeklappt
    const bodyHTML = this._collapsed ? "" : `
      ${this._versionWarning ? `
      <div style="padding:6px 14px;background:color-mix(in srgb,#f59e0b 20%,var(--card-background-color));border-left:3px solid #f59e0b;font-size:11px;color:#f59e0b">
        ${this._versionWarning}
      </div>` : ""}
      <div class="zlist">

        ${n ? sortedSchedules.map(s => this._renderRow(s, etyp, blocked)).join("") : '<div class="zempty">Keine Zeitprogramme vorhanden</div>'}
      </div>
      <div class="zfooter">
        <div class="zfooter-row">
          <button class="zadd-btn" data-action="add">
            <ha-icon icon="mdi:plus"></ha-icon> Hinzufügen
          </button>
          <button class="zcopy-btn" data-action="copy-card">
            <ha-icon icon="mdi:content-copy"></ha-icon> Karte kopieren
          </button>
        </div>
        ${n > 0 ? `
        <button class="zdel-all-btn" data-action="delete-all">
          <ha-icon icon="mdi:trash-can-outline"></ha-icon> Alle Zeitprogramme löschen
        </button>` : ""}
      </div>`;

    this._card.innerHTML = `
      <div class="zc">
        <div class="zh">
          <div class="zdev-icon ${etyp||"default"}" style="width:36px;height:36px;color:${col};cursor:${eid?"pointer":"default"}" data-action="more-info" title="${eid?"Entität anzeigen":""}">
            <ha-icon icon="${icon}" style="--mdc-icon-size:20px"></ha-icon>
          </div>
          <div style="flex:1;min-width:0;cursor:pointer" data-action="toggle-collapse">
            <div style="display:flex;align-items:center;gap:8px;min-width:0">
              <div class="zt" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:40px">${title}</div>
              <div class="ze" style="white-space:nowrap;flex-shrink:0">${n > 0 ? `${nOn}/${n} aktiv` : "Keine Programme"}</div>
            </div>
            ${showEnt && eid ? `<div class="ze">${eid}</div>` : ""}
          </div>
        </div>
        <div class="zh-quick">
          ${n > 0 ? `
            <button class="zbtn" data-action="master-on"  title="Alle aktivieren"   style="padding:3px 8px;font-size:11px;border:1px solid var(--divider-color);border-radius:5px">Ein</button>
            <button class="zbtn" data-action="master-off" title="Alle deaktivieren" style="padding:3px 8px;font-size:11px;border:1px solid var(--divider-color);border-radius:5px">Aus</button>
            <span style="width:1px;height:18px;background:var(--divider-color);display:inline-block;margin:0 4px"></span>` : ""}
          ${this._renderQuick(eid, etyp, est)}
          <button class="zbtn" data-action="toggle-collapse" title="${this._collapsed?"Aufklappen":"Einklappen"}" style="margin-left:4px">
            <ha-icon icon="${this._collapsed?"mdi:chevron-down":"mdi:chevron-up"}" style="--mdc-icon-size:18px"></ha-icon>
          </button>
        </div>
        ${bodyHTML}
      </div>`;

    this._card.querySelectorAll("[data-action]").forEach(el => {
      el.addEventListener(el.tagName==="INPUT"?"change":"click", e => this._onAction(e));
    });


  }

  _renderQuick(eid, etyp, st) {
    if (!eid || !st) return "";
    const attr = st.attributes;
    if (etyp === "light" || etyp === "switch" || etyp === "input_boolean") {
      const on = st.state === "on";
      return `<label class="ztgl lg zq-toggle" title="${on?"Ausschalten":"Einschalten"}">
        <input type="checkbox" ${on?"checked":""} data-action="quick-toggle">
        <span class="ztgl-s"></span>
      </label>`;
    }
    if (etyp === "cover") {
      const pos     = attr.current_position != null ? `${attr.current_position}%` : "";
      const blocked = this._isCoverBlocked();
      const bName   = this._config?.block_sensor
        ? (this._hass.states[this._config.block_sensor]?.attributes?.friendly_name || this._config.block_sensor)
        : "";
      return `<div class="zcov">
        ${pos ? `<span class="zcov-pos">${pos}</span>` : ""}
        ${blocked ? `<span class="zblock-badge" title="${bName} aktiv">🔒</span>` : ""}
        <button class="zcbtn" data-action="cover-open" title="Öffnen">
          <ha-icon icon="mdi:arrow-up-bold" style="--mdc-icon-size:18px"></ha-icon>
        </button>
        <button class="zcbtn" data-action="cover-stop" title="Stop">
          <ha-icon icon="mdi:stop" style="--mdc-icon-size:18px"></ha-icon>
        </button>
        <button class="zcbtn ${blocked?"blocked":""}" data-action="cover-close"
          title="${blocked?"Gesperrt: "+bName:"Schließen"}">
          <ha-icon icon="mdi:arrow-down-bold" style="--mdc-icon-size:18px"></ha-icon>
        </button>
      </div>`;
    }
    if (etyp === "climate") {
      const cur = attr.current_temperature != null ? `${attr.current_temperature}°` : "";
      const tgt = attr.temperature != null ? `${attr.temperature}°` : "";
      return `<div class="zclim">
        ${cur?`<span class="zclim-cur">${cur}</span>`:""}
        ${tgt?`<span class="zclim-tgt">${tgt}</span>`:""}
      </div>`;
    }
    if (etyp === "scene") {
      return `<button class="zcbtn" data-action="scene-activate" title="Szene aktivieren">
        <ha-icon icon="mdi:play" style="--mdc-icon-size:18px"></ha-icon>
      </button>`;
    }
    return "";
  }

  _renderRow(s, etyp, blocked) {
    // Cover-Sperre: Abwärts-Programme rot markieren
    const isBlocked = blocked && etyp === "cover" && isCoverDown(s.action?.service);
    const pills = WEEKDAYS.map((k,i) =>
      `<span class="zpill ${s.weekdays?.includes(k)?"on":""}">${WD_LABELS[i]}</span>`
    ).join("");
    const last = s.last_triggered
      ? `⏱ Zuletzt: ${new Date(s.last_triggered).toLocaleString((this._hass?.language||"de-DE"),{dateStyle:"short",timeStyle:"short"})}`
      : "";
    const skipped = s.last_skipped
      ? `⊘ Übersprungen: ${new Date(s.last_skipped).toLocaleString((this._hass?.language||"de-DE"),{dateStyle:"short",timeStyle:"short"})}${s.last_skipped_reason?" – "+s.last_skipped_reason:""}`
      : "";
    const nextTrig = s.next_trigger
      ? `→ Nächstes Mal: ${new Date(s.next_trigger).toLocaleString((this._hass?.language||"de-DE"),{weekday:"short",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}`
      : "";
    const disabledUntil = s.disabled_until
      ? `⏸ Deaktiviert bis einschließlich ${new Date(s.disabled_until+"T00:00:00").toLocaleDateString((this._hass?.language||"de-DE"),{day:"2-digit",month:"2-digit",year:"numeric"})}`
      : "";
    const condBadges = condBadgesHTML(s.conditions, this._hass, this._kairos_events);

    return `<div class="zrow ${s.enabled?"":"disabled"}">
      ${timeHTML(s, this._hass).replace('<div class="ztime"', `<div class="ztime${isBlocked?" blocked":""}"`) }
      <div class="zinfo">
        <div class="zname" ${isBlocked?`style="color:var(--error-color,#e53935)"`:""}>${s.name}</div>
        <div class="zsub">${fmtActionLabel(s.action?.service, s.action?.service_data)}</div>
        <div class="zpills">${pills}</div>
        ${condBadges}
        ${s.comment?`<div class="zlast" style="color:var(--secondary-text-color);font-style:italic">💬 ${s.comment}</div>`:""}
        ${disabledUntil?`<div class="zlast" style="color:var(--warning-color,#f59e0b)">${disabledUntil}</div>`:""}
        ${nextTrig?`<div class="zlast" style="color:var(--primary-color)">${nextTrig}</div>`:""}
        ${last && this._config?.show_last_triggered!==false?`<div class="zlast">${last}</div>`:""}
        ${skipped?`<div class="zlast" style="color:var(--error-color,#e53935)">${skipped}</div>`:""}
      </div>
      <div class="zrow-right">
        <div class="zrow-right-top" style="display:flex;align-items:center;gap:3px">
          <span style="font-size:10px;color:var(--secondary-text-color);white-space:nowrap">Zeitpunkt:</span>
          <label class="ztgl lg row" title="${s.enabled?"Deaktivieren":"Aktivieren"}">
            <input type="checkbox" ${s.enabled?"checked":""} data-action="toggle" data-id="${s.id}">
            <span class="ztgl-s"></span>
          </label>
        </div>
        <div class="zrow-right-btns">
          <button class="zbtn trigger" data-action="trigger" data-id="${s.id}" title="Jetzt ausführen (Test)">
            <ha-icon icon="mdi:play-circle-outline"></ha-icon>
          </button>
          <button class="zbtn" data-action="edit" data-id="${s.id}" title="Bearbeiten">
            <ha-icon icon="mdi:pencil-outline"></ha-icon>
          </button>
          <button class="zbtn danger" data-action="delete" data-id="${s.id}" title="Löschen">
            <ha-icon icon="mdi:trash-can-outline"></ha-icon>
          </button>
        </div>
      </div>
    </div>`;
  }

  _onAction(e) {
    const act = e.currentTarget.dataset.action;
    const id  = e.currentTarget.dataset.id;
    const eid = this._config?.entity_id;
    const etp = eid?.split(".")[0];
    if (act==="toggle-collapse") { this._collapsed=!this._collapsed; this._render(); return; }
    if (act==="more-info") {
      const eid = this._config?.entity_id;
      if (eid) this.dispatchEvent(new CustomEvent("hass-more-info",
        {detail:{entityId:eid}, bubbles:true, composed:true}));
      return;
    }
    if (act==="master-on"||act==="master-off") {
      const en=act==="master-on";
      Promise.all(this._schedules.map(s=>
        this._hass.callWS({type:en?WS.ENABLE_SCHEDULE:WS.DISABLE_SCHEDULE,schedule_id:s.id})
      )).then(()=>this._load()); return;
    }
    if (act==="add")          return this._openDialog(null);
    if (act==="edit")         return this._openDialog(this._schedules.find(x=>x.id===id));
    if (act==="copy")         return this._copyRow(id);
    if (act==="copy-card")    return this._copyCardDialog();
    if (act==="delete")       return this._deleteOne(id);
    if (act==="delete-all")   return this._deleteAll();
    if (act==="trigger")      { this._hass.callWS({type:WS.TRIGGER_SCHEDULE,schedule_id:id}); return; }
    if (act==="toggle") {
      const en = e.currentTarget.checked;
      // Optimistisch lokal updaten → kein Flackern
      const s = this._schedules.find(x=>x.id===id);
      if (s) s.enabled = en;
      this._render();
      this._hass.callWS({type:en?WS.ENABLE_SCHEDULE:WS.DISABLE_SCHEDULE,schedule_id:id})
        .then(()=>this._load()); return;
    }

    if (act==="quick-toggle") {
      const on = this._hass.states[eid]?.state==="on";
      this._hass.callService(etp, on?"turn_off":"turn_on",{entity_id:eid}); return;
    }
    if (act==="cover-open")  { this._hass.callService("cover","open_cover",{entity_id:eid}); return; }
    if (act==="cover-stop")  { this._hass.callService("cover","stop_cover",{entity_id:eid}); return; }
    if (act==="cover-close") {
      if (this._isCoverBlocked()) { alert("Cover gesperrt: Sicherheitskontakt aktiv."); return; }
      this._hass.callService("cover","close_cover",{entity_id:eid}); return;
    }
    if (act==="scene-activate") { this._hass.callService("scene","turn_on",{entity_id:eid}); return; }
  }

  async _deleteOne(id) {
    const s = this._schedules.find(x=>x.id===id);
    if (!confirm(`Zeitprogramm "${s?.name||id}" wirklich löschen?`)) return;
    await this._hass.callWS({type:WS.DELETE_SCHEDULE,schedule_id:id});
    await this._load();
  }

  async _deleteAll() {
    if (!confirm(`Alle ${this._schedules.length} Zeitprogramme dieser Karte wirklich löschen?`)) return;
    await Promise.all(this._schedules.map(s =>
      this._hass.callWS({type:WS.DELETE_SCHEDULE, schedule_id:s.id})
    ));
    await this._load();
  }

  _copyRow(id) {
    const s = this._schedules.find(x=>x.id===id);
    if (!s) return;
    const c = JSON.parse(JSON.stringify(s));
    c.id = null; c.name = s.name+" (Kopie)";
    c.last_triggered = null; c.last_skipped = null; c.last_skipped_reason = null; c.next_trigger = null;
    this._openDialog(c);
  }

  _copyCardDialog() {
    const cur = this._config?.entity_id || "";
    const wrap = document.createElement("div");
    wrap.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:9999;display:flex;align-items:center;justify-content:center";
    wrap.innerHTML = `
      <div style="background:var(--card-background-color);border-radius:12px;padding:24px;width:min(420px,90vw)">
        <div style="font-size:17px;font-weight:500;color:var(--primary-text-color);margin-bottom:6px">Karte kopieren</div>
        <div style="font-size:13px;color:var(--secondary-text-color);margin-bottom:18px">
          ${this._schedules.length} Zeitprogramme werden für die neue Entität dupliziert.
        </div>
        <div style="margin-bottom:5px;font-size:11px;font-weight:500;color:var(--secondary-text-color);text-transform:uppercase;letter-spacing:.5px">Aktuelle Entität</div>
        <div style="padding:8px 10px;border-radius:6px;background:var(--secondary-background-color);font-size:13px;color:var(--secondary-text-color);margin-bottom:14px">${cur||"–"}</div>
        <div style="margin-bottom:5px;font-size:11px;font-weight:500;color:var(--secondary-text-color);text-transform:uppercase;letter-spacing:.5px">Neue Entität</div>
        <ha-entity-picker id="cp-picker" allow-custom-entity style="display:block;margin-bottom:20px"></ha-entity-picker>
        <div style="display:flex;justify-content:flex-end;gap:10px;border-top:1px solid var(--divider-color);padding-top:16px">
          <button id="cp-cancel" style="padding:8px 18px;border-radius:6px;border:1px solid var(--divider-color);background:none;color:var(--secondary-text-color);font-size:14px;cursor:pointer">Abbrechen</button>
          <button id="cp-ok" style="padding:8px 20px;border-radius:6px;border:none;background:var(--primary-color);color:#fff;font-size:14px;font-weight:500;cursor:pointer">Kopieren</button>
        </div>
      </div>`;
    this.shadowRoot.appendChild(wrap);
    const picker = wrap.querySelector("#cp-picker");
    if (picker) picker.hass = this._hass;
    wrap.querySelector("#cp-cancel").onclick = () => wrap.remove();
    let _mdOnWrap = false;
    wrap.addEventListener("mousedown", e=>{ _mdOnWrap = e.target===wrap; });
    wrap.addEventListener("click", e=>{ if(e.target===wrap && _mdOnWrap) wrap.remove(); });
    wrap.querySelector("#cp-ok").onclick = async () => {
      const newEnt = picker?.value?.trim();
      if (!newEnt) { alert("Bitte Entität wählen."); return; }
      if (newEnt===cur) { alert("Muss sich von aktueller Entität unterscheiden."); return; }
      if (!confirm(`${this._schedules.length} Zeitprogramme für "${newEnt}" erstellen?\n\nDanach eine neue Karte mit entity_id: ${newEnt} hinzufügen.`)) return;
      const newType = newEnt.split(".")[0];
      let created = 0;
      for (const s of this._schedules) {
        try {
          const st = s.schedule_time||{}, act = s.action||{};
          const tp = (p) => p ? {time_type:p.time_type||"fixed", time:p.time??null, astro_event:p.astro_event??null, astro_offset:p.astro_offset??0} : null;
          const schedTime = {time_type:st.time_type||"fixed",time:st.time||"08:00",astro_event:st.astro_event||"sunrise",astro_offset:st.astro_offset??0};
          if (st.time_type === "window") {
            schedTime.window_start = tp(st.window_start);
            schedTime.window_end   = tp(st.window_end);
          }
          await this._hass.callWS({
            type:WS.CREATE_SCHEDULE, name:s.name,
            entity_id:newEnt, entity_type:newType,
            enabled:s.enabled, weekdays:s.weekdays||[],
            comment:s.comment||"",
            disabled_until:s.disabled_until??null,
            block_sensor:s.block_sensor??null,
            block_state:s.block_state||"on",
            schedule_time:schedTime,
            action:{service:act.service?act.service.replace(/^[^.]+/,newType):`${newType}.turn_on`,entity_id:newEnt,service_data:act.service_data||{}},
            conditions:(s.conditions||[]).map(c=>({
              cond_type: c.cond_type||"sensor",
              logic_op:  c.logic_op||"and",
              sensor_id: c.sensor_id||"",
              operator:  c.operator||">",
              value:     c.value??0,
              compare_entity: c.compare_entity??null,
              date_from: c.date_from||"",
              date_to:   c.date_to||"",
              state_val: c.state_val||"on",
              astro_event:  c.astro_event||"sunrise",
              astro_rel:    c.astro_rel||"before",
              astro_offset: c.astro_offset??0,
              sun_attr:  c.sun_attr||"above_horizon",
            })),
          });
          created++;
        } catch(e) { console.error("[Kairos] Kopieren:", s.name, e); }
      }
      wrap.remove();
      alert(`${created} Zeitprogramme erstellt.\n\nFüge jetzt eine neue Karte mit\nentity_id: ${newEnt}\nzum Dashboard hinzu.`);
    };
  }

  // ─── Dialog ───────────────────────────────────
  async _loadFavorites(ov) {
    const eid = this._config?.entity_id;
    if (!eid) return;
    const nameIn  = ov.querySelector("#d-favname");
    const idIn    = ov.querySelector("#d-favid");
    const hint    = ov.querySelector("#d-fav-hint");
    const label   = ov.querySelector("#d-fav-label");
    const thumb   = ov.querySelector("#d-fav-thumb");
    const list    = ov.querySelector("#d-fav-list");
    const panel   = ov.querySelector("#d-fav-panel");
    const trigger = ov.querySelector("#d-fav-trigger");
    const search  = ov.querySelector("#d-fav-search");
    if (!list) return;

    if (label) { label.textContent = "Lade…"; label.style.color = "var(--secondary-text-color)"; }

    const state = this._hass.states[eid];
    const isMA  = state?.attributes?.app_id === "music_assistant"
               || state?.attributes?.mass_player_type != null;

    if (!isMA) {
      if (label) label.textContent = "⚠️ Kein Music Assistant Player";
      if (hint)  hint.innerHTML = "⚠️ Diese Funktion erfordert einen <b>Music Assistant</b> Player.";
      return;
    }

    try {
      const reg = await this._hass.callWS({ type: "config/entity_registry/get", entity_id: eid });
      const entryId = reg?.config_entry_id;
      if (!entryId) {
        if (label) label.textContent = "⚠️ config_entry_id nicht gefunden";
        return;
      }

      const getLib = async (mediaType) => {
        try {
          const r = await this._hass.connection.sendMessagePromise({
            type: "call_service",
            domain: "music_assistant",
            service: "get_library",
            service_data: { config_entry_id: entryId, media_type: mediaType, favorite: true, limit: 100 },
            return_response: true,
          });
          return r?.response?.items || [];
        } catch(e) {
          console.warn("[Kairos] get_library fehlgeschlagen f\xfcr", mediaType, e);
          return [];
        }
      };

      const [playlists, radios] = await Promise.all([getLib("playlist"), getLib("radio")]);

      if (!playlists.length && !radios.length) {
        if (label) label.textContent = "Keine Favoriten in Music Assistant";
        if (hint)  hint.innerHTML = "💡 Markiere Playlists oder Radiosender in Music Assistant mit ❤️";
        return;
      }

      const allItems = [
        ...playlists.map(i => ({...i, _group: "Playlists ⭐"})),
        ...radios.map(i => ({...i, _group: "Radio ⭐"})),
      ];

      const buildRows = (items) => {
        const groups = {};
        for (const i of items) {
          if (!groups[i._group]) groups[i._group] = [];
          groups[i._group].push(i);
        }
        let html = "";
        for (const [grp, grpItems] of Object.entries(groups)) {
          html += `<div style="padding:6px 10px 2px;font-size:10px;font-weight:600;color:var(--secondary-text-color);text-transform:uppercase;letter-spacing:.05em">${grp}</div>`;
          for (const i of grpItems) {
            const selected = idIn?.value === i.uri;
            html += `<div class="zfav-row" data-uri="${i.uri}" data-name="${(i.name||"").replace(/"/g,"&quot;")}" data-img="${i.image||""}"
              style="display:flex;align-items:center;gap:10px;padding:6px 10px;cursor:pointer;border-radius:4px;margin:0 4px;${selected?"background:color-mix(in srgb,var(--primary-color) 15%,transparent)":""}">
              ${i.image
                ? `<img src="${i.image}" style="width:36px;height:36px;border-radius:4px;object-fit:cover;flex-shrink:0">`
                : `<div style="width:36px;height:36px;border-radius:4px;background:var(--secondary-background-color);flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:18px">${i._group.includes("Radio")?"📻":"🎵"}</div>`
              }
              <span style="font-size:13px;color:var(--primary-text-color);flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${i.name}</span>
            </div>`;
          }
        }
        return html;
      };

      if (list) list.innerHTML = buildRows(allItems);

      const savedId = idIn?.value;
      if (savedId) {
        const saved = allItems.find(i => i.uri === savedId);
        if (saved) {
          if (label) { label.textContent = saved.name; label.style.color = "var(--primary-text-color)"; }
          if (thumb && saved.image) { thumb.src = saved.image; thumb.style.display = "block"; }
        }
      } else {
        if (label) { label.textContent = "– Auswahl –"; label.style.color = "var(--secondary-text-color)"; }
      }

      if (trigger) {
        trigger.onclick = (e) => {
          e.stopPropagation();
          const open = panel.style.display !== "none";
          panel.style.display = open ? "none" : "flex";
          panel.style.flexDirection = "column";
          if (!open && search) { search.value = ""; list.innerHTML = buildRows(allItems); bindRowClicks(); search.focus(); }
        };
      }

      if (search) {
        search.addEventListener("input", () => {
          const q = search.value.toLowerCase();
          const filtered = q ? allItems.filter(i => i.name.toLowerCase().includes(q)) : allItems;
          list.innerHTML = buildRows(filtered);
          bindRowClicks();
        });
      }

      const bindRowClicks = () => {
        list.querySelectorAll(".zfav-row").forEach(row => {
          row.addEventListener("click", () => {
            const uri  = row.dataset.uri;
            const name = row.dataset.name;
            const img  = row.dataset.img;
            if (nameIn)  nameIn.value  = name;
            if (idIn)    idIn.value    = uri;
            const typeEl = ov.querySelector("#d-favtype");
            if (typeEl)  typeEl.value  = "music";
            if (label) { label.textContent = name; label.style.color = "var(--primary-text-color)"; }
            if (thumb) { thumb.src = img || ""; thumb.style.display = img ? "block" : "none"; }
            if (hint)    hint.innerHTML = "";
            panel.style.display = "none";
          });
        });
      };
      bindRowClicks();

      const closePanel = (e) => {
        if (!ov.querySelector("#d-fav-picker")?.contains(e.target)) {
          if (panel) panel.style.display = "none";
        }
      };
      document.addEventListener("click", closePanel);
      ov.addEventListener("remove", () => document.removeEventListener("click", closePanel));

      if (hint && !savedId) hint.innerHTML = "💡 Aus Liste w\xe4hlen oder aktuell Spielendes per ↺ Sync \xfcbernehmen";

    } catch(e) {
      console.warn("[Kairos] Favoriten laden fehlgeschlagen:", e);
      if (label) label.textContent = "⚠️ Fehler beim Laden";
      if (hint)  hint.innerHTML = "⚠️ " + (e.message || JSON.stringify(e));
    }
  }



  async _openDialog(s) {
    const eid = this._config?.entity_id || "";
    // Plattform + Device-ID laden
    let platform = "";
    this._twinklySelectEntity = null;
    try {
      const reg = await this._hass.callWS({ type: "config/entity_registry/get", entity_id: eid });
      platform = reg?.platform || "";
      // Bei Twinkly: Select-Entität für Modus suchen
      if (platform === "twinkly" && reg?.device_id) {
        const allEntities = await this._hass.callWS({ type: "config/entity_registry/list" });
        const selectEnt = (allEntities || []).find(e =>
          e.device_id === reg.device_id &&
          e.entity_id.startsWith("select.") &&
          (e.entity_id.includes("mode") || e.translation_key === "mode" || e.original_name?.toLowerCase().includes("mode"))
        );
        if (selectEnt) {
          this._twinklySelectEntity = selectEnt.entity_id;
        }
      }
    } catch(e) {}
    this._entityPlatform = platform;

    // Events für Datumsbedingungen laden
    try {
      const evRes = await this._hass.callWS({ type: WS.GET_EVENTS });
      this._kairos_events = evRes?.events || [];
    } catch(e) { this._kairos_events = []; }

    const ov = document.createElement("div");
    ov.className = "zoverlay";
    ov.innerHTML = this._dialogHTML(s);
    this.shadowRoot.appendChild(ov);
    this._bindDialog(ov, s);
  }

  _dialogHTML(s) {
    const eid    = this._config?.entity_id || "";
    const etyp   = eid.split(".")[0] || "light";
    const tt     = s?.schedule_time?.time_type   || "fixed";
    const defaultTime = () => {
      const d = new Date(Date.now() + 2 * 60000);
      return `${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`;
    };
    const tv     = s?.schedule_time?.time        || defaultTime();
    const ae     = s?.schedule_time?.astro_event || "sunrise";
    const ao     = s?.schedule_time?.astro_offset ?? 0;
    const selWd  = s?.weekdays || [...WEEKDAYS];
    const av     = s ? detectActionValue(s.action?.service, s.action?.service_data) : getActionsForType(etyp)[0]?.v||"";
    const pos    = s?.action?.service_data?.position ?? 50;
    const temp   = s?.action?.service_data?.temperature ?? 21;
    const bri    = s?.action?.service_data?.brightness_pct ?? 80;
    // Farb-Unterstützung prüfen + als Instanzvariablen cachen (für _bindDialog)
    const lightState = this._hass?.states[this._config?.entity_id];
    const colorModes = lightState?.attributes?.supported_color_modes || [];
    this._supportsColor     = colorModes.some(m => ["rgb","rgbw","rgbww","hs","xy"].includes(m));
    this._supportsColorTemp = colorModes.includes("color_temp");
    this._effectList        = lightState?.attributes?.effect_list || [];
    this._isTwinkly         = (this._entityPlatform || "") === "twinkly";
    this._savedRgb          = s?.action?.service_data?.rgb_color;
    this._savedKelvin       = s?.action?.service_data?.color_temp_kelvin;
    const supportsColor     = this._supportsColor;
    const supportsColorTemp = this._supportsColorTemp;
    const effectList        = this._effectList;
    const isTwinkly         = this._isTwinkly;
    const hasColor          = !!this._savedRgb;
    const hasColorTemp      = !!this._savedKelvin;
    // RGB: gespeicherter Wert → live vom Licht → weiß
    const liveRgb    = lightState?.attributes?.rgb_color;
    const initRgb    = this._savedRgb || liveRgb || null;
    const rgbHex     = initRgb ? "#" + initRgb.map(v=>v.toString(16).padStart(2,"0")).join("") : "#ffffff";
    const showColorPicker = supportsColor && (av==="light.turn_on" || av==="light.turn_on_brightness");
    // Farbtemperatur
    const minKelvin     = lightState?.attributes?.min_color_temp_kelvin ?? 2000;
    const maxKelvin     = lightState?.attributes?.max_color_temp_kelvin ?? 6500;
    const liveKelvin    = lightState?.attributes?.color_temp_kelvin;
    const initKelvin    = this._savedKelvin ?? liveKelvin ?? Math.round((minKelvin + maxKelvin) / 2);
    const kelvinVal     = initKelvin;
    const showColorTemp = supportsColorTemp && (av==="light.turn_on" || av==="light.turn_on_brightness");

    // Effekt-Unterstützung prüfen
    const platform      = this._entityPlatform || "";
    const savedEffect   = s?.action?.service_data?.effect || "";
    const supportsEffect= effectList.length > 0 && (av==="light.turn_on" || av==="light.turn_on_brightness");
    const effectOpts    = ["", ...effectList].map(e =>
      `<option value="${e}"${savedEffect===e?" selected":""}>${e||"— Kein Effekt —"}</option>`
    ).join("");

    // Twinkly: set_mode via select entity
    const twinklySelEid = this._twinklySelectEntity;
    const twinklySelState = twinklySelEid ? this._hass?.states[twinklySelEid] : null;
    const twinklyModes = twinklySelState?.attributes?.options || ["movie","playlist","effect","color","off"];
    const savedTwMode  = s?.action?.service_data?._twinkly_mode || "";
    const twinklyOpts  = ["", ...twinklyModes].map(m =>
      `<option value="${m}"${savedTwMode===m?" selected":""}>${m||"— Kein Modus —"}</option>`
    ).join("");

    // Govee: nutzt effect_list wie Hue → kein separater Code nötig
    const conds  = s?.conditions || [];
    const isAstro  = tt==="astro";
    const isWindow = tt==="window";
    // Window-Felder
    const ws = s?.schedule_time?.window_start || {time_type:"fixed", time:"08:00", astro_event:"sunrise", astro_offset:0};
    const we = s?.schedule_time?.window_end   || {time_type:"fixed", time:"12:00", astro_event:"sunset",  astro_offset:0};
    const _astroOpts = (sel) => `
      <option value="sunrise"  ${sel==="sunrise"  ?"selected":""}>☀️ Sonnenaufgang</option>
      <option value="sunset"   ${sel==="sunset"   ?"selected":""}>🌙 Sonnenuntergang</option>
      <option value="dawn"     ${sel==="dawn"     ?"selected":""}>🌅 Morgendämmerung</option>
      <option value="dusk"     ${sel==="dusk"     ?"selected":""}>🌆 Abenddämmerung</option>
      <option value="noon"     ${sel==="noon"     ?"selected":""}>☀ Sonnenhöchststand</option>
      <option value="midnight" ${sel==="midnight" ?"selected":""}>🌑 Sonnentiefstand</option>`;
    const actOpts= getActionsForType(etyp).map(a=>`<option value="${a.v}"${av===a.v?" selected":""}>${a.l}</option>`).join("");
    const wdBtns = WEEKDAYS.map((k,i)=>{
      const on=selWd.includes(k);
      const st=on
        ?"padding:6px 9px;border-radius:6px;border:1px solid #1a6fc4;background:#1a6fc4;color:#fff;font-size:12px;font-weight:500;cursor:pointer"
        :"padding:6px 9px;border-radius:6px;border:1px solid #888;background:none;color:var(--secondary-text-color);font-size:12px;font-weight:500;cursor:pointer";
      return `<button type="button" class="zwd-btn" data-wd="${k}" data-active="${on?'1':'0'}" style="${st}">${WD_LABELS[i]}</button>`;
    }).join("");
    const title = s?.id?"Zeitprogramm bearbeiten":s?"Zeitprogramm kopieren":"Neues Zeitprogramm";
    return `<div class="zdlg">
      <div style="display:flex;align-items:center;gap:6px;margin-bottom:20px;flex-wrap:wrap;min-width:0">
        <div class="zdlg-title" style="margin-bottom:0;flex:1;min-width:120px;word-break:break-word">${title}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;flex-shrink:0">
        <button type="button" id="d-import" title="Aus Zwischenablage importieren" style="background:none;border:1px solid var(--divider-color);border-radius:6px;cursor:pointer;color:var(--secondary-text-color);padding:5px 10px;font-size:12px;display:flex;align-items:center;gap:4px;white-space:nowrap;min-height:36px">📥 Import</button>
        <button type="button" id="d-export" title="In Zwischenablage kopieren" style="background:none;border:1px solid var(--divider-color);border-radius:6px;cursor:pointer;color:var(--secondary-text-color);padding:5px 10px;font-size:12px;display:flex;align-items:center;gap:4px;white-space:nowrap;min-height:36px">📋 Export</button>
        ${s?.id ? `
        <button id="d-copy" title="Kopieren" style="background:none;border:1px solid var(--divider-color);border-radius:6px;cursor:pointer;color:var(--secondary-text-color);padding:5px 10px;font-size:12px;display:flex;align-items:center;gap:4px;white-space:nowrap;min-height:36px">
          <ha-icon icon="mdi:content-copy" style="--mdc-icon-size:15px"></ha-icon> Kopieren
        </button>` : ""}
        </div>
      </div>

      <div class="zfg"><label>Zeittyp</label>
        <select id="d-ttype">
          <option value="fixed"${tt==="fixed"?" selected":""}>Feste Uhrzeit</option>
          <option value="astro"${tt==="astro"?" selected":""}>Astronomisch</option>
          <option value="window"${tt==="window"?" selected":""}>⏱ Zeitfenster (One-Shot)</option>
        </select>
      </div>
      <div class="zfg" id="d-fixed"${tt!=="fixed"?" style='display:none'":""}>
        <label>Uhrzeit</label><input id="d-time" type="time" value="${tv}">
      </div>
      <div id="d-astro"${tt!=="astro"?" style='display:none'":""}>
        <div class="zrow2">
          <div class="zfg"><label>Ereignis</label>
            <select id="d-aev">
              <option value="sunrise"  ${ae==="sunrise"  ?" selected":""}>☀️ Sonnenaufgang</option>
              <option value="sunset"   ${ae==="sunset"   ?" selected":""}>🌙 Sonnenuntergang</option>
              <option value="dawn"     ${ae==="dawn"     ?" selected":""}>🌅 Morgendämmerung</option>
              <option value="dusk"     ${ae==="dusk"     ?" selected":""}>🌆 Abenddämmerung</option>
              <option value="noon"     ${ae==="noon"     ?" selected":""}>☀ Sonnenhöchststand</option>
              <option value="midnight" ${ae==="midnight" ?" selected":""}>🌑 Sonnentiefstand</option>
            </select>
          </div>
          <div class="zfg"><label>Offset (Minuten)</label>
            <input id="d-aoff" type="number" value="${ao}" min="-180" max="180" step="1">
          </div>
        </div>
        <div class="zapreview" id="d-aprev" style="display:none"></div>
      </div>
      <div id="d-window"${tt!=="window"?" style='display:none'":""}>
        <div style="font-size:12px;color:var(--secondary-text-color);margin-bottom:8px;padding:8px 10px;background:var(--secondary-background-color);border-radius:6px;line-height:1.5">
          Sobald <strong>alle Bedingungen</strong> innerhalb des Fensters erstmals gleichzeitig erfüllt sind, wird die Aktion <strong>einmalig</strong> ausgeführt. Danach passiert nichts mehr bis zum nächsten Tag.
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;align-items:start">
          <div>
            <div style="font-size:11px;font-weight:600;color:var(--secondary-text-color);text-transform:uppercase;letter-spacing:.05em;margin-bottom:4px">Fenster Start</div>
            <div class="zfg" style="margin-bottom:6px">
              <select id="d-ws-type">
                <option value="fixed"${ws.time_type==="fixed"?" selected":""}>Feste Uhrzeit</option>
                <option value="astro"${ws.time_type==="astro"?" selected":""}>Astronomisch</option>
              </select>
            </div>
            <div id="d-ws-fixed"${ws.time_type!=="fixed"?" style='display:none'":""}>
              <div class="zfg"><input id="d-ws-time" type="time" value="${ws.time||"08:00"}"></div>
            </div>
            <div id="d-ws-astro"${ws.time_type!=="astro"?" style='display:none'":""}>
              <div class="zfg" style="margin-bottom:4px"><select id="d-ws-aev">${_astroOpts(ws.astro_event||"sunrise")}</select></div>
              <div class="zfg"><label style="font-size:11px">Offset (min)</label><input id="d-ws-aoff" type="number" value="${ws.astro_offset||0}" min="-180" max="180" step="1"></div>
            </div>
          </div>
          <div>
            <div style="font-size:11px;font-weight:600;color:var(--secondary-text-color);text-transform:uppercase;letter-spacing:.05em;margin-bottom:4px">Fenster Ende</div>
            <div class="zfg" style="margin-bottom:6px">
              <select id="d-we-type">
                <option value="fixed"${we.time_type==="fixed"?" selected":""}>Feste Uhrzeit</option>
                <option value="astro"${we.time_type==="astro"?" selected":""}>Astronomisch</option>
              </select>
            </div>
            <div id="d-we-fixed"${we.time_type!=="fixed"?" style='display:none'":""}>
              <div class="zfg"><input id="d-we-time" type="time" value="${we.time||"12:00"}"></div>
            </div>
            <div id="d-we-astro"${we.time_type!=="astro"?" style='display:none'":""}>
              <div class="zfg" style="margin-bottom:4px"><select id="d-we-aev">${_astroOpts(we.astro_event||"sunset")}</select></div>
              <div class="zfg"><label style="font-size:11px">Offset (min)</label><input id="d-we-aoff" type="number" value="${we.astro_offset||0}" min="-180" max="180" step="1"></div>
            </div>
          </div>
        </div>
      </div>
      <div class="zfg"><label>Wochentage</label>
        <div class="zwd-picker">${wdBtns}</div>
      </div>
      <div class="zfg"><label>Aktion</label>
        <select id="d-action">${actOpts}</select>
      </div>
      <div class="zfg" id="d-pos"${av!=="cover.set_cover_position"?" style='display:none'":""}>
        <label>Position (0–100 %)</label>
        <input id="d-posval" type="number" value="${pos}" min="0" max="100" step="1"
          oninput="this.value=Math.min(100,Math.max(0,parseInt(this.value)||0))">
      </div>
      <div class="zfg" id="d-temp"${av!=="climate.set_temperature"?" style='display:none'":""}>
        <label>Temperatur (°C)</label>
        <input id="d-tempval" type="number" value="${temp}" min="5" max="35" step="0.5">
      </div>
      <div class="zfg" id="d-bri"${av!=="light.turn_on_brightness"?" style='display:none'":""}>
        <label>Helligkeit (1–100 %)</label>
        <input id="d-brival" type="number" value="${bri}" min="1" max="100" step="1">
      </div>
      <div class="zfg" id="d-color"${!showColorPicker?" style='display:none'":""}>
        <label>Farbe</label>
        <div style="display:flex;align-items:center;gap:10px">
          <label style="display:flex;align-items:center;gap:6px;font-size:13px;color:var(--primary-text-color);text-transform:none;letter-spacing:0;font-weight:400;cursor:pointer">
            <input type="checkbox" id="d-color-use" ${hasColor?"checked":""} style="width:18px;height:18px;cursor:pointer">
            Farbe verwenden
          </label>
          <input type="color" id="d-colorval" value="${rgbHex}"
            style="width:48px;height:36px;border:none;border-radius:6px;cursor:pointer;${!hasColor?"opacity:.4":""}">
          <button type="button" id="d-color-sync" title="Aktuelle Farbe vom Licht laden"
            style="padding:0 10px;height:36px;border-radius:6px;border:1px solid var(--divider-color);background:none;color:var(--secondary-text-color);cursor:pointer;font-size:14px;flex-shrink:0">↺</button>
        </div>
      </div>
      <div class="zfg" id="d-colortemp"${!showColorTemp?" style='display:none'":""}>
        <label>Farbtemperatur <span id="d-ct-label" style="font-weight:400;text-transform:none;letter-spacing:0">${kelvinVal} K</span></label>
        <div style="display:flex;align-items:center;gap:10px">
          <label style="display:flex;align-items:center;gap:6px;font-size:13px;color:var(--primary-text-color);text-transform:none;letter-spacing:0;font-weight:400;cursor:pointer">
            <input type="checkbox" id="d-ct-use" ${hasColorTemp?"checked":""} style="width:18px;height:18px;cursor:pointer">
            Farbtemperatur verwenden
          </label>
          <button type="button" id="d-ct-sync" title="Aktuelle Farbtemperatur vom Licht laden"
            style="padding:0 10px;height:36px;border-radius:6px;border:1px solid var(--divider-color);background:none;color:var(--secondary-text-color);cursor:pointer;font-size:14px;flex-shrink:0">↺</button>
        </div>
        <div style="margin-top:8px;${!hasColorTemp?"opacity:.4":""}">
          <input type="range" id="d-ctval" min="${minKelvin}" max="${maxKelvin}" step="100" value="${kelvinVal}"
            style="width:100%;height:6px;border-radius:3px;appearance:none;cursor:pointer;
              background:linear-gradient(to right,#ff8c00,#ffe0b2,#fff5e0,#e8f4ff,#b3d9ff);
              outline:none;border:none">
          <div style="display:flex;justify-content:space-between;margin-top:4px">
            <span style="font-size:10px;color:var(--secondary-text-color)">🕯 ${minKelvin}K warm</span>
            <span style="font-size:10px;color:var(--secondary-text-color)">❄ ${maxKelvin}K kalt</span>
          </div>
        </div>
      </div>
      <div class="zfg" id="d-effect"${!supportsEffect?" style='display:none'":""}>
        <label>Effekt (optional)</label>
        <select id="d-effectval">${effectOpts}</select>
      </div>
      <div class="zfg" id="d-twinkly-mode"${!isTwinkly?" style='display:none'":""}>
        <label>Twinkly Modus (optional)</label>
        <select id="d-twinklyval">${twinklyOpts}</select>
      </div>
      <div id="d-media"${av!=="media_player.play_favorite"?" style='display:none'":""}>
        <div class="zfg">
          <label>Favorit aus Liste wählen</label>
          <div style="display:flex;gap:6px">
            <div id="d-fav-picker" style="flex:1;position:relative">
              <div id="d-fav-trigger" style="display:flex;align-items:center;gap:8px;padding:8px 12px;min-height:44px;border-radius:6px;border:1px solid var(--divider-color);background:var(--secondary-background-color);cursor:pointer;box-sizing:border-box">
                <img id="d-fav-thumb" src="" style="width:32px;height:32px;border-radius:4px;object-fit:cover;display:none;flex-shrink:0">
                <span id="d-fav-label" style="flex:1;font-size:14px;color:var(--secondary-text-color)">– Klick ↺ zum Laden –</span>
                <span style="color:var(--secondary-text-color);font-size:12px">▾</span>
              </div>
              <div id="d-fav-panel" style="display:none;position:absolute;top:100%;left:0;right:0;z-index:9999;background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:6px;box-shadow:0 4px 16px rgba(0,0,0,.2);margin-top:4px;max-height:300px;overflow:hidden;flex-direction:column;max-width:100%;box-sizing:border-box">
                <div style="padding:8px">
                  <input id="d-fav-search" type="text" placeholder="Suchen…" style="width:100%;padding:6px 10px;border-radius:6px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);font-size:13px;box-sizing:border-box">
                </div>
                <div id="d-fav-list" style="overflow-y:auto;max-height:230px"></div>
              </div>
            </div>
            <button id="d-fav-reload" type="button" title="Favoriten laden" style="padding:0 14px;min-height:44px;border-radius:6px;border:1px solid var(--primary-color);background:none;color:var(--primary-color);font-size:16px;cursor:pointer;flex-shrink:0">↺</button>
          </div>
        </div>
        <div class="zfg">
          <label>Favorit / Playlist Name</label>
          <input id="d-favname" type="text" value="${s?.action?.service_data?.favorite_name||""}" placeholder="z.B. Radio Bayern 3" readonly style="opacity:0.7;cursor:default">
        </div>
        <div class="zfg">
          <label>Media Content ID</label>
          <input id="d-favid" type="text" value="${s?.action?.service_data?.media_content_id||""}" placeholder="FV:2/38" readonly style="opacity:0.7;cursor:default">
          <div style="display:flex;align-items:center;gap:6px;margin-top:6px">
            <div id="d-fav-hint" style="font-size:11px;color:var(--secondary-text-color);flex:1">
              ${s?.action?.service_data?.favorite_name ? "💾 Gespeichert: <b>" + s.action.service_data.favorite_name + "</b>" : "💡 Aus Liste wählen oder aktuell Spielendes per ↺ Sync übernehmen"}
            </div>
            <button id="d-fav-sync" type="button" title="Aus Sonos übernehmen" style="background:none;border:1px solid var(--divider-color);border-radius:6px;padding:2px 7px;cursor:pointer;color:var(--secondary-text-color);font-size:11px;flex-shrink:0;white-space:nowrap">↺ Sync</button>
            <button id="d-fav-help" type="button" title="Hilfe" style="background:none;border:1px solid var(--divider-color);border-radius:50%;width:22px;height:22px;cursor:pointer;color:var(--secondary-text-color);font-size:12px;flex-shrink:0;display:flex;align-items:center;justify-content:center">?</button>
          </div>
        </div>
        <input id="d-favtype" type="hidden" value="${s?.action?.service_data?.media_content_type||"music"}">
        <div class="zfg">
          <label>Lautstärke (%)</label>
          <input id="d-volstart" type="number" value="${s?.action?.service_data?.volume_level??s?.action?.service_data?.volume_start??20}" min="0" max="100" step="1">
        </div>
        <div class="zfg" style="display:flex;align-items:center;gap:10px">
          <label style="flex:1;margin-bottom:0">Automatisch stoppen nach (Minuten, 0 = nie)</label>
          <input id="d-stopdur" type="number" value="${s?.action?.service_data?.stop_after_minutes??0}" min="0" max="480" step="5" style="width:80px">
        </div>
        <div class="zfg" style="display:flex;align-items:center;gap:10px">
          <label style="margin-bottom:0;flex:1">Sonos-Gruppe vor Start trennen</label>
          <label class="ztgl lg">
            <input type="checkbox" id="d-ungroup" ${s?.action?.service_data?.ungroup?"checked":""}>
            <span class="ztgl-s"></span>
          </label>
        </div>
      </div>
      <div class="zfg">
        <label>Bedingungen (optional, alle müssen erfüllt sein)</label>
        <div id="d-conds"></div>
        <button type="button" id="d-addcond" class="zadd-cond">+ Bedingung hinzufügen</button>
      </div>
      <div class="zdlg-footer">
        <input id="d-name" type="text" class="zdlg-footer-name" placeholder="Name des Zeitprogramms">
        <input id="d-comment" type="text" class="zdlg-footer-name" placeholder="💬 Kommentar (optional)" style="font-size:13px;min-height:38px">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <label style="font-size:11px;color:var(--secondary-text-color);white-space:nowrap;flex-shrink:0">⏸ Deaktiviert bis einschließlich:</label>
          <div style="display:flex;align-items:center;gap:6px;flex:1;min-width:160px">
          <input id="d-disabled-until" type="date" style="flex:1;min-width:0;padding:6px 10px;border-radius:6px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);font-size:13px;box-sizing:border-box;min-height:44px">
          <button type="button" id="d-disabled-until-clear" title="Löschen" style="padding:4px 8px;border-radius:6px;border:1px solid var(--divider-color);background:none;color:var(--secondary-text-color);cursor:pointer;font-size:12px;flex-shrink:0;min-height:44px">✕</button>
          </div>
        </div>
        <div class="zdlg-footer-btns">
          <button class="zbtn-save" id="d-save">Speichern</button>
          <button class="zbtn-cancel" id="d-cancel">Abbrechen</button>
        </div>
      </div>
    </div>`;
  }

  _bindDialog(ov, s) {
    const $ = id => ov.querySelector(id);

    const _loadCurrentStream = () => {
      setTimeout(() => {
        const nameEl = ov.querySelector("#d-favname");
        const idEl   = ov.querySelector("#d-favid");
        const typeEl = ov.querySelector("#d-favtype");
        const hint   = ov.querySelector("#d-fav-hint");
        const eid2   = this._config?.entity_id;
        const est2   = eid2 ? this._hass?.states?.[eid2] : null;
        if (nameEl && !nameEl.value && est2) {
          const curName = est2.attributes?.media_playlist || est2.attributes?.media_channel || est2.attributes?.media_title || "";
          const curId   = est2.attributes?.media_content_id || "";
          // Für MA: content_type aus State ist oft "music" (track) — für Queue/Playlist besser "music"
          const curType = est2.attributes?.media_content_type || "music";
          if (curName) { nameEl.value = curName; if (hint) hint.innerHTML = "✅ Sender übernommen: <b>" + curName + "</b>"; }
          if (curId)   idEl.value   = curId;
          if (curType && typeEl) typeEl.value = curType;
        }
        if (est2?.attributes?.volume_level != null) {
          const volEl = ov.querySelector("#d-volstart");
          if (volEl && (volEl.value === "20" || !volEl.value)) {
            volEl.value = Math.round(est2.attributes.volume_level * 100);
          }
        }
      }, 50);
    };
    // Name, Kommentar, Ablaufdatum vorbelegen
    setTimeout(() => {
      const n = $("#d-name"); if(n && s?.name) n.value = s.name;
      const c = $("#d-comment"); if(c && s?.comment) c.value = s.comment;
      const du = $("#d-disabled-until"); if(du && s?.disabled_until) du.value = s.disabled_until;
    }, 0);
    $("#d-disabled-until-clear")?.addEventListener("click", () => {
      const du = $("#d-disabled-until"); if(du) du.value = "";
    });
    let _mdOnOv = false;
    ov.addEventListener("mousedown", e=>{ _mdOnOv = e.target===ov; });
    ov.addEventListener("click", e=>{ if(e.target===ov && _mdOnOv) ov.remove(); });
    $("#d-cancel").addEventListener("click", ()=>ov.remove());
    $("#d-copy")?.addEventListener("click", ()=>{ this._copyRow(s?.id); ov.remove(); });
    $("#d-ttype").addEventListener("change", e=>{
      const v = e.target.value;
      $("#d-fixed").style.display  = v==="fixed"  ? "" : "none";
      $("#d-astro").style.display  = v==="astro"  ? "" : "none";
      $("#d-window").style.display = v==="window" ? "" : "none";
      this._updatePreview(ov);
    });
    // Window Start/Ende Typ-Umschalter
    $("#d-ws-type")?.addEventListener("change", e=>{
      const a = e.target.value==="astro";
      $("#d-ws-fixed").style.display = a?"none":"";
      $("#d-ws-astro").style.display = a?"":"none";
    });
    $("#d-we-type")?.addEventListener("change", e=>{
      const a = e.target.value==="astro";
      $("#d-we-fixed").style.display = a?"none":"";
      $("#d-we-astro").style.display = a?"":"none";
    });
    $("#d-aev")?.addEventListener("change",  ()=>this._updatePreview(ov));
    $("#d-aoff")?.addEventListener("input",  ()=>this._updatePreview(ov));
    $("#d-action").addEventListener("change", e=>{
      const v=e.target.value;
      const isLightOn = v==="light.turn_on"||v==="light.turn_on_brightness";
      if($("#d-pos"))          $("#d-pos").style.display          = v==="cover.set_cover_position"?"":"none";
      if($("#d-temp"))         $("#d-temp").style.display         = v==="climate.set_temperature"?"":"none";
      if($("#d-bri"))          $("#d-bri").style.display          = v==="light.turn_on_brightness"?"":"none";
      if($("#d-color"))        $("#d-color").style.display        = this._supportsColor&&isLightOn?"":"none";
      if($("#d-colortemp"))    $("#d-colortemp").style.display    = this._supportsColorTemp&&isLightOn?"":"none";
      if($("#d-effect"))       $("#d-effect").style.display       = this._effectList.length>0&&isLightOn?"":"none";
      if($("#d-twinkly-mode")) $("#d-twinkly-mode").style.display = this._isTwinkly&&isLightOn?"":"none";
      if($("#d-media"))        $("#d-media").style.display        = v==="media_player.play_favorite"?"":"none";
      if (v==="media_player.play_favorite") _loadCurrentStream();
    });
    // Colorpicker Checkbox — Opacity toggle
    $("#d-color-use")?.addEventListener("change", e=>{
      const cp = $("#d-colorval");
      if (cp) cp.style.opacity = e.target.checked ? "1" : ".4";
    });
    // Farbe Sync-Button — aktuelle Farbe vom Licht laden
    $("#d-color-sync")?.addEventListener("click", ()=>{
      const st = this._hass?.states[this._config?.entity_id];
      const live = st?.attributes?.rgb_color;
      if (live) {
        const hex = "#" + live.map(v=>v.toString(16).padStart(2,"0")).join("");
        const cp = $("#d-colorval"); if (cp) cp.value = hex;
        const cu = $("#d-color-use"); if (cu) { cu.checked = true; if(cp) cp.style.opacity="1"; }
      }
    });
    // Farbtemperatur Slider — Live-Label + Checkbox + Sync
    $("#d-ctval")?.addEventListener("input", e=>{
      const lbl = $("#d-ct-label");
      if (lbl) lbl.textContent = e.target.value + " K";
    });
    $("#d-ct-use")?.addEventListener("change", e=>{
      const wrap = $("#d-ctval")?.parentElement;
      if (wrap) wrap.style.opacity = e.target.checked ? "1" : ".4";
    });
    // Farbtemperatur Sync-Button — aktuelle Kelvin vom Licht laden
    $("#d-ct-sync")?.addEventListener("click", ()=>{
      const st = this._hass?.states[this._config?.entity_id];
      const live = st?.attributes?.color_temp_kelvin;
      if (live) {
        const sl = $("#d-ctval"); if (sl) sl.value = live;
        const lbl = $("#d-ct-label"); if (lbl) lbl.textContent = live + " K";
        const cu = $("#d-ct-use"); if (cu) { cu.checked = true; const wrap=sl?.parentElement; if(wrap) wrap.style.opacity="1"; }
      }
    });

    // Auto-Fill beim Öffnen: aktuelle Werte laden wenn noch nichts gespeichert
    {
      const st = this._hass?.states[this._config?.entity_id];
      if (st) {
        if (!this._savedRgb && st.attributes.rgb_color) {
          const hex = "#" + st.attributes.rgb_color.map(v=>v.toString(16).padStart(2,"0")).join("");
          const cp=$("#d-colorval"); if(cp) cp.value=hex;
        }
        if (!this._savedKelvin && st.attributes.color_temp_kelvin) {
          const kt = st.attributes.color_temp_kelvin;
          const sl=$("#d-ctval"); if(sl) sl.value=kt;
          const lb=$("#d-ct-label"); if(lb) lb.textContent=kt+" K";
        }
      }
    }
    // Favoriten beim Öffnen
    const av = s ? detectActionValue(s.action?.service, s.action?.service_data) : "";
    if (av==="media_player.play_favorite") {
      const dm = ov.querySelector("#d-media");
      if (dm) dm.style.display = "";
      _loadCurrentStream();
    }
    // Reload-Button immer binden
    const reloadBtn = ov.querySelector("#d-fav-reload");
    if (reloadBtn) reloadBtn.addEventListener("click", () => this._loadFavorites(ov));
    // Media Browser öffnen
    // Hilfe-Button
    // Sync-Button
    const syncBtn = ov.querySelector("#d-fav-sync");
    if (syncBtn) {
      syncBtn.addEventListener("click", () => {
        const eid2  = this._config?.entity_id;
        const est2  = eid2 ? this._hass?.states?.[eid2] : null;
        if (!est2) { alert("Kein Player-Status verfügbar – läuft gerade etwas?"); return; }

        const hasFav = est2.attributes?.media_content_id;
        const hasVol = est2.attributes?.volume_level != null;

        // Mini-Auswahlmenü
        const menu = document.createElement("div");
        menu.style.cssText = "position:absolute;background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:8px;padding:8px;z-index:9999;box-shadow:0 4px 12px rgba(0,0,0,.3);min-width:200px";
        const opts = [];
        if (hasFav) opts.push({label:"🎵 Sender/Playlist + URL", key:"stream"});
        if (hasVol) opts.push({label:"🔊 Lautstärke (" + Math.round(est2.attributes.volume_level*100) + "%)", key:"vol"});
        if (hasFav && hasVol) opts.push({label:"↺ Alles übernehmen", key:"all"});

        opts.forEach(opt => {
          const btn = document.createElement("div");
          btn.textContent = opt.label;
          btn.style.cssText = "padding:8px 10px;cursor:pointer;border-radius:4px;font-size:13px;color:var(--primary-text-color)";
          btn.onmouseover = () => btn.style.background = "var(--secondary-background-color)";
          btn.onmouseout  = () => btn.style.background = "";
          btn.onclick = () => {
            menu.remove();
            const nameEl = ov.querySelector("#d-favname");
            const idEl   = ov.querySelector("#d-favid");
            const typeEl = ov.querySelector("#d-favtype");
            const volEl  = ov.querySelector("#d-volstart");
            const hint   = ov.querySelector("#d-fav-hint");
            if ((opt.key==="stream"||opt.key==="all") && nameEl) {
              const curName = est2.attributes?.media_playlist||est2.attributes?.media_channel||est2.attributes?.media_title||"";
              nameEl.value = curName;
              if (idEl)   idEl.value   = est2.attributes?.media_content_id||"";
              if (typeEl) typeEl.value = est2.attributes?.media_content_type||"music";
              if (hint)   hint.innerHTML = "✅ Sender übernommen: <b>" + curName + "</b>";
            }
            if ((opt.key==="vol"||opt.key==="all") && volEl) {
              volEl.value = Math.round(est2.attributes.volume_level*100);
              if (hint && opt.key==="vol") hint.textContent = "✅ Lautstärke übernommen: " + volEl.value + "%";
            }
          };
          menu.appendChild(btn);
        });

        // Schließen bei Klick außerhalb
        syncBtn.parentElement.style.position = "relative";
        syncBtn.parentElement.appendChild(menu);
        setTimeout(() => document.addEventListener("click", () => menu.remove(), {once:true}), 10);
      });
    }

    const helpBtn = ov.querySelector("#d-fav-help");
    if (helpBtn) {
      helpBtn.addEventListener("click", () => {
        const overlay = document.createElement("div");
        overlay.className = "zhelp-overlay";
        overlay.innerHTML = `
          <div class="zhelp-box">
            <div class="zhelp-title">🎵 Wie wähle ich einen Favoriten?</div>
            <div class="zhelp-step"><div class="zhelp-num">1</div><div>Öffne die <b>Sonos App</b>, <b>Music Assistant</b> oder das <b>HA Media Panel</b> auf deinem Gerät</div></div>
            <div class="zhelp-step"><div class="zhelp-num">2</div><div>Starte den gewünschten <b>Radiosender, Playlist oder Favoriten</b> auf dem Lautsprecher</div></div>
            <div class="zhelp-step"><div class="zhelp-num">3</div><div>Wechsle zurück zu diesem Dialog und klicke auf <b>↺ Sync</b> – Name und ID werden übernommen. Alternativ direkt aus der Liste wählen.</div></div>
            <div class="zhelp-step"><div class="zhelp-num">4</div><div>Klicke auf <b>Speichern</b> – das Zeitprogramm startet ab jetzt diesen Sender zur eingestellten Zeit</div></div>
            <button class="zhelp-close">Verstanden</button>
          </div>`;
        overlay.querySelector(".zhelp-close").addEventListener("click", () => overlay.remove());
        overlay.addEventListener("click", e => { if (e.target === overlay) overlay.remove(); });
        document.body.appendChild(overlay);
      });
    }

    ov.querySelectorAll(".zwd-btn").forEach(btn=>{
      btn.addEventListener("click",()=>{
        const on = btn.dataset.active === "1";
        btn.dataset.active = on ? "0" : "1";
        btn.style.cssText = on
          ?"padding:6px 9px;border-radius:6px;border:1px solid #888;background:none;color:var(--secondary-text-color);font-size:12px;font-weight:500;cursor:pointer"
          :"padding:6px 9px;border-radius:6px;border:1px solid #1a6fc4;background:#1a6fc4;color:#fff;font-size:12px;font-weight:500;cursor:pointer";
      });
    });
    ov._conds = (s?.conditions||[]).map(c=>({...c}));
    this._renderConds(ov);
    $("#d-addcond").addEventListener("click",()=>{
      ov._conds.push({cond_type:"sensor", logic_op:"and", sensor_id:"", operator:">", value:0});
      this._renderConds(ov);
    });
    // Astro-Vorschau nur wenn nötig
    if ($("#d-ttype")?.value === "astro") this._updatePreview(ov);
    $("#d-save").addEventListener("click", ()=>this._save(ov, s));

    // Export: aktuellen Dialog-Stand in Zwischenablage
    $("#d-export")?.addEventListener("click", async () => {
      try {
        const exportData = {
          _kairos_export: true,
          name: $("#d-name")?.value.trim() || "",
          schedule_time: {
            time_type: $("#d-ttype")?.value || "fixed",
            time: $("#d-time")?.value || "07:00",
            astro_event: $("#d-aev")?.value || "sunrise",
            astro_offset: parseInt($("#d-aoff")?.value)||0,
          },
          weekdays: [...ov.querySelectorAll(".zwd-btn")].filter(b=>b.dataset.active==="1").map(b=>b.dataset.wd),
          action_val: $("#d-action")?.value,
          service_data: {
            brightness_pct: $("#d-brival") ? parseInt($("#d-brival").value)||null : null,
            position: $("#d-posval") ? parseInt($("#d-posval").value)||null : null,
            temperature: $("#d-tempval") ? parseFloat($("#d-tempval").value)||null : null,
            rgb_color: (()=>{ const cu=$("#d-color-use"); const cv=$("#d-colorval"); if(cu?.checked&&cv){const h=cv.value.replace("#",""); return [parseInt(h.substring(0,2),16),parseInt(h.substring(2,4),16),parseInt(h.substring(4,6),16)];} return null; })(),
            color_temp_kelvin: (()=>{ const cu=$("#d-ct-use"); const cv=$("#d-ctval"); return cu?.checked&&cv ? parseInt(cv.value)||null : null; })(),
            effect: $("#d-effectval")?.value || null,
            _twinkly_mode: $("#d-twinklyval")?.value || null,
          },
          conditions: ov._conds || [],
          comment: $("#d-comment")?.value.trim() || "",
          disabled_until: $("#d-disabled-until")?.value || null,
        };
        // localStorage zuerst — funktioniert immer, auch HTTP/iOS
        try { localStorage.setItem("kairos_clipboard", JSON.stringify(exportData)); } catch(e) {}
        // Zusätzlich in Zwischenablage wenn verfügbar
        try { await clipboardWrite(JSON.stringify(exportData, null, 2)); } catch(e) {}
        const btn = $("#d-export");
        if (btn) { btn.textContent = "✓ Kopiert!"; setTimeout(()=>{ btn.textContent="📋 Export"; }, 2000); }
      } catch(e) {
        alert("Export fehlgeschlagen: " + e.message);
      }
    });

    // Import: aus Zwischenablage lesen und Dialog befüllen
    $("#d-import")?.addEventListener("click", async () => {
      let text = "";

      // 1. Priorität: localStorage (funktioniert immer, auch HTTP + iOS)
      try {
        const ls = localStorage.getItem("kairos_clipboard");
        if (ls) text = ls;
      } catch(e) {}

      // 2. Fallback: Clipboard API (Desktop HTTPS / Android)
      if (!text && navigator.clipboard?.readText) {
        try { text = await navigator.clipboard.readText(); } catch(e) {}
      }

      // 3. Letzter Fallback: Textarea-Popup
      if (!text) {
        text = await new Promise(resolve => {
          const ol = document.createElement("div");
          ol.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box";
          ol.innerHTML = `<div style="background:var(--card-background-color);border-radius:12px;padding:20px;width:min(420px,100%);display:flex;flex-direction:column;gap:10px">
            <div style="font-size:15px;font-weight:500;color:var(--primary-text-color)">📥 Import einfügen</div>
            <div style="font-size:12px;color:var(--secondary-text-color)">Kopierten Export hier mit Strg+V / Long-Press einfügen:</div>
            <textarea id="imp-ta" style="width:100%;height:120px;padding:8px;border-radius:6px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);font-size:11px;font-family:monospace;box-sizing:border-box;resize:vertical" placeholder='{"_kairos_export":true,...}'></textarea>
            <div style="display:flex;gap:8px;justify-content:flex-end">
              <button id="imp-cancel" style="padding:8px 16px;border-radius:6px;border:1px solid var(--divider-color);background:none;color:var(--secondary-text-color);cursor:pointer;font-size:13px">Abbrechen</button>
              <button id="imp-ok" style="padding:8px 16px;border-radius:6px;border:none;background:var(--primary-color);color:#fff;cursor:pointer;font-size:13px;font-weight:500">Importieren</button>
            </div>
          </div>`;
          document.body.appendChild(ol);
          setTimeout(() => ol.querySelector("#imp-ta")?.focus(), 50);
          ol.querySelector("#imp-ok").onclick  = () => { const v=ol.querySelector("#imp-ta")?.value.trim()||""; document.body.removeChild(ol); resolve(v); };
          ol.querySelector("#imp-cancel").onclick = () => { document.body.removeChild(ol); resolve(""); };
        });
      }
      if (!text) return;
      try {
        const data = JSON.parse(text);
        if (!data._kairos_export) { alert("Kein gültiges Kairos-Export-Format"); return; }

        // Zeittyp
        const ttype = data.schedule_time?.time_type || "fixed";
        const tEl = $("#d-ttype"); if(tEl) tEl.value = ttype;
        const isAstro  = ttype === "astro";
        const isWindow = ttype === "window";
        if($("#d-fixed"))  $("#d-fixed").style.display  = ttype==="fixed"  ? "" : "none";
        if($("#d-astro"))  $("#d-astro").style.display  = ttype==="astro"  ? "" : "none";
        if($("#d-window")) $("#d-window").style.display = ttype==="window" ? "" : "none";
        if(ttype === "fixed" && data.schedule_time?.time) { const t=$("#d-time"); if(t) t.value=data.schedule_time.time; }
        if(isAstro) {
          const aev=$("#d-aev"); if(aev) aev.value=data.schedule_time?.astro_event||"sunrise";
          const aoff=$("#d-aoff"); if(aoff) aoff.value=data.schedule_time?.astro_offset||0;
        }
        if(isWindow) {
          const wst = data.schedule_time?.window_start;
          const wet = data.schedule_time?.window_end;
          if(wst) {
            const wst_type = $("#d-ws-type"); if(wst_type) { wst_type.value = wst.time_type||"fixed"; wst_type.dispatchEvent(new Event("change")); }
            if(wst.time_type==="fixed" && wst.time) { const e=$("#d-ws-time"); if(e) e.value=wst.time; }
            if(wst.time_type==="astro") { const e=$("#d-ws-aev"); if(e) e.value=wst.astro_event||"sunrise"; const o=$("#d-ws-aoff"); if(o) o.value=wst.astro_offset||0; }
          }
          if(wet) {
            const wet_type = $("#d-we-type"); if(wet_type) { wet_type.value = wet.time_type||"fixed"; wet_type.dispatchEvent(new Event("change")); }
            if(wet.time_type==="fixed" && wet.time) { const e=$("#d-we-time"); if(e) e.value=wet.time; }
            if(wet.time_type==="astro") { const e=$("#d-we-aev"); if(e) e.value=wet.astro_event||"sunset"; const o=$("#d-we-aoff"); if(o) o.value=wet.astro_offset||0; }
          }
        }

        // Wochentage
        if (data.weekdays?.length) {
          ov.querySelectorAll(".zwd-btn").forEach(btn => {
            const on = data.weekdays.includes(btn.dataset.wd);
            btn.dataset.active = on ? "1" : "0";
            btn.style.cssText = on
              ? "padding:6px 9px;border-radius:6px;border:1px solid #1a6fc4;background:#1a6fc4;color:#fff;font-size:12px;font-weight:500;cursor:pointer"
              : "padding:6px 9px;border-radius:6px;border:1px solid #888;background:none;color:var(--secondary-text-color);font-size:12px;font-weight:500;cursor:pointer";
          });
        }

        // Aktion — change Event triggern damit Felder korrekt ein/ausgeblendet werden
        const actEl = $("#d-action"); if(actEl && data.action_val) {
          actEl.value = data.action_val;
          actEl.dispatchEvent(new Event("change"));
        }
        const sd = data.service_data || {};
        const isLightOn = data.action_val==="light.turn_on"||data.action_val==="light.turn_on_brightness";
        // Helligkeit nur bei turn_on_brightness
        if(sd.brightness_pct && $("#d-brival") && data.action_val==="light.turn_on_brightness") { $("#d-brival").value = sd.brightness_pct; }
        if(sd.position && $("#d-posval"))     { $("#d-posval").value = Math.min(100,Math.max(0,sd.position||0)); }
        if(sd.temperature && $("#d-tempval")) { $("#d-tempval").value = sd.temperature; }
        // Farbe/Temp/Effekt nur bei turn_on Aktionen
        if(isLightOn && sd.rgb_color && $("#d-colorval")) {
          const hex="#"+sd.rgb_color.map(v=>v.toString(16).padStart(2,"0")).join("");
          $("#d-colorval").value=hex; const cb=$("#d-color-use"); if(cb){cb.checked=true; $("#d-colorval").style.opacity="1";}
          if($("#d-color")) $("#d-color").style.display="";
        }
        if(isLightOn && sd.color_temp_kelvin && $("#d-ctval")) {
          $("#d-ctval").value=sd.color_temp_kelvin;
          const lb=$("#d-ct-label"); if(lb) lb.textContent=sd.color_temp_kelvin+" K";
          const cb=$("#d-ct-use"); if(cb){cb.checked=true; if($("#d-ctval").parentElement) $("#d-ctval").parentElement.style.opacity="1";}
          if($("#d-colortemp")) $("#d-colortemp").style.display="";
        }
        if(isLightOn && sd.effect && $("#d-effectval")) { $("#d-effectval").value=sd.effect; if($("#d-effect")) $("#d-effect").style.display=""; }
        if(isLightOn && sd._twinkly_mode && $("#d-twinklyval")) { $("#d-twinklyval").value=sd._twinkly_mode; }

        // Bedingungen
        if (data.conditions?.length) { ov._conds = data.conditions.map(c=>({...c})); this._renderConds(ov); }

        // Name
        if(data.name && $("#d-name")) $("#d-name").value = data.name;

        // Kommentar + Datum
        if(data.comment && $("#d-comment")) $("#d-comment").value = data.comment;
        if(data.disabled_until && $("#d-disabled-until")) $("#d-disabled-until").value = data.disabled_until;

        const btn = $("#d-import");
        if(btn) { btn.textContent = "✓ Importiert!"; setTimeout(()=>{ btn.textContent="📥 Import"; }, 2000); }
      } catch(e) {
        alert("Import fehlgeschlagen: " + e.message);
      }
    });
  }

  _updatePreview(ov) {
    const p = ov.querySelector("#d-aprev"); if(!p) return;
    const tt = ov.querySelector("#d-ttype")?.value;
    if (tt!=="astro") { p.style.display="none"; return; }
    const ev  = ov.querySelector("#d-aev")?.value||"sunrise";
    const off = parseInt(ov.querySelector("#d-aoff")?.value)||0;
    const sun = this._hass?.states?.["sun.sun"];
    const _evAttrMap = {sunrise:"next_rising", sunset:"next_setting", dawn:"next_dawn", dusk:"next_dusk", noon:"next_noon", midnight:"next_midnight"};
    const raw = sun?.attributes?.[_evAttrMap[ev] || "next_rising"];
    if (!raw) { p.style.display="none"; return; }
    try {
      const dt=new Date(raw); dt.setMinutes(dt.getMinutes()+off);
      const ts=dt.toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"});
      const ds=dt.toLocaleDateString("de-DE",{weekday:"short",day:"2-digit",month:"2-digit"});
      const _evLabels = {sunrise:"☀️ Sonnenaufgang", sunset:"🌙 Sonnenuntergang", dawn:"🌅 Morgendämmerung", dusk:"🌆 Abenddämmerung", noon:"☀ Sonnenhöchststand", midnight:"🌑 Sonnentiefstand"};
      const evL = _evLabels[ev] || ev;
      const offS=off?` ${off>0?"+":""}${off} min`:"";
      p.innerHTML=`${evL}${offS} → <strong>${ts} Uhr</strong> <span style="opacity:.6">(${ds})</span>`;
      p.style.display="";
    } catch(e){p.style.display="none";}
  }

  _renderConds(ov) {
    const list = ov.querySelector("#d-conds");
    if (!list) return;
    list.innerHTML = "";

    ov._conds.forEach((c, i) => {
      const row = document.createElement("div");
      row.className = "zcond-row";
      const ctype = c.cond_type || "sensor";
      const isAstro     = ctype === "astro";
      const isState     = ctype === "state";
      const isSun       = ctype === "sun";
      const isDaterange = ctype === "daterange";
      const isSensor    = !isAstro && !isState && !isSun && !isDaterange;

      // Sensor-Wert (Zahl) – für Cover: current_position statt state
      const sState = (isSensor && c.sensor_id) ? this._hass?.states?.[c.sensor_id] : null;
      const isCoverEnt = sState?.attributes?.current_position !== undefined;
      const curRaw = isCoverEnt ? String(sState.attributes.current_position) : (sState?.state ?? null);
      const curNum = curRaw !== null ? parseFloat(curRaw) : null;
      const unit   = isCoverEnt ? "%" : (sState?.attributes?.unit_of_measurement || "");

      // Zustand (on/off)
      const stState = (isState && c.sensor_id) ? this._hass?.states?.[c.sensor_id] : null;

      // Sonne
      const sun = this._hass?.states?.["sun.sun"];
      const sunAttr = c.sun_attr || "above_horizon";

      let sunCurVal = null;
      if (isSun && sun) {
        if (sunAttr === "above_horizon") sunCurVal = sun.state === "above_horizon" ? 1 : 0;
        else if (sunAttr === "rising")   sunCurVal = sun.attributes.rising ? 1 : 0;
        else if (isNextSunAttr(sunAttr)) {
          // Minuten bis zum nächsten Ereignis
          const raw = sun.attributes[sunAttr];
          if (raw) {
            const diffMs = new Date(raw).getTime() - Date.now();
            sunCurVal = Math.round(diffMs / 60000); // in Minuten
          }
        }
        else sunCurVal = sun.attributes[sunAttr] ?? null;
      }

      // Status
      let sc = "unknown", ch = "?";
      if (isSensor && curNum !== null && !isNaN(curNum)) {
        const v = c.value, op = c.operator||">";
        const met = op===">"?curNum>v:op==="<"?curNum<v:op===">="?curNum>=v:op==="<="?curNum<=v:curNum===v;
        sc = met?"met":"unmet"; ch = met?"✓":"✗";
      } else if (isState && stState) {
        const wantOn = (c.state_val||"on") === "on";
        const isOn   = ["on","true","home","open"].includes(stState.state);
        const met    = wantOn ? isOn : !isOn;
        sc = met?"met":"unmet"; ch = met?"✓":"✗";
      } else if (isSun && sunCurVal !== null) {
        const v = parseFloat(c.value)??1, op = c.operator||"=";
        const isBool = sunAttr==="above_horizon"||sunAttr==="rising";
        const met = isBool
          ? sunCurVal === v
          : (op===">"?sunCurVal>v:op==="<"?sunCurVal<v:op===">="?sunCurVal>=v:op==="<="?sunCurVal<=v:sunCurVal===v);
        sc = met?"met":"unmet"; ch = met?"✓":"✗";
      } else if (isAstro && sun) {
        const sunUp = sun.state === "above_horizon";
        const met = c.astro_rel==="after"
          ? (c.astro_event==="sunset" ? !sunUp : sunUp)
          : (c.astro_event==="sunset" ?  sunUp : !sunUp);
        sc = met?"met":"unmet"; ch = met?"✓":"✗";
      } else if (isDaterange && (c.date_from || c.date_to)) {
        const events = this._kairos_events || [];
        const resolveMMDD = (name) => {
          if (!name) return null;
          const ev = events.find(e => e.name === name);
          const raw = ev?.date || name;
          const parts = raw.split("-");
          if (parts.length === 2) return raw;
          if (parts.length === 3) return `${parts[1]}-${parts[2]}`;
          return null;
        };
        const now2 = new Date();
        const todayMMDD = `${String(now2.getMonth()+1).padStart(2,"0")}-${String(now2.getDate()).padStart(2,"0")}`;
        const fromMMDD = resolveMMDD(c.date_from);
        const toMMDD2  = resolveMMDD(c.date_to);
        if (fromMMDD && toMMDD2) {
          const met = fromMMDD <= toMMDD2
            ? (todayMMDD >= fromMMDD && todayMMDD <= toMMDD2)
            : (todayMMDD >= fromMMDD || todayMMDD <= toMMDD2);
          sc = met?"met":"unmet"; ch = met?"✓":"✗";
        }
      }

      row.innerHTML = `
        <div class="zcond-top">
          <select class="zcond-type-sel" style="padding:5px 6px;border-radius:6px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);font-size:12px;flex-shrink:0">
            <option value="sensor"    ${isSensor   ?"selected":""}>Sensor (Zahl)</option>
            <option value="state"     ${isState    ?"selected":""}>Zustand (on/off)</option>
            <option value="sun"       ${isSun      ?"selected":""}>Sonne</option>
            <option value="astro"     ${isAstro    ?"selected":""}>Astronomisch</option>
            <option value="daterange" ${c.cond_type==="daterange"?"selected":""}>📅 Zeitraum</option>
          </select>
        </div>
        ${isAstro ? `
          <div class="zcond-bottom" style="grid-template-columns:auto 1fr auto 1fr">
            <span class="zcond-label">Ereignis:</span>
            <select class="castro-ev" style="padding:7px 6px;border-radius:6px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);font-size:13px">
              <option value="sunrise" ${(c.astro_event||"sunrise")==="sunrise"?"selected":""}>☀ Sonnenaufgang</option>
              <option value="sunset"  ${c.astro_event==="sunset"?"selected":""}>🌙 Sonnenuntergang</option>
              <option value="dawn"    ${c.astro_event==="dawn"?"selected":""}>🌅 Morgendämmerung</option>
              <option value="dusk"    ${c.astro_event==="dusk"?"selected":""}>🌆 Abenddämmerung</option>
            </select>
            <span class="zcond-label">Relation:</span>
            <select class="castro-rel" style="padding:7px 6px;border-radius:6px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);font-size:13px">
              <option value="before" ${(c.astro_rel||"before")==="before"?"selected":""}>vor</option>
              <option value="after"  ${c.astro_rel==="after"?"selected":""}>nach</option>
            </select>
          </div>
          <div class="zcond-bottom" style="grid-template-columns:auto 1fr auto">
            <span class="zcond-label">Offset (Min.):</span>
            <input type="number" class="castro-off" value="${c.astro_offset??0}" min="-180" max="180" step="5" style="padding:7px 8px;border-radius:6px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);font-size:13px;box-sizing:border-box">
            <span class="zcond-unit">min</span>
          </div>
          <div class="zcond-cur">Sonne: ${sun?.state==="above_horizon"?"über Horizont ☀":"unter Horizont 🌙"} · ${sun?.attributes?.elevation?.toFixed(1)??"-"}°</div>
        ` : isState ? `
          <div class="zcond-top" style="margin-top:4px">
            <div class="zcond-picker-wrap">
              <ha-entity-picker class="cpicker-state" allow-custom-entity style="display:block"></ha-entity-picker>
            </div>
          </div>
          ${stState ? `<div class="zcond-cur">Aktuell: ${stState.state}</div>` : ""}
          <div class="zcond-bottom" style="grid-template-columns:auto 1fr">
            <span class="zcond-label">Zustand:</span>
            <select class="cstate-val" style="padding:7px 6px;border-radius:6px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);font-size:13px">
              <option value="on"  ${(c.state_val||"on")==="on"?"selected":""}>an / offen / aktiv (on)</option>
              <option value="off" ${c.state_val==="off"?"selected":""}>aus / geschlossen / inaktiv (off)</option>
            </select>
          </div>
        ` : isSun ? `
          <div class="zcond-bottom" style="grid-template-columns:auto 1fr">
            <span class="zcond-label">Attribut:</span>
            <select class="csun-attr" style="padding:7px 6px;border-radius:6px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);font-size:13px">
              <option value="above_horizon" ${sunAttr==="above_horizon"?"selected":""}>Über Horizont (ja/nein)</option>
              <option value="elevation"     ${sunAttr==="elevation"?"selected":""}>Elevation – Höhenwinkel (°)</option>
              <option value="azimuth"       ${sunAttr==="azimuth"?"selected":""}>Azimuth – Himmelsrichtung (°)</option>
              <option value="rising"        ${sunAttr==="rising"?"selected":""}>Aufgehend (ja/nein)</option>
              <optgroup label="Minuten bis Ereignis">
              <option value="next_rising"   ${sunAttr==="next_rising"?"selected":""}>☀ bis Sonnenaufgang (min)</option>
              <option value="next_setting"  ${sunAttr==="next_setting"?"selected":""}>🌙 bis Sonnenuntergang (min)</option>
              <option value="next_dawn"     ${sunAttr==="next_dawn"?"selected":""}>🌅 bis Morgendämmerung (min)</option>
              <option value="next_dusk"     ${sunAttr==="next_dusk"?"selected":""}>🌆 bis Abenddämmerung (min)</option>
              <option value="next_noon"     ${sunAttr==="next_noon"?"selected":""}>☀ bis Sonnenhöchststand (min)</option>
              <option value="next_midnight" ${sunAttr==="next_midnight"?"selected":""}>🌑 bis Sonnentiefstand (min)</option>
              </optgroup>
            </select>
          </div>
          ${sunCurVal !== null ? `<div class="zcond-cur">Aktuell: ${
            sunAttr==="above_horizon" ? (sunCurVal?"über Horizont ☀":"unter Horizont 🌙") :
            sunAttr==="rising"        ? (sunCurVal?"aufgehend ↑":"untergehend ↓") :
            isNextSunAttr(sunAttr)      ? (sunCurVal<=0?"Ereignis überschritten":sunCurVal+" min") :
                                        sunCurVal.toFixed(1)+"°"
          }</div>` : ""}
          ${(sunAttr==="above_horizon"||sunAttr==="rising") && !isNextSunAttr(sunAttr) ? `
            <div class="zcond-bottom" style="grid-template-columns:auto 1fr">
              <span class="zcond-label">Soll sein:</span>
              <select class="csun-boolval" style="padding:7px 6px;border-radius:6px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);font-size:13px">
                <option value="1" ${(c.value??1)==1?"selected":""}>Ja (true)</option>
                <option value="0" ${(c.value??1)==0?"selected":""}>Nein (false)</option>
              </select>
            </div>
          ` : `
            <div class="zcond-bottom" style="display:flex;gap:6px;align-items:center">
              <span class="zcond-label">Wert:</span>
              <select class="cop zcond-op" style="padding:7px 6px;border-radius:6px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);font-size:13px;width:64px;flex-shrink:0">
                ${[">","<",">=","<=","="].map(op=>`<option${(c.operator||">")==op?" selected":""}>${op}</option>`).join("")}
              </select>
              <input type="number" class="cval zcond-val" value="${c.value??0}" step="0.1"
                style="padding:7px 8px;border-radius:6px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);font-size:13px;flex:1;min-width:0;box-sizing:border-box">
              <span class="zcond-unit">°</span>
            </div>
          `}
        ` : isDaterange ? `` : `
          <div class="zcond-top" style="margin-top:4px">
            <div class="zcond-picker-wrap">
              <ha-entity-picker class="cpicker" allow-custom-entity style="display:block"></ha-entity-picker>
            </div>
          </div>
          ${curRaw !== null ? `<div class="zcond-cur">Aktuell: ${curRaw}${unit?" "+unit:""}</div>` : ""}
          <div class="zcond-bottom" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
            <select class="cop zcond-op" style="padding:7px 6px;border-radius:6px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);font-size:13px;width:64px;flex-shrink:0">
              ${[">","<",">=","<=","="].map(op=>`<option${(c.operator||">")==op?" selected":""}>${op}</option>`).join("")}
            </select>
            <label style="display:flex;align-items:center;gap:4px;font-size:12px;color:var(--secondary-text-color);flex-shrink:0;cursor:pointer">
              <input type="checkbox" class="cuse-entity" ${c.compare_entity?"checked":""} style="width:15px;height:15px;cursor:pointer">
              Sensor
            </label>
            <input type="number" class="cval zcond-val" value="${c.value??0}" step="0.1"
              style="padding:7px 8px;border-radius:6px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);font-size:13px;flex:1;min-width:60px;box-sizing:border-box;display:${c.compare_entity?"none":"block"}">
            <span class="zcond-unit cval-unit" style="${c.compare_entity?"display:none":""}">${unit}</span>
          </div>
          <div class="cpicker-compare-wrap" style="display:${c.compare_entity?"block":"none"};margin-top:6px">
            <ha-entity-picker class="cpicker-compare" allow-custom-entity style="display:block"></ha-entity-picker>
          </div>
          ${c.compare_entity ? `<div class="zcond-cur" style="margin-top:4px">Vergleich: ${c.compare_entity} = ${this._hass?.states[c.compare_entity]?.state??"-"}${unit?" "+unit:""}</div>` : ""}
        `}
        ${c.cond_type==="daterange" ? `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:4px">
            <div>
              <label style="font-size:10px;color:var(--secondary-text-color);display:block;margin-bottom:3px">VON</label>
              <select class="cdr-from" style="width:100%;padding:7px 6px;border-radius:6px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);font-size:12px">
                <option value="">— wählen —</option>
                ${(this._kairos_events||[]).map(e=>`<option value="${e.name}"${c.date_from===e.name?" selected":""}>${e.name}</option>`).join("")}
                <option value="__custom__"${c.date_from&&!(this._kairos_events||[]).find(e=>e.name===c.date_from)?" selected":""}>Datum eingeben...</option>
              </select>
              <input type="text" class="cdr-from-custom" placeholder="MM-TT z.B. 05-01"
                style="margin-top:4px;width:100%;padding:6px;border-radius:6px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);font-size:12px;box-sizing:border-box;display:${c.date_from&&!(this._kairos_events||[]).find(e=>e.name===c.date_from)?"block":"none"}"
                value="${c.date_from&&!(this._kairos_events||[]).find(e=>e.name===c.date_from)?c.date_from:""}">
            </div>
            <div>
              <label style="font-size:10px;color:var(--secondary-text-color);display:block;margin-bottom:3px">BIS</label>
              <select class="cdr-to" style="width:100%;padding:7px 6px;border-radius:6px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);font-size:12px">
                <option value="">— wählen —</option>
                ${(this._kairos_events||[]).map(e=>`<option value="${e.name}"${c.date_to===e.name?" selected":""}>${e.name}</option>`).join("")}
                <option value="__custom__"${c.date_to&&!(this._kairos_events||[]).find(e=>e.name===c.date_to)?" selected":""}>Datum eingeben...</option>
              </select>
              <input type="text" class="cdr-to-custom" placeholder="MM-TT z.B. 09-30"
                style="margin-top:4px;width:100%;padding:6px;border-radius:6px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);font-size:12px;box-sizing:border-box;display:${c.date_to&&!(this._kairos_events||[]).find(e=>e.name===c.date_to)?"block":"none"}"
                value="${c.date_to&&!(this._kairos_events||[]).find(e=>e.name===c.date_to)?c.date_to:""}">
            </div>
          </div>
        ` : ""}
        <div style="display:flex;align-items:center;justify-content:space-between;margin-top:6px;padding-top:6px;border-top:1px solid var(--divider-color)">
          <div style="display:flex;align-items:center;gap:6px">
            <span class="zcond-status ${sc}">${ch}</span>
            <span style="font-size:11px;color:var(--secondary-text-color)">${sc==="met"?"Bedingung erfüllt":sc==="unmet"?"Nicht erfüllt":"Kein Wert"}</span>
          </div>
          <button type="button" class="zcond-del">Löschen</button>
        </div>
        `;

      // Typ-Wechsel
      row.querySelector(".zcond-type-sel")?.addEventListener("change", e => {
        const t = e.target.value;
        const prevLogicOp = ov._conds[i].logic_op || "and";
        if      (t==="astro")     ov._conds[i] = {cond_type:"astro",     logic_op:prevLogicOp, astro_event:"sunrise", astro_rel:"before", astro_offset:0};
        else if (t==="state")     ov._conds[i] = {cond_type:"state",     logic_op:prevLogicOp, sensor_id:"", state_val:"on"};
        else if (t==="sun")       ov._conds[i] = {cond_type:"sun",       logic_op:prevLogicOp, sun_attr:"above_horizon", operator:"=", value:1};
        else if (t==="daterange") ov._conds[i] = {cond_type:"daterange", logic_op:prevLogicOp, date_from:"", date_to:""};
        else                      ov._conds[i] = {cond_type:"sensor",    logic_op:prevLogicOp, sensor_id:"", operator:">", value:0};
        this._renderConds(ov);
      });

      if (isSensor) {
        const picker = row.querySelector(".cpicker");
        if (picker) {
          picker.hass = this._hass;
          picker.value = c.sensor_id || "";
          picker.addEventListener("value-changed", e => {
            ov._conds[i].sensor_id = e.detail.value; this._renderConds(ov);
          });
        }
        row.querySelector(".zcond-op")?.addEventListener("change", e => {
          ov._conds[i].operator = e.target.value; this._renderConds(ov);
        });
        // Sensor vs Sensor: Checkbox Toggle
        const useEntityCb = row.querySelector(".cuse-entity");
        const cvalWrap = row.querySelector(".cval-wrap");
        const cvalInput = row.querySelector(".cval");
        const cvalUnit = row.querySelector(".cval-unit");
        const compareWrap = row.querySelector(".cpicker-compare-wrap");
        useEntityCb?.addEventListener("change", e => {
          const useEnt = e.target.checked;
          if (cvalInput)  cvalInput.style.display  = useEnt ? "none" : "block";
          if (compareWrap) compareWrap.style.display = useEnt ? "block" : "none";
          if (cvalUnit)   cvalUnit.style.display    = useEnt ? "none" : "";
          if (!useEnt) { ov._conds[i].compare_entity = null; this._renderConds(ov); }
        });
        const comparePicker = row.querySelector(".cpicker-compare");
        if (comparePicker) {
          comparePicker.hass = this._hass;
          comparePicker.value = c.compare_entity || "";
          comparePicker.addEventListener("value-changed", e => {
            ov._conds[i].compare_entity = e.detail.value || null; this._renderConds(ov);
          });
        }
        const valIn = row.querySelector(".zcond-val");
        valIn?.addEventListener("input", e => {
          ov._conds[i].value = parseFloat(e.target.value)||0;
          const st2 = ov._conds[i].sensor_id ? this._hass?.states?.[ov._conds[i].sensor_id] : null;
          const isCov2 = st2?.attributes?.current_position !== undefined;
          const raw2 = isCov2 ? st2.attributes.current_position : (st2 ? parseFloat(st2.state) : null);
          const cn2 = raw2 !== null ? parseFloat(raw2) : null;
          const v2 = ov._conds[i].value, op2 = ov._conds[i].operator;
          let sc2="unknown",ch2="?";
          if (cn2!==null&&!isNaN(cn2)){
            const m=op2===">"?cn2>v2:op2==="<"?cn2<v2:op2===">="?cn2>=v2:op2==="<="?cn2<=v2:cn2===v2;
            sc2=m?"met":"unmet"; ch2=m?"✓":"✗";
          }
          const el=row.querySelector(".zcond-status");
          if(el){el.className="zcond-status "+sc2; el.textContent=ch2;}
        });
        valIn?.addEventListener("blur", () => {
          ov._conds[i].value = parseFloat(valIn.value)||0; this._renderConds(ov);
        });
      } else if (isState) {
        const picker = row.querySelector(".cpicker-state");
        if (picker) {
          picker.hass = this._hass;
          picker.value = c.sensor_id || "";
          picker.addEventListener("value-changed", e => {
            ov._conds[i].sensor_id = e.detail.value; this._renderConds(ov);
          });
        }
        row.querySelector(".cstate-val")?.addEventListener("change", e => {
          ov._conds[i].state_val = e.target.value; this._renderConds(ov);
        });
      } else if (isSun) {
        row.querySelector(".csun-attr")?.addEventListener("change", e => {
          ov._conds[i].sun_attr = e.target.value;
          ov._conds[i].value = (e.target.value==="above_horizon"||e.target.value==="rising") ? 1 : 0;
          this._renderConds(ov);
        });
        row.querySelector(".csun-boolval")?.addEventListener("change", e => {
          ov._conds[i].value = parseFloat(e.target.value); this._renderConds(ov);
        });
        row.querySelector(".zcond-op")?.addEventListener("change", e => {
          ov._conds[i].operator = e.target.value; this._renderConds(ov);
        });
        const valIn = row.querySelector(".zcond-val");
        valIn?.addEventListener("input", e => { ov._conds[i].value = parseFloat(e.target.value)||0; });
        valIn?.addEventListener("blur", () => this._renderConds(ov));
      } else if (c.cond_type === "daterange") {
        // Von-Dropdown
        const drFrom = row.querySelector(".cdr-from");
        const drFromCustom = row.querySelector(".cdr-from-custom");
        drFrom?.addEventListener("change", e => {
          if (e.target.value === "__custom__") {
            if (drFromCustom) drFromCustom.style.display = "block";
            ov._conds[i].date_from = drFromCustom?.value || "";
          } else {
            if (drFromCustom) drFromCustom.style.display = "none";
            ov._conds[i].date_from = e.target.value;
            this._renderConds(ov);
          }
        });
        drFromCustom?.addEventListener("blur", e => {
          ov._conds[i].date_from = e.target.value; this._renderConds(ov);
        });
        // Bis-Dropdown
        const drTo = row.querySelector(".cdr-to");
        const drToCustom = row.querySelector(".cdr-to-custom");
        drTo?.addEventListener("change", e => {
          if (e.target.value === "__custom__") {
            if (drToCustom) drToCustom.style.display = "block";
            ov._conds[i].date_to = drToCustom?.value || "";
          } else {
            if (drToCustom) drToCustom.style.display = "none";
            ov._conds[i].date_to = e.target.value;
            this._renderConds(ov);
          }
        });
        drToCustom?.addEventListener("blur", e => {
          ov._conds[i].date_to = e.target.value; this._renderConds(ov);
        });
      }

      row.querySelector(".zcond-del").addEventListener("click", () => {
        ov._conds.splice(i, 1); this._renderConds(ov);
      });

      list.appendChild(row);

      // AND/OR Separator nach jeder Bedingung außer der letzten
      if (i < ov._conds.length - 1) {
        const logicOp = ov._conds[i + 1].logic_op || "and";
        const sep = document.createElement("div");
        sep.className = "zcond-logic";
        sep.innerHTML = `
          <div class="zcond-logic-line"></div>
          <button type="button" class="zcond-logic-btn ${logicOp==="and"?"active":""}" data-op="and">UND</button>
          <button type="button" class="zcond-logic-btn ${logicOp==="or"?"active":""}" data-op="or">ODER</button>
          <div class="zcond-logic-line"></div>`;
        sep.querySelectorAll(".zcond-logic-btn").forEach(btn => {
          btn.addEventListener("click", () => {
            ov._conds[i + 1].logic_op = btn.dataset.op;
            this._renderConds(ov);
          });
        });
        list.appendChild(sep);
      }
    });
  }

  async _save(ov, existing) {
    const $ = id=>ov.querySelector(id);
    const name   = $("#d-name").value.trim();
    const ttype  = $("#d-ttype").value;
    const actVal = $("#d-action").value;
    const eid    = this._config?.entity_id||"";
    const etyp   = eid.split(".")[0];
    if (!name) {
      // Name-Vorschlag generieren
      const suggestion = _suggestName(
        ttype,
        $("#d-time")?.value,
        $("#d-aev")?.value,
        $("#d-aoff")?.value,
        actVal,
        {
          brightness_pct: parseInt($("#d-brival")?.value),
          position:       Math.min(100, Math.max(0, parseInt($("#d-posval")?.value) || 0)),
          temperature:    parseFloat($("#d-tempval")?.value),
        },
        // window_start / window_end
        $("#d-ws-type")?.value === "fixed"
          ? {time_type:"fixed", time:$("#d-ws-time")?.value}
          : {time_type:"astro", astro_event:$("#d-ws-aev")?.value},
        $("#d-we-type")?.value === "fixed"
          ? {time_type:"fixed", time:$("#d-we-time")?.value}
          : {time_type:"astro", astro_event:$("#d-we-aev")?.value},
      );
      // Kleines inline-Popup im Dialog
      const nameField = $("#d-name");
      if (nameField) {
        nameField.value = suggestion;
        nameField.focus();
        nameField.select();
        nameField.style.outline = "2px solid var(--primary-color)";
        nameField.style.animation = "none";
        setTimeout(() => nameField.style.outline = "", 2000);
        // Kleiner Hinweis-Text
        const hint = document.createElement("div");
        hint.style.cssText = "position:absolute;bottom:100%;left:0;right:0;padding:6px 10px;background:var(--primary-color);color:#fff;font-size:12px;border-radius:6px 6px 0 0;text-align:center";
        hint.textContent = "Vorschlag übernommen – bitte anpassen oder direkt Speichern";
        nameField.parentElement.style.position = "relative";
        nameField.parentElement.appendChild(hint);
        setTimeout(() => hint.remove(), 3000);
      }
      return;
    }
    if (!eid)   { alert("Keine Entität konfiguriert."); return; }
    const weekdays=[...ov.querySelectorAll(".zwd-btn")]
      .filter(b=>b.dataset.active==="1")
      .map(b=>b.dataset.wd);
    if (!weekdays.length) { alert("Mindestens einen Wochentag wählen."); return; }
    const st = ttype==="fixed"
      ? {time_type:"fixed",time:$("#d-time").value}
      : ttype==="astro"
      ? {time_type:"astro",astro_event:$("#d-aev").value,astro_offset:parseInt($("#d-aoff").value)||0}
      : {
          time_type:"window",
          window_start: $("#d-ws-type").value==="fixed"
            ? {time_type:"fixed",time:$("#d-ws-time").value}
            : {time_type:"astro",astro_event:$("#d-ws-aev").value,astro_offset:parseInt($("#d-ws-aoff").value)||0},
          window_end: $("#d-we-type").value==="fixed"
            ? {time_type:"fixed",time:$("#d-we-time").value}
            : {time_type:"astro",astro_event:$("#d-we-aev").value,astro_offset:parseInt($("#d-we-aoff").value)||0},
        };
    const svcData={};
    if (actVal==="cover.set_cover_position") svcData.position=Math.min(100,Math.max(0,parseInt($("#d-posval").value)||0));
    if (actVal==="climate.set_temperature")  svcData.temperature=parseFloat($("#d-tempval").value);
    if (actVal==="light.turn_on_brightness") svcData.brightness_pct=parseInt($("#d-brival").value);
    // Farbe speichern wenn aktiviert
    const colorUse = $("#d-color-use");
    const colorVal = $("#d-colorval");
    if (colorUse?.checked && colorVal?.value && (actVal==="light.turn_on"||actVal==="light.turn_on_brightness")) {
      const hex = colorVal.value.replace("#","");
      svcData.rgb_color = [
        parseInt(hex.substring(0,2),16),
        parseInt(hex.substring(2,4),16),
        parseInt(hex.substring(4,6),16),
      ];
    }
    // Farbtemperatur speichern wenn aktiviert
    const ctUse = $("#d-ct-use");
    const ctVal = $("#d-ctval");
    if (ctUse?.checked && ctVal?.value && (actVal==="light.turn_on"||actVal==="light.turn_on_brightness")) {
      svcData.color_temp_kelvin = parseInt(ctVal.value);
    }
    // Effekt speichern
    const effectVal = $("#d-effectval")?.value;
    if (effectVal && (actVal==="light.turn_on"||actVal==="light.turn_on_brightness")) {
      svcData.effect = effectVal;
    }
    // Twinkly Modus speichern
    const twinklyVal = $("#d-twinklyval")?.value;
    if (twinklyVal && (actVal==="light.turn_on"||actVal==="light.turn_on_brightness")) {
      svcData._twinkly_mode = twinklyVal;
      if (this._twinklySelectEntity) {
        svcData._twinkly_select_entity = this._twinklySelectEntity;
      }
    }
    if (actVal==="media_player.play_favorite") {
      svcData.favorite_name         = $("#d-favname").value.trim();
      svcData.media_content_id      = $("#d-favid").value.trim();
      svcData.media_content_type    = $("#d-favtype")?.value || "music";
      svcData.volume_level       = parseInt($("#d-volstart").value)||20;
      svcData.stop_after_minutes = parseInt($("#d-stopdur")?.value)||0;
      svcData.ungroup            = $("#d-ungroup")?.checked||false;
    }
    const conditions = (ov._conds||[]).map(c => {
      const logicOp = c.logic_op || "and";
      if (c.cond_type==="astro")
        return {cond_type:"astro", logic_op:logicOp, astro_event:c.astro_event||"sunrise",
                astro_rel:c.astro_rel||"before", astro_offset:parseInt(c.astro_offset)||0};
      if (c.cond_type==="state" && c.sensor_id)
        return {cond_type:"state", logic_op:logicOp, sensor_id:c.sensor_id, state_val:c.state_val||"on"};
      if (c.cond_type==="sun")
        return {cond_type:"sun", logic_op:logicOp, sun_attr:c.sun_attr||"above_horizon",
                operator:c.operator||"=", value:parseFloat(c.value)??1};
      if (c.cond_type==="daterange")
        return {cond_type:"daterange", logic_op:logicOp, date_from:c.date_from||"", date_to:c.date_to||""};
      if (c.sensor_id)
        return {cond_type:"sensor", logic_op:logicOp, sensor_id:c.sensor_id,
                operator:c.operator||">", value:parseFloat(c.value)||0};
      return null;
    }).filter(Boolean);
    const comment       = $("#d-comment")?.value.trim() || "";
    const disabledUntil = $("#d-disabled-until")?.value || null;
    const blockSensor   = this._config?.block_sensor || null;
    const blockState    = this._config?.block_state || "on";
    const payload={name,entity_id:eid,entity_type:etyp,enabled:existing?.enabled??true,
      comment, disabled_until:disabledUntil,
      block_sensor:blockSensor, block_state:blockState,
      weekdays,schedule_time:st,action:{service:resolveService(actVal),entity_id:eid,service_data:svcData},conditions};
    try {
      if (existing?.id) await this._hass.callWS({type:WS.UPDATE_SCHEDULE,schedule_id:existing.id,...payload});
      else              await this._hass.callWS({type:WS.CREATE_SCHEDULE,...payload});
      ov.remove(); await this._load();
    } catch(e) { console.error("[Kairos] Speichern:",e); alert("Fehler: "+(e.message||JSON.stringify(e))); }
  }

  getCardSize() { return Math.max(2,Math.ceil(this._schedules.length*0.8)+2); }
  static getConfigElement() { return document.createElement("kairos-card-editor"); }
  static getStubConfig()    { return {entity_id:""}; }
}

// ─── Karten-Editor ────────────────────────────────
class KairosCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({mode:"open"});
    this._config = {};
    this._hass = null;
    this._rendered = false;
  }
  set hass(h) {
    this._hass = h;
    ["#zt-ep","#zt-bp"].forEach(id => {
      const el = this.shadowRoot.querySelector(id);
      if (el) el.hass = h;
    });
  }
  setConfig(config) {
    this._config = config || {};
    if (!this._rendered) {
      this._render();
      this._rendered = true;
    } else {
      this._updateValues();
    }
  }
  _fire(key, val) {
    const cfg = {...this._config};
    if (val === "" || val === null || val === undefined) {
      delete cfg[key];
    } else {
      cfg[key] = val;
    }
    this._config = cfg;
    this.dispatchEvent(new CustomEvent("config-changed",
      {detail:{config:cfg}, bubbles:true, composed:true}));
  }
  _updateValues() {
    // Nur Werte aktualisieren ohne DOM neu aufzubauen — kein Fokusverlust
    const cfg = this._config;
    const sr = this.shadowRoot;
    const ep = sr.querySelector("#zt-ep"); if (ep && ep.value !== (cfg.entity_id||"")) ep.value = cfg.entity_id||"";
    const bp = sr.querySelector("#zt-bp"); if (bp && bp.value !== (cfg.block_sensor||"")) bp.value = cfg.block_sensor||"";
    const ti = sr.querySelector("#zt-title"); if (ti && document.activeElement !== ti) ti.value = cfg.title||"";
    const slt = sr.querySelector("#zt-slt"); if (slt) slt.checked = cfg.show_last_triggered!==false;
    const bs = sr.querySelector("#zt-bs"); if (bs) bs.value = cfg.block_state||"on";
    const con = sr.querySelector("#zt-col-on"); if (con) con.value = cfg.toggle_color_on||"#27ae60";
    const coff = sr.querySelector("#zt-col-off"); if (coff) coff.value = cfg.toggle_color_off||"#c0392b";
  }
  _render() {
    const cfg = this._config;
    this.shadowRoot.innerHTML = `
      <style>
        :host{display:block}
        .ed{padding:12px;display:flex;flex-direction:column;gap:12px}
        label{font-size:11px;color:var(--secondary-text-color);display:block;margin-bottom:4px}
        input[type=text]{width:100%;padding:8px;border-radius:6px;border:1px solid var(--divider-color);
          background:var(--secondary-background-color);color:var(--primary-text-color);
          font-size:13px;box-sizing:border-box}
        .colors{display:grid;grid-template-columns:1fr 1fr;gap:8px}
        input[type=color]{width:100%;height:36px;border:none;border-radius:6px;cursor:pointer;margin-top:4px}
        .title-row{font-size:13px;font-weight:500;color:var(--primary-text-color)}
        ha-entity-picker{display:block}
        .row{display:flex;align-items:center;justify-content:space-between;gap:10px}
        .hint{font-size:11px;color:var(--secondary-text-color);margin-top:2px}
        .ztgl{position:relative;display:inline-block;width:34px;height:19px;flex-shrink:0}
        .ztgl input{opacity:0;width:0;height:0;position:absolute}
        .ztgl-s{position:absolute;inset:0;background:var(--disabled-text-color);border-radius:99px;cursor:pointer;transition:.2s}
        .ztgl input:checked~.ztgl-s{background:var(--primary-color)}
        .ztgl-s:before{content:"";position:absolute;height:14px;width:14px;left:2.5px;bottom:2.5px;background:#fff;border-radius:50%;transition:.2s}
        .ztgl input:checked~.ztgl-s:before{transform:translateX(15px)}
      </style>
      <div class="ed">
        <div class="title-row">Kairos Karte</div>
        <div>
          <label>Entität</label>
          <ha-entity-picker id="zt-ep" allow-custom-entity></ha-entity-picker>
        </div>
        <div>
          <label>Titel (optional)</label>
          <input id="zt-title" type="text" value="${cfg.title||""}" placeholder="Standard: Friendly Name">
        </div>
        <div class="row">
          <div>
            <div style="font-size:12px;font-weight:500;color:var(--primary-text-color)">Letzte Ausführung anzeigen</div>
            <div class="hint">Wann das Programm zuletzt lief</div>
          </div>
          <label class="ztgl">
            <input id="zt-slt" type="checkbox" ${cfg.show_last_triggered!==false?"checked":""}><span class="ztgl-s"></span>
          </label>
        </div>
        <div class="colors">
          <div>
            <label>Toggle Aktiv</label>
            <input type="color" id="zt-col-on" value="${cfg.toggle_color_on||"#27ae60"}">
          </div>
          <div>
            <label>Toggle Inaktiv</label>
            <input type="color" id="zt-col-off" value="${cfg.toggle_color_off||"#c0392b"}">
          </div>
        </div>
        ${(cfg.entity_id||"").startsWith("cover.") ? `
        <div>
          <label>Cover-Sperre – Sicherheitskontakt (optional)</label>
          <ha-entity-picker id="zt-bp" allow-custom-entity></ha-entity-picker>
          <div class="hint">Runterfahren gesperrt wenn Sensor aktiv</div>
        </div>
        <div>
          <label>Sperren wenn Status</label>
          <select id="zt-bs" style="width:100%;padding:8px;border-radius:6px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);font-size:13px">
            <option value="on"  ${(cfg.block_state||"on")==="on" ?"selected":""}>on (offen / aktiv)</option>
            <option value="off" ${cfg.block_state==="off"        ?"selected":""}>off (geschlossen / inaktiv)</option>
          </select>
        </div>` : ""}
      </div>`;

    const ep = this.shadowRoot.querySelector("#zt-ep");
    const bp = this.shadowRoot.querySelector("#zt-bp");
    if (ep) { ep.hass = this._hass; ep.value = cfg.entity_id || ""; }
    if (bp) { bp.hass = this._hass; bp.value = cfg.block_sensor || ""; }

    ep?.addEventListener("value-changed", e => this._fire("entity_id", e.detail.value));
    bp?.addEventListener("value-changed", e => this._fire("block_sensor", e.detail.value));
    this.shadowRoot.querySelector("#zt-title") ?.addEventListener("input",  e => this._fire("title", e.target.value));
    this.shadowRoot.querySelector("#zt-col-on")?.addEventListener("input",  e => this._fire("toggle_color_on", e.target.value));
    this.shadowRoot.querySelector("#zt-col-off")?.addEventListener("input", e => this._fire("toggle_color_off", e.target.value));
    this.shadowRoot.querySelector("#zt-slt")   ?.addEventListener("change", e => this._fire("show_last_triggered", e.target.checked));
    this.shadowRoot.querySelector("#zt-bs")    ?.addEventListener("change", e => this._fire("block_state", e.target.value));
  }
}

// ─── Übersichts-Card ─────────────────────────────
class KairosOverviewCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({mode:"open"});
    this._schedules=[];
    this._hass=null;
    this._config=null;
    this._unsub=null;
    this._initialized=false;
    this._expanded={};
  }

  set hass(hass) {
    const prevConn = this._hass?.connection;
    this._hass=hass;
    if (!this._initialized) {
      this._initialized=true;
      this._setup();
      this._load();
      this._subscribe();
    } else if (hass.connection !== prevConn) {
      if (this._unsub) { this._unsub(); this._unsub=null; }
      this._subscribe();
      this._load();
    }
  }

  setConfig(c) { this._config=c||{}; }
  disconnectedCallback() { if(this._unsub){this._unsub();this._unsub=null;} }

  _setup() {
    const style = document.createElement("style");
    style.textContent = OV_STYLES;
    this.shadowRoot.appendChild(style);
    this._card=document.createElement("ha-card");
    this.shadowRoot.appendChild(this._card);
  }

  _subscribe() {
    const reload = () => setTimeout(() => this._load(), 500);
    const unsubs = [];
    [`${DOMAIN}_schedule_changed`, `${DOMAIN}_skipped`, `${DOMAIN}_triggered`, `${DOMAIN}_scheduled`].forEach(evt => {
      this._hass?.connection?.subscribeEvents(reload, evt)
        .then(u => unsubs.push(u));
    });
    this._unsub = () => unsubs.forEach(u => u?.());
  }

  async _load() {
    try {
      const r=await this._hass.callWS({type:WS.GET_SCHEDULES});
      let schedules = r.schedules||[];
      const types = this._config?.entity_types;
      if (Array.isArray(types) && types.length > 0) {
        schedules = schedules.filter(s => types.includes(s.entity_type));
      }
      this._schedules = schedules;
      // Events für die Anzeige von Datumsbedingungen (einmalig laden)
      if (!this._kairos_events) {
        try {
          const evRes = await this._hass.callWS({ type: WS.GET_EVENTS });
          this._kairos_events = evRes?.events || [];
        } catch(e) { this._kairos_events = []; }
      }
      this._render();
    } catch(e){console.error("[Kairos Übersicht]",e);}
  }

  _sortedByTime(list) {
    const sun=this._hass?.states?.["sun.sun"];
    return list.map(s=>{
      const st=s.schedule_time;
      let key="99:99";
      if(st?.time_type==="fixed"&&st.time) key=st.time;
      else if(st?.time_type==="window") {
        // Nach Fenster-Start-Zeit sortieren
        const ws=st.window_start;
        if(ws?.time_type==="fixed"&&ws.time) key=ws.time;
        else if(ws?.time_type==="astro"&&sun){
          const _sortEvMap={sunrise:"next_rising",sunset:"next_setting",dawn:"next_dawn",dusk:"next_dusk",noon:"next_noon",midnight:"next_midnight"};
          const raw=sun.attributes[_sortEvMap[ws.astro_event]||"next_rising"];
          if(raw){try{const dt=new Date(raw);dt.setMinutes(dt.getMinutes()+(ws.astro_offset||0));key=`${dt.getHours().toString().padStart(2,"0")}:${dt.getMinutes().toString().padStart(2,"0")}`;}catch(e){}}
        }
      }
      else if(st?.time_type==="astro"&&sun){
        const _sortEvMap={sunrise:"next_rising",sunset:"next_setting",dawn:"next_dawn",dusk:"next_dusk",noon:"next_noon",midnight:"next_midnight"};
        const raw=sun.attributes[_sortEvMap[st.astro_event]||"next_rising"];
        if(raw){
          try{
            const dt=new Date(raw); dt.setMinutes(dt.getMinutes()+(st.astro_offset||0));
            key=`${dt.getHours().toString().padStart(2,"0")}:${dt.getMinutes().toString().padStart(2,"0")}`;
          }catch(e){}
        }
      }
      return {...s,_key:key};
    }).sort((a,b)=>a._key.localeCompare(b._key));
  }

  async _deleteGroup(eid) {
    const grpSchedules=this._schedules.filter(s=>s.entity_id===eid);
    const eName=this._hass.states[eid]?.attributes?.friendly_name||eid;
    if (!confirm(`Alle ${grpSchedules.length} Zeitprogramme für "${eName}" löschen?`)) return;
    for (const s of grpSchedules)
      await this._hass.callWS({type:WS.DELETE_SCHEDULE,schedule_id:s.id});
    await this._load();
  }

  _render() {
    if (!this._card) return;
    const title   = this._config?.title||"Kairos – Übersicht";
    const grouped = this._config?.grouped !== false; // default: gruppiert
    const showEnt = this._config?.show_entity_name === true;
    const total   = this._schedules.length;
    const active  = this._schedules.filter(s=>s.enabled).length;

    let content = "";

    if (grouped) {
      // Nach Entität gruppiert
      const groups={};
      for (const s of this._schedules) {
        if(!groups[s.entity_id]) groups[s.entity_id]=[];
        groups[s.entity_id].push(s);
      }
      if (Object.keys(groups).length===0) {
        content=`<div class="zempty">Keine Zeitprogramme vorhanden</div>`;
      } else {
        content=Object.entries(groups).map(([eid,list])=>{
          const eState =this._hass.states[eid];
          const eName  =eState?.attributes?.friendly_name||eid;
          const etyp   =eid.split(".")[0];
          const col    =ICON_COLORS[etyp]||"var(--secondary-text-color)";
          const icon   =ENTITY_TYPE_ICONS[etyp]||"mdi:clock-outline";
          const exp    =this._expanded[eid]!==false;
          const actCnt =list.filter(s=>s.enabled).length;
          const sorted =this._sortedByTime(list);

          const rows=exp?sorted.map(s=>{
            const pills=WEEKDAYS.map((k,i)=>`<span class="zpill ${s.weekdays?.includes(k)?"on":""}">${WD_LABELS[i]}</span>`).join("");
            return `<div class="zov-row ${s.enabled?"":"disabled"}">
              ${timeHTML(s,this._hass)}
              <div class="zov-info">
                <div class="zov-name">${s.name}</div>
                <div class="zov-sub">${fmtActionLabel(s.action?.service,s.action?.service_data)}</div>
                <div class="zpills">${pills}</div>
                ${condBadgesHTML(s.conditions,this._hass,this._kairos_events)}
              </div>
              <label class="ztgl lg" title="${s.enabled?"Deaktivieren":"Aktivieren"}">
                <input type="checkbox" ${s.enabled?"checked":""} data-action="toggle" data-id="${s.id}">
                <span class="ztgl-s"></span>
              </label>
            </div>`;
          }).join("") : "";

          return `<div class="zov-group">
            <div class="zov-grp-hdr" data-expand="${eid}">
              <div class="zdev-icon ${etyp}" style="width:32px;height:32px;color:${col};cursor:pointer" data-action="more-info" data-eid="${eid}" title="Entität anzeigen">
                <ha-icon icon="${icon}" style="--mdc-icon-size:18px"></ha-icon>
              </div>
              <div style="flex:1;min-width:0">
                <div class="zov-grp-name">${eName}</div>
                ${showEnt?`<div class="zov-grp-eid">${eid}</div>`:""}
              </div>
              <div class="zov-grp-meta">${actCnt}/${list.length} aktiv</div>
              <button class="zov-grp-del" data-action="delete-group" data-eid="${eid}" title="Alle Zeitprogramme dieser Entität löschen">
                <ha-icon icon="mdi:trash-can-outline" style="--mdc-icon-size:16px"></ha-icon>
              </button>
              <ha-icon icon="${exp?"mdi:chevron-up":"mdi:chevron-down"}"
                style="--mdc-icon-size:18px;color:var(--secondary-text-color)"></ha-icon>
            </div>
            ${rows}
          </div>`;
        }).join("");
      }
    } else {
      // Flat – nach Uhrzeit sortiert
      const sorted=this._sortedByTime(this._schedules);
      if (sorted.length===0) {
        content=`<div class="zempty">Keine Zeitprogramme vorhanden</div>`;
      } else {
        content=sorted.map(s=>{
          const etyp =s.entity_id?.split(".")[0]||"default";
          const est  =this._hass.states[s.entity_id];
          const eName=est?.attributes?.friendly_name||s.entity_id;
          const icon =ENTITY_TYPE_ICONS[etyp]||"mdi:clock-outline";
          const pills=WEEKDAYS.map((k,i)=>`<span class="zpill ${s.weekdays?.includes(k)?"on":""}">${WD_LABELS[i]}</span>`).join("");
          return `<div class="zflat-row ${s.enabled?"":"disabled"}">
            ${timeHTML(s,this._hass)}
            <div class="zdev-icon ${etyp}" style="width:28px;height:28px;color:${ICON_COLORS[etyp]||"var(--secondary-text-color)"}">
              <ha-icon icon="${icon}" style="--mdc-icon-size:16px"></ha-icon>
            </div>
            <div class="zflat-info">
              <div class="zflat-name">${s.name}</div>
              <div class="zflat-ent">${eName}${showEnt?` · ${s.entity_id}`:""}</div>
              <div class="zpills">${pills}</div>
              ${condBadgesHTML(s.conditions,this._hass,this._kairos_events)}
            </div>
            <label class="ztgl lg">
              <input type="checkbox" ${s.enabled?"checked":""} data-action="toggle" data-id="${s.id}">
              <span class="ztgl-s"></span>
            </label>
          </div>`;
        }).join("");
      }
    }

    const types = this._config?.entity_types;
    const singleType = Array.isArray(types) && types.length === 1 ? types[0] : null;
    const hdrCol = singleType ? (ICON_COLORS[singleType]||"var(--primary-color)") : "var(--primary-color)";
    const hdrIcon = singleType ? (ENTITY_TYPE_ICONS[singleType]||"mdi:clock-multiple") : "mdi:clock-multiple";
    const hdrCls = singleType || "default";

    this._card.innerHTML=`
      <div class="zov">
        <div class="zov-hdr">
          <div class="zdev-icon ${hdrCls}" style="width:36px;height:36px;color:${hdrCol}">
            <ha-icon icon="${hdrIcon}" style="--mdc-icon-size:20px"></ha-icon>
          </div>
          <div style="flex:1">
            <div class="zov-title">${title}</div>
            <div class="zov-sub">${total} Zeitprogramm${total!==1?"e":""} · ${active} aktiv</div>
          </div>
          ${grouped ? `
          <button class="zov-expbtn" id="zov-expand-btn" title="Alle auf-/zuklappen">
            ${Object.values(this._expanded).some(v=>v!==false) ? "Alle ↑" : "Alle ↓"}
          </button>` : ""}
          <button class="zov-refresh" id="zov-refresh-btn" title="Aktualisieren">
            <ha-icon icon="mdi:refresh" style="--mdc-icon-size:20px"></ha-icon>
          </button>
        </div>
        <div class="zov-list">${content}</div>
      </div>`;

    // Refresh-Button
    const refreshBtn = this._card.querySelector("#zov-refresh-btn");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", async () => {
        const icon = refreshBtn.querySelector("ha-icon");
        if (icon) icon.style.animation = "spin .6s linear";
        await this._load();
        if (icon) setTimeout(() => icon.style.animation = "", 650);
      });
    }
    const expandBtn = this._card.querySelector("#zov-expand-btn");
    if (expandBtn) {
      expandBtn.addEventListener("click", () => {
        const groups = [...new Set(this._schedules.map(s => s.entity_id))];
        // Wenn _expanded leer ist, gelten alle als offen (Standard) → also zuklappen
        const anyOpen = Object.keys(this._expanded).length === 0
          ? true
          : Object.values(this._expanded).some(v => v !== false);
        groups.forEach(eid => { this._expanded[eid] = !anyOpen; });
        this._render();
      });
    }

    // Events
    this._card.querySelectorAll("[data-expand]").forEach(el=>{
      el.addEventListener("click", e=>{
        if (e.target.closest("[data-action='delete-group']")) return;
        if (e.target.closest("[data-action='more-info']")) {
          const eid2 = e.target.closest("[data-action='more-info']").dataset.eid;
          if (eid2) this.dispatchEvent(new CustomEvent("hass-more-info",
            {detail:{entityId:eid2}, bubbles:true, composed:true}));
          return;
        }
        const eid=el.dataset.expand;
        this._expanded[eid]=!(this._expanded[eid]!==false);
        this._render();
      });
    });
    this._card.querySelectorAll("[data-action='delete-group']").forEach(btn=>{
      btn.addEventListener("click", e=>{ e.stopPropagation(); this._deleteGroup(btn.dataset.eid); });
    });
    // Toggle
    this._card.querySelectorAll(".ztgl input").forEach(cb=>{
      cb.addEventListener("change",()=>{
        const id=cb.dataset.id;
        if (!id) return;
        const en=cb.checked;
        this._hass.callWS({type:en?WS.ENABLE_SCHEDULE:WS.DISABLE_SCHEDULE,schedule_id:id})
          .then(()=>this._load());
      });
    });
  }

  getCardSize() { return Math.max(3,Math.ceil(this._schedules.length*0.6)+2); }
  static getStubConfig() { return {grouped:true}; }
}

// ─── Registrierung ────────────────────────────────
// Die Integration lädt die Karte selbst. Ist sie zusätzlich noch als
// Dashboard-Ressource eingetragen (ältere Installationen), wird sie zweimal
// geladen – dann nur beim ersten Mal registrieren statt einen Fehler zu werfen.
if (!customElements.get("kairos-card")) {
  customElements.define("kairos-card",          KairosCard);
  customElements.define("kairos-card-editor",   KairosCardEditor);
  customElements.define("kairos-overview-card", KairosOverviewCard);

  window.customCards = window.customCards || [];
  window.customCards.push({
    type:"kairos-card", name:"Kairos",
    description:"Zeitprogramme für Licht, Jalousien, Schalter und mehr",
    configElement:"kairos-card-editor", preview:false,
  });
  window.customCards.push({
    type:"kairos-overview-card", name:"Kairos Übersicht",
    description:"Alle Zeitprogramme nach Uhrzeit sortiert – gruppiert oder flach",
    preview:false,
  });
}

console.info("%c Kairos Card %c v2.13.17 ",
  "background:#1a73e8;color:#fff;padding:2px 6px;border-radius:4px 0 0 4px",
  "background:#444;color:#fff;padding:2px 6px;border-radius:0 4px 4px 0");
