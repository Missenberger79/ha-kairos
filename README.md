<picture>
  <source media="(prefers-color-scheme: dark)" srcset="custom_components/kairos/brand/dark_logo@2x.png">
  <img alt="Kairos" src="custom_components/kairos/brand/logo@2x.png" height="96">
</picture>

**Zeitprogramme für Home Assistant – zur richtigen Zeit, unter den richtigen Bedingungen.**

Kairos schaltet Licht, Rollläden, Schalter, Heizung, Szenen und Mediaplayer nach Uhrzeit, Sonnenstand oder innerhalb eines Zeitfensters. Jedes Zeitprogramm kann an Wochentage, Sensorwerte, Zustände und Zeiträume im Jahr gebunden werden. Bedient wird alles über eine eigene Dashboard-Karte, ohne YAML.

> Kairos (καιρός) ist im Griechischen der *richtige Augenblick* – im Gegensatz zu Chronos, der bloß ablaufenden Zeit.

## Funktionen

**Auslöser**
- **Feste Uhrzeit**, z. B. 06:30
- **Astro-Ereignis** mit Versatz in Minuten: Sonnenaufgang, Sonnenuntergang, Morgen- und Abenddämmerung, Sonnenhöchst- und -tiefststand. Die Zeiten werden für jeden Tag aus dem Standort in Home Assistant berechnet.
- **Zeitfenster**: Start und Ende als Uhrzeit oder Astro-Ereignis. Kairos löst einmal pro Tag aus, sobald innerhalb des Fensters alle Bedingungen erfüllt sind – etwa „Rollläden zu, sobald es zwischen 17 Uhr und Sonnenuntergang dunkel wird“.

**Bedingungen** (mit UND/ODER verknüpfbar)
- Sensorwert größer, kleiner oder gleich einem festen Wert oder einem anderen Sensor
- Zustand einer Entität (an/aus)
- Sonnenstand (über/unter dem Horizont, Höhe, Azimut)
- Vor oder nach einem Astro-Ereignis
- Zeitraum im Jahr, z. B. „1. Advent bis Heilige Drei Könige“ oder „01.11. bis 28.02.“

**Weitere Optionen**
- Wochentage pro Zeitprogramm
- Pausieren bis zu einem Datum, danach automatisch wieder aktiv
- Sperrkontakt für Rollläden: Ist z. B. die Terrassentür offen, fährt der Rollladen nicht zu
- Mediaplayer: Lautstärke vor dem Abspielen setzen, automatisch nach X Minuten stoppen
- Zeitprogramm sofort testweise auslösen
- Jedes übersprungene Zeitprogramm vermerkt den Grund, sichtbar in der Karte

## Voraussetzungen

- Home Assistant **2024.7** oder neuer
- Für das Kairos-Icon in der Integrationsliste: Home Assistant **2026.3** oder neuer. Ältere Versionen zeigen ein Platzhalter-Icon, alles andere funktioniert.
- Für Astro-Zeiten muss in Home Assistant ein Standort eingestellt sein (*Einstellungen → System → Allgemein*).

## Installation

Die Dashboard-Karte ist in der Integration enthalten und wird automatisch geladen. Ein Eintrag unter *Dashboards → Ressourcen* ist nicht nötig.

### Über HACS (empfohlen)

1. HACS öffnen → ⋮ → *Benutzerdefinierte Repositories*.
2. Repository `https://github.com/Missenberger79/ha-kairos` mit Typ *Integration* hinzufügen.
3. **Kairos** in HACS suchen und herunterladen.
4. Home Assistant neu starten.

### Von Hand

1. Den Ordner `custom_components/kairos/` aus diesem Repository nach `config/custom_components/kairos/` kopieren:
   ```
   config/
   └── custom_components/
       └── kairos/
           ├── __init__.py
           ├── manifest.json
           ├── brand/
           ├── frontend/
           └── …
   ```
2. Home Assistant neu starten.

### Umstieg von einer älteren Installation

Frühere Versionen mussten die Karte von Hand als Ressource `/local/kairos/kairos-card.js` eintragen. Diesen Eintrag unter *Einstellungen → Dashboards → ⋮ → Ressourcen* löschen und die alte Datei aus `config/www/kairos/` entfernen. Sonst lädt der Browser die alte Karte statt der aktuellen.

## Einrichtung

1. *Einstellungen → Geräte & Dienste → Integration hinzufügen* → **Kairos** suchen.
2. Bestätigen. Es gibt nichts einzustellen; Kairos kann nur einmal eingerichtet werden.
3. Ein Dashboard bearbeiten → *Karte hinzufügen* → **Kairos** oder **Kairos Übersicht** wählen.

### Die Karten

| Karte | Zweck |
|---|---|
| `custom:kairos-card` | Zeitprogramme anlegen und bearbeiten. Mit `entity_id` zeigt sie nur die Programme dieser einen Entität – praktisch direkt neben dem Licht oder Rollladen. |
| `custom:kairos-overview-card` | Alle Zeitprogramme nach Uhrzeit sortiert, gruppiert (`grouped: true`) oder als flache Liste. |

```yaml
type: custom:kairos-card
entity_id: cover.wohnzimmer
```

Anlegen, Ändern, Löschen und Sofort-Auslösen dürfen nur **Administratoren**. Ein Zeitprogramm kann jeden beliebigen Dienst aufrufen, deshalb ist das bewusst so. Pausieren und Fortsetzen geht für alle Benutzer.

### Eigene Zeiträume (optional)

Für die Bedingung „Zeitraum im Jahr“ kennt Kairos bereits: 1. Advent, Heiligabend, 1. und 2. Weihnachtstag, Heilige Drei Könige, Beginn von Sommer- und Winterzeit. Eigene Termine kommen in die `configuration.yaml`:

```yaml
kairos:
  events:
    - name: Geburtstag Oma
      date: "05-14"            # MM-TT, jedes Jahr
    - name: Sommerferien
      date_range:
        from: "2027-07-29"     # JJJJ-MM-TT, einmalig
        to: "2027-09-08"
```

Danach Home Assistant neu starten. Die Einträge erscheinen in der Karte bei der Zeitraum-Bedingung.

## Kairos in Automationen verwenden

Kairos sendet Ereignisse, auf die Automationen reagieren können:

| Ereignis | Wann | Daten |
|---|---|---|
| `kairos_triggered` | Zeitprogramm wurde ausgeführt | `schedule_id`, `schedule_name`, `entity_id`, `timestamp` |
| `kairos_skipped` | Zeitprogramm wurde übersprungen | `schedule_id`, `schedule_name`, `reason` |
| `kairos_scheduled` | nächste Ausführung wurde geplant | `schedule_id`, `schedule_name`, `next_trigger` |
| `kairos_schedule_changed` | Zeitprogramm angelegt, geändert oder gelöscht | `schedule_id`, `action` |

Beispiel – Benachrichtigung, wenn der Rollladen wegen offener Tür nicht zugefahren ist:

```yaml
triggers:
  - trigger: event
    event_type: kairos_skipped
actions:
  - action: notify.mobile_app_handy
    data:
      message: "{{ trigger.event.data.schedule_name }}: {{ trigger.event.data.reason }}"
```

## Fehlersuche

- **Diagnose herunterladen:** *Einstellungen → Geräte & Dienste → Kairos → ⋮ → Diagnose herunterladen*. Die Datei enthält alle Zeitprogramme mit nächster Ausführung und letztem Grund fürs Überspringen.
- **Ausführliches Log:** in der `configuration.yaml`
  ```yaml
  logger:
    logs:
      custom_components.kairos: debug
  ```
- **Karte bleibt leer:** Meist ist die Integration nicht eingerichtet oder konnte nicht starten (die Browser-Konsole meldet dann `not_loaded`). Unter *Einstellungen → System → Protokolle* nach `kairos` suchen.
- **Karte fehlt in der Auswahl:** Prüfen, ob Kairos eingerichtet ist, und den Browser-Cache leeren bzw. die Companion-App neu laden. Bei älteren Installationen auch den Abschnitt *Umstieg* oben beachten.

## Bekannte Einschränkungen

- Pro Zeitprogramm eine Aktion auf eine Entität. Für mehrere Geräte eine Gruppe, Szene oder ein Skript als Ziel verwenden.
- Ein Zeitfenster löst höchstens einmal pro Tag aus.
- In sehr nördlichen Breiten gibt es im Sommer keine Dämmerung im astronomischen Sinn. Zeitprogramme mit diesem Ereignis werden an solchen Tagen übersprungen.

## Entfernen

1. Kairos-Karten aus allen Dashboards entfernen.
2. *Einstellungen → Geräte & Dienste → Kairos → ⋮ → Löschen*. **Dabei werden alle Zeitprogramme gelöscht.** Wer sie behalten will, lädt vorher die Diagnose herunter.
3. Falls vorhanden, den Abschnitt `kairos:` aus der `configuration.yaml` entfernen.
4. Über HACS installiert: in HACS bei Kairos ⋮ → *Entfernen*. Von Hand installiert: den Ordner `config/custom_components/kairos/` löschen.
5. Home Assistant neu starten.

## Entwicklung

Die Tests laufen bei jedem Push über GitHub Actions. Lokal (Linux oder WSL, Python 3.13):

```bash
pip install -r requirements_test.txt
pytest -v
```

Zusätzlich prüfen GitHub Actions die Integration mit `hassfest` (offizielle Prüfung von Home Assistant) und der HACS-Validierung.

## Lizenz

[MIT](LICENSE)

## Quality Scale

Der Stand gegenüber der [Integration Quality Scale](https://developers.home-assistant.io/docs/core/integration-quality-scale/) steht in [`quality_scale.yaml`](custom_components/kairos/quality_scale.yaml).
