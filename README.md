# Form bis April

Rouvens Ernährungs- und Trainings-App (eine HTML-Datei plus kleiner PHP-Server), läuft auf https://fitness.rouvenklein.com.

```
app/index.html          die ganze App
app/api.php             speichert die Daten (data/formapril.json, tägliches Backup), schätzt Essen und liest Wochenpläne per Claude
app/data/               nur auf dem Server, fürs Web gesperrt; config.php kommt beim Deploy aus den Secrets
scripts/write-config.php
scripts/check.mjs       Syntax-Prüfung vor dem Hochladen
```

## Veröffentlichen

Push auf `main` mit Änderungen an `app/` oder `scripts/` startet `.github/workflows/deploy.yml` (oder per Hand: Actions → Deploy → Run workflow): prüfen, Konfiguration schreiben, per FTPS nach `/fitness` hochladen. Daten in `data/` werden nie überschrieben.

Secrets (Repository → Settings → Secrets and variables → Actions):

| Name | Wofür |
|---|---|
| `FITNESS_TOKEN` | Zugangsschlüssel, den die App einmal unter Verlauf → Verbindung bekommt (neu) |
| `ANTHROPIC_API_KEY` | Claude-Key für die Essensschätzung (optional `ANTHROPIC_WORKSPACE_ID`, ersatzweise `GEMINI_API_KEY`) |
| `FTP_SERVER`, `FTP_USERNAME`, `FTP_PASSWORD` | FTPS-Zugang zum Webspace (dieselben wie bei der Garderobe) |

Optionale Variable `FITNESS_FTP_DIR`, falls der Ordner der Subdomain auf dem Server nicht `/fitness` heißt.

## Testen

`tests/durchgang.cjs` spielt die App wie ein Nutzer durch (Verbindung, Essen, Tauschen, Training mit Fehlklicks und Neuöffnen, Woche, Verlauf, zweites Gerät, Server weg, Tageswechsel). Erwartet einen lokalen Server: `app/` nach `/tmp/fs4/app` kopieren, `FITNESS_TOKEN=t php scripts/write-config.php /tmp/fs4/app/data/config.php`, dann `php -S 127.0.0.1:8096` dort starten und `node tests/durchgang.cjs`, `node tests/mehrere-tage.cjs` (mehrere Tage, zwei Geräte, Phasen, iPhone SE) und `node tests/wochenplan.cjs` (Wochenplan per Foto/Text einlesen, Vorschau, Tage wählen, Rückgängig, zweites Gerät, Artifact-Modus).
