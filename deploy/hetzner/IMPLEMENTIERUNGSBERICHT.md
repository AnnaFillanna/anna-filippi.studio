# Hetzner-Migration Phase 2: Implementierungsbericht

## Status und Umfang

- Branch: `migration/hetzner-node`, ausgehend von `fix/analytics-vercel-build` / `2db718d`.
- Die bereits vorhandenen Änderungen an `ANALYTICS-RELEASE-CHECKLIST.md` und die unversionierte Datei `ANALYTICS-PRODUCTION-BACKUP-PREFLIGHT.md` wurden erhalten und sind nicht Bestandteil dieser Implementierung.
- Keine Serververbindung, keine DNS- oder Cloud-Änderung, keine produktive SQL-Migration, kein Deployment, Commit oder Push. Die bestehende Vercel-Production wurde nicht umgeschaltet.
- Der SSH-Key wurde laut Projektinhaberin in Termius erstellt. SSH-Härtung, unabhängige Host-Fingerprint-Verifizierung und sudo-Prüfung bleiben vor echtem Deployment offen.

## Implementierung

- `server/hetzner.mjs`: Node-24-HTTP-Adapter auf einem eingeschränkt berechtigten Unix-Socket, mit HTTPS-Origin-/Host-Prüfung, gültiger Client-IP, Body-Limits, getrennten Cookies und geschlossenen Fehlerpfaden.
- `proxy.ts`: vorhandener Admin-Guard als wiederverwendbare Funktion; der Vercel-Einstieg bleibt erhalten. Auth, MFA, Sessionprüfung, Projektrolle und RLS-Logik wurden nicht abgeschwächt.
- `scripts/build-server.mjs`, `package.json`, `.gitignore`: eigenständiger gebündelter Node-Build und Ausführung der Server-Integrationstests nach dem regulären Build; Vercel-Build bleibt möglich.
- `deploy/hetzner/nginx.conf` und `anna-studio-proxy.conf`: statische Prerender-Seiten, Redirects, Security Headers, separater Admin-Proxy, begrenzte Requests und releaseübergreifende gehashte Assets. Keine `default_server`-Definition, damit bestehende Vhosts nicht automatisch ersetzt werden.
- `deploy/hetzner/anna-studio.service` und `server.env.example`: separater unprivilegierter Dienst, nur lokaler Socket, systemd-Härtung und Platzhalter ohne Zugangsdaten.
- `.github/workflows/hetzner-artifact.yml`: manuell gestarteter Build mit Node 24.23.0, Tests und geprüftem Archiv; kein automatisches Deployment.
- `tests/hetzner.test.mjs`, `tests/hetzner-nginx.integration.test.mjs` und Erweiterung von `tests/admin-auth-factor-removal.integration.test.mjs`: Adapter-, Nginx-/Node- und echter lokaler Faktorentzugstest.
- `deploy/hetzner/README.md`: Betriebs-, Staging-, Backup-, Monitoring- und Rollback-Vorgehen.

## Tatsächlich ausgeführte Prüfungen

| Prüfung | Ergebnis |
|---|---|
| Sauberes `npm ci` in separater Projektkopie ohne bestehende `node_modules`, `.env` oder TypeScript-Cache | Erfolgreich, 220 Pakete installiert. |
| Typecheck und reguläres ESLint | Erfolgreich. |
| Vollständiges `npm test` einschließlich Production- und Node-Build | **135 bestanden, 0 fehlgeschlagen, 2 übersprungen** von 137. Die beiden optionalen Tests wurden anschließend separat ausgeführt. |
| Zusätzlicher ESLint auf neuen Build- und Testdateien | Erfolgreich. Ein weitergehender ESLint-Aufruf auf der bereits vorhandenen Auth-E2E-Datei meldete die schon vorher vorhandene unbenutzte Variable `clientIp`; sie ist nicht Teil des regulären Lint-Aufrufs und wurde nicht geändert. |
| Nginx/Node-Containerintegration | **1/1 bestanden**; `nginx -t`, Sitemap-Routen, Canonicals, HTTP-/HTTPS- und Alias-Redirects, 404, geschützte Admin-Routen, Socket-Modus `660`, getrennte Laufzeit ohne externe Verbindung. |
| Echter lokaler TOTP-Faktorentzug | **1/1 bestanden**: altes AAL2-Token vor/nach Entzug über Vercel-Proxy, Hetzner-Adapter und Session API sowie direkte REST-Zugriffe auf alle sechs lokalen Tabellen geprüft. |
| Lokale pgTAP-Suite | **43/43 bestanden**. `pgtap` wurde ausschließlich innerhalb der zurückgerollten lokalen Testtransaktion eingerichtet. Ein erster Versuch ohne das Test-Extension-Prerequisite scheiterte und wurde entsprechend wiederholt. |

Die saubere lokale Installation und der Build verwendeten Node 24.15.0; der isolierte Node-Container verwendete **24.23.0**. GitHub Actions selbst und die Konfiguration auf Ubuntu/systemd wurden noch nicht ausgeführt. Die Installation meldete, dass `eslint@9.39.5` nicht mehr unterstützt wird; es wurde kein Dependency-Update vorgenommen.

Die vier bestehenden Supabase-Testcontainer sind wieder gestoppt; temporäre Testcontainer und Test-Volume wurden entfernt. Während der lokalen Supabase-Tests waren die vorhandenen Docker-Portbindungen `54321` und `54322` an `0.0.0.0` gebunden. Das ist bei zukünftigen lokalen Tests in gemeinsam genutzten Netzwerken zu berücksichtigen; es wurden keine Production-Daten verwendet. Öffentliche Nginx- und Node-Testimages wurden lokal gecacht.

## Offene Risiken und nächste Aufgaben

1. SSH-Härtung, Host-Fingerprint und sudo-Konfiguration vor Serverzugriff abschließen.
2. Tatsächliche Serverkonfiguration, Node-Pfad, systemd-Direktiven, vorhandene Vhosts, Zertifikate, Dateirechte und Firewall nach eigener Freigabe prüfen. `systemd-analyze verify` konnte lokal auf macOS nicht ausgeführt werden.
3. Ein geschütztes Staging mit separater Origin, getrenntem Socket und isolierten Backends vorbereiten; vorhandene Gratis-Kontingente begrenzen derzeit die Cloud-Integration. Die mitgelieferte Nginx-Datei ist keine sofort einsetzbare Staging-Konfiguration.
4. Echtes Contact-/Resend-, Legal- und Rating-Verhalten sowie vollständige Auth-Flows ausschließlich mit isolierten Daten abnehmen. Die hier verwendeten Provider waren simuliert; eine echte E-Mail wurde nicht versendet.
5. Beim Parallelbetrieb IP-Format und bestehende Redis-HMAC-Identitäten zwischen Vercel und Nginx vergleichen. Abweichungen können Limits und einmalige Bewertungen beeinflussen.
6. Das ausstehende Production-Backup und seinen isolierten Restore unabhängig abschließen. Hosting-Rollback ersetzt kein Supabase-, Redis-, Auth- oder Storage-Backup.
7. Release-Artefakt, Asset-Retention, Zertifikatserneuerung, Monitoring, Last und Vercel-Rollback real testen. GitHub-Runner/Actions sind nicht vollständig auf unveränderliche Versionen festgelegt; Byte-Reproduzierbarkeit muss bei Bedarf zusätzlich nachgewiesen werden.
8. Erst nach Staging-Abnahme und separater Freigabe deployen; DNS-Umstellung und Production-Freigabe bleiben eigenständige Schritte. Ein einzelner Node-Prozess bietet keinen garantierten unterbrechungsfreien Neustart.
