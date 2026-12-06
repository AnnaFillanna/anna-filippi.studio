# Staging-CI/CD – Übernahme und Verifikation

Stand: 6. Dezember 2026. Nur Anna Filippi Studio, Branch migration/hetzner-node. Production, DNS, Vercel und andere Projekte unverändert.

## Bestätigte Ursache

Auf dem Server war Release ed4dd4981a6a617eb4e12f0bcfb0b264f48950b1 aktiv und hatte Verzeichnismodus 0755. Das fehlgeschlagene Release d0acefb0703b0eafe50162a57a33af64d5af8af6 hatte Modus 0700. Beide server/server.mjs-Dateien hatten SHA-256 9aaba2cb48923e470b7dca64572e9cae5ba8c5989047b58032114c9c55472ce. Der Dienstbenutzer anna-staging konnte nur die erste Datei lesen. Damit ist der gemeldete Modulfehler als Zugriffsproblem bestätigt, nicht als fehlender Build-Inhalt.

## Übernommene Korrektur

Copilots lokale Änderungen in deploy/hetzner/staging/activate-staging.py und tests/staging_deploy_test.py wurden geprüft und unverändert übernommen:

- Oberstes Release-Verzeichnis und implizit erzeugte Unterverzeichnisse erhalten nach der Extraktion 0755, unabhängig von umask 077.
- Dateirechte bleiben wie bisher 0644.
- Release-Vergleich berücksichtigt zusätzlich Datei- und Verzeichnisrechte einschließlich des Wurzelverzeichnisses. Ein vorhandenes abweichendes Release wird nicht stillschweigend überschrieben.
- Regressionstests decken restriktive umask und Ablehnung eines unzugänglichen bestehenden Releases ab.

Der Root-Aktivator unter /usr/local/libexec/anna-staging-deploy/activate-staging.py wurde über die vorhandene administrative Termius-Sitzung unter dem bestehenden Deployment-Lock atomar aktualisiert. Keine neuen Schlüssel oder Zugriffsrechte eingerichtet.

Prüfsumme vorher: 4a1318458dbf61685b49fe377efbf5c69a513cfc4653844d234f6103568d640c.
Prüfsumme nachher: 981181a53e1a193dac0aa48587d61d55ad0be07f3d2921db674b6c14b2fdd174; bytegleich mit lokaler Korrektur.
Die vorherige Datei liegt geschützt als activate-staging.py.before-umask-fix daneben.

Das nicht aktive fehlerhafte Release wurde unter seinem bisherigen Namen mit Suffix .failed-mode-0700 aufbewahrt. Kein Release gelöscht. Dadurch testet der erneute CI-Lauf die korrigierte Extraktion wirklich, statt nur ein manuell repariertes Verzeichnis zu verwenden. current wurde dabei nicht geändert.

## Automatisierter Lauf

GitHub-Lauf: https://github.com/AnnaFillanna/anna-filippi.studio/actions/runs/47637489720
Commit: d0acefb0703b0eafe50162a57a33af64d5af8af6.
Nur fehlgeschlagene Jobs erneut gestartet. Bestehender Build einschließlich Typecheck, Lint, npm test, Python-Tests und Nginx-Integration erfolgreich; kein unnötiger Neubau.
Nach Freigabe durch die Projektinhaberin: Deployment-Job 146067872596 und gesamter Workflow erfolgreich abgeschlossen. Das Deployment-Log bestätigt am 06.12.2026 um 12:42:22 Uhr MEZ die erfolgreiche Vorprüfung und Aktivierung von d0acefb0703b0eafe50162a57a33af64d5af8af6. Archivprüfung, Transfer und Aktivierung erfolgreich; bestehende Supabase-, Redis-, systemd- und Nginx-Konfigurationen blieben laut Aktivator unverändert.

## Lokale Prüfungen

13 Aktivator-Tests, 4 Empfänger-Tests und 5 Setup-Tests erfolgreich (22 insgesamt). Die im Setup-Test ausgegebene Ablehnung eines ungültigen Arguments gehört zum erwarteten Negativtest. git diff --check für die beiden Korrekturdateien erfolgreich. Die separate Serverprüfung nach Aktivierung war erfolgreich; siehe Abschlussnachweis. Keine echten Kontaktanfragen versendet.

## Übergabehinweise

Der serverseitige Aktivator wird absichtlich nicht aus dem CI-Artefakt ausgeführt oder ersetzt. Seine administrative Aktualisierung war erforderlich. Der neue CI-Versuch nutzt das vorhandene geprüfte Anwendungsartefakt; die korrigierte Aktivator-Version ist separat auf dem Server installiert.

Zum Zeitpunkt der Übergabe waren die lokalen Quellcodekorrekturen noch nicht committed. Alle übrigen lokalen Änderungen wurden erhalten und nicht in einen Release aufgenommen. Zur Versionierung sind nur die beiden Korrekturdateien und diese Dokumentation vorgesehen; keine pauschale Aufnahme weiterer Änderungen. Kein main-Push.

## Abschlussnachweis: 6. Dezember 2026, 12:44:13 Uhr MEZ

| Prüfung | Ergebnis |
| --- | --- |
| Gesamter GitHub-Workflow | completed / success |
| Build | success; vorhandener erfolgreicher Build wiederverwendet |
| Download, Transfer, Vorprüfung, Aktivierung | success |
| current und COMMIT-Datei | d0acefb0703b0eafe50162a57a33af64d5af8af6 |
| Release-Wurzel | 0755 |
| server/server.mjs für anna-staging lesbar | ja |
| anna-staging.service | active, NRestarts=0 zum Prüfzeitpunkt |
| GET /health über Unix-Socket | HTTP 200, Body exakt ok |
| GET /api/admin/session ohne Anmeldung | HTTP 401, erwartete Ablehnung |
| CONTACT_ENABLED im laufenden Prozess | false |
| Redis contact:control:enabled | fehlt, Versand damit gesperrt |
| Installierter Aktivator | SHA-256 weiterhin 981181a53e1a193dac0aa48587d61d55ad0be07f3d2921db674b6c14b2fdd174 |
| nginx -t | erfolgreich |

Die Staging-Pipeline ist für diesen Release praktisch erfolgreich nachgewiesen. Die umask-Regression ist behoben; das Release wurde durch den automatischen Empfang mit dem korrigierten Root-Aktivator frisch entpackt. Kein manueller current-Wechsel erforderlich. Kein neuer Fehlertest provoziert.

Prüfgrenzen: Die Server-Healthchecks prüfen den Unix-Socket und die erwartete unauthentifizierte Admin-Antwort. Kein erneuter Browser-/MFA-Login, kein vollständiger TLS-/Nginx-End-to-End-Test und keine echte Kontaktmail in diesem Schritt. Diese Abgrenzung ist keine Aussage über Fehler dieser Funktionen.

Der getestete Anwendungscommit d0acefb enthält die Korrektur noch nicht; der Root-Aktivator ist separat installiert. Die gezielte Versionierung von Aktivator-Korrektur, Regressionstests und diesem Bericht soll Serverfix und Repository dauerhaft abgleichen. Andere lokale Änderungen nicht pauschal aufnehmen. Production-Bereitschaft, Backup-/Restore-Abschluss, Credentials, SSL und DNS bleiben separate Migrationsaufgaben. Keine Production-, DNS-, Vercel- oder FILLANNA-Änderung vorgenommen.
