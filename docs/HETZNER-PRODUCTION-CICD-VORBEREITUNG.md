# Hetzner-CI/CD – Bestandsaufnahme und lokale Vorbereitung

Stand: **13.12.2026**. Die genehmigte Server-Vorbereitung ist inzwischen mit unverändertem Anwendungsrelease installiert und geprüft. Production-CI/CD bleibt deaktiviert und ist noch nicht vollständig betriebsbereit. **Abschnitt 10 enthält den aktuellen Zustand; Abschnitte 1–9 dokumentieren frühere Prüfstände.**

## Aktualisierung: Production-Backend reproduziert

Die Projektinhaberin bestätigte lesend den aktiven Backend-Dienst und den
SHA-256 `25028026a99de6a505cd94226ad7df3340faa59367a926874b42d7d45990f1df`
der laufenden `server.mjs`. Eine isolierte saubere Git-Sammlung mit den
vier zuvor für das Ziel verwendeten Redis-/Legal-/Bewertungsdateien
ergab beim lokalen Backend-Build exakt denselben SHA-256. Der reine
Git-Stand ohne diese Dateien ergab dagegen einen anderen Hash. Dieser
Nachweis betrifft den Backend-Build unter den verwendeten lokalen
Buildbedingungen, nicht automatisch das Frontend oder einen GitHub-Runner.

Die vier Dateien und ihre zugehörigen Tests wurden als Commit `8fc63ed`
auf `migration/hetzner-node` versioniert und gepusht; andere lokale
Änderungen blieben unberührt. Typecheck, Lint und die vollständige
isolierte npm-Suite bestanden (142 erfolgreich, 3 optional übersprungen);
22 gezielte Legal-/Bewertungstests bestanden ebenfalls. Die
Production-CI/CD-Vorbereitung unten bleibt uncommittiert und nicht installiert.
Kein Production-Deployment und keine Serverkonfiguration wurden geändert.

Der lokal aus `d0acefb` gebaute Frontend-Einstieg stimmt zudem im
SHA-256 mit der öffentlichen Startseite überein; die beiden dort
eingebundenen JavaScript- und CSS-Assets stimmten ebenfalls bytegleich.
Dies ist kein vollständiger Vergleich aller Routen und Dateien. Der
GitHub-Build von `8fc63ed` einschließlich Tests und Artefakt war
erfolgreich; der Staging-Deploy war anschließend noch ausstehend.

Das GitHub-Environment `hetzner-production` wurde angelegt und lesend
verifiziert: erforderliche Freigabe durch die Projektinhaberin,
ausschließlich Branch `main`, administrativer Bypass deaktiviert.
Es wurden keine Production-Secrets hinterlegt und kein Production-Job
aktiviert. Das zuletzt nachgewiesene Nginx-Vorlagen-Layout versieht
`/assets/` mit einjährigem `immutable`-Caching. Eine Umstellung darf alte
Asset-URLs auch nach Aktivierung und Rollback nicht ungültig machen;
der vorbereitete Adapter stellt diesen Erhalt derzeit nicht sicher.
Das tatsächliche aktive Nginx-Layout und eine geprüfte Asset-Erhaltung
bleiben daher vor einem Deployment erforderlich.

## 1. Bestandsaufnahme und Erhalt lokaler Arbeit

- Arbeitsbranch: `migration/hetzner-node`, HEAD zunächst `45791e4ddf9663b7703458cf609ecd43f8376275`, nach Copilots Ergänzungen `8fc63ed00ca907237001dbadbb552d45d6b13f47`.
- Lokales und per GitHub-Connector erneut bestätigtes Remote-main: `08bb3e0e906a846b5c49d9dcb561dded350521f5`.
- Remote-Migrationsbranch entspricht HEAD. Zunächst sechs, jetzt neun Commits vor main, kein Rückstand. Die ursprüngliche Branch-Auswertung betraf 37 Dateien; drei neue Copilot-Commits wurden zusätzlich geprüft. Keine Git-Operation hat Branches, Index oder vorhandene Änderungen verändert.
- Vor Beginn **83 bereits veränderte/unversionierte Dateien** in einem privaten lokalen Archiv gesichert: `/private/tmp/anna-cicd-20261212/local-before.tar`, Modus 0600, Verzeichnis 0700. SHA-256-Ausgangsliste daneben in `before.json`. Kein Upload, keine Ausgabe von Inhalten. Ignorierte Secret-Dateien wurden nicht kopiert. Dieses temporäre Archiv ist kein dauerhaftes Backup.
- Erneuter Hashvergleich nach Umsetzung: alle 83 Ausgangsdateien unverändert. Die neuen Änderungen betreffen zuvor saubere CI/CD-Dateien und neue klar benannte Dateien.
- Bestehende Änderungen umfassen unter anderem API-/Redis-Anpassungen, Migrationstools/-tests, Dokumentation und unabhängige CSS-Anpassungen. Kein `git add .`, keine Bereinigung und kein Zurücksetzen vorgenommen.

## 2. Production-Abgleich: Belege und verbleibende Grenze

Die Benutzerbestätigung und der Copilot-Checkpoint `036-cutover-erfolgreich-schl-ssele.md` dokumentieren den erfolgreichen Cutover vom 12.12. einschließlich Kontakt, Admin und MFA. Dies wurde nicht unnötig wiederholt.

Der zugehörige lokale Installations-/Wiederanlaufstand dokumentiert:

- verschlüsselter Mapper `anna_luks_target_20261210`, Mount `/srv/anna-luks-target-20261210/mnt`;
- `anna-target-stack.service`, private bootgebundene Freigabe und manuelle Entsperrung nach Neustart;
- Backend `anna-studio-target-candidate.service`, Socket `/run/anna-studio-target-candidate/app.sock`;
- benanntes Release `/srv/anna-studio/releases/candidate-d0-0b4aa2b8`, fest gebundener Backend-/Nginx-Pfad.

**Diese Angaben wurden zunächst aus Unterlagen übernommen und anschließend über eine separate bestehende Termius-SSH-Verbindung lesend bestätigt.** Insbesondere ist der Name des Release-Ordners kein belastbarer Nachweis, dass Production exakt d0acefb oder HEAD einschließlich aller lokalen Änderungen entspricht. Bestehende generische Templates mit `anna-studio.service` sind nicht als tatsächlich aktiver Production-Stand zu behandeln.

`deploy/hetzner/production/inventory.py` ist für den gebündelten read-only Live-Abgleich vorbereitet: aktive Bindung, vorhandene COMMIT-Datei und Hashes, Nginx-Release-Roots, verschlüsselter Mount und Boolescher Bootfreigabestatus. Keine Schlüssel oder Environment-Werte werden ausgegeben. Der vollständige Inventarskriptlauf wurde nicht auf den Server kopiert; die erforderlichen Teilabfragen wurden direkt als read-only Kommandos ausgeführt. Eine neue Sitzung mit dem vorhandenen Termius-Host wurde genutzt, nachdem die alte Sitzung in einer Ausgabeansicht stand. Keine Schlüssel geändert, keine Dienste neu gestartet.

Live bestätigt:

| Punkt | Zustand |
|---|---|
| Production-Backend | aktiv, Benutzer `anna-studio`, unverändert fest an `candidate-d0-0b4aa2b8/server/server.mjs` gebunden |
| Production-COMMIT-Datei | fehlt; Git-Identität weiterhin nicht durch Metadaten belegbar |
| Production-Serverdatei SHA-256 | `25028026a99de6a505cd94226ad7df3340faa59367a926874b42d7d45990f1df` |
| Neu erzeugter lokaler Server-Build SHA-256 | `f2e8236c2e74f8640c098bd65de0dea3ed385cce50c3cd7fc874d8f9a464615c` – nicht bytegleich |
| Effektives ADMIN_HTML_PATH | festes Kandidatenrelease `/srv/anna-studio/releases/candidate-d0-0b4aa2b8/public/admin.html` |
| Effektiver Socket | `/run/anna-studio-target-candidate/app.sock` |
| Nginx-Production-Datei | `/etc/nginx/sites-available/anna-target`, aktiv über sites-enabled/anna-target |
| Nginx-Datei SHA-256 | `bc31181c699dc2770a023bc38ccfacb8bad970dc6c943aafb6b45c78aa158b9a` |
| Systemd-Hauptdatei | `/etc/systemd/system/anna-studio-target-candidate.service` |
| Stack-Drop-in | `/etc/systemd/system/anna-studio-target-candidate.service.d/anna-target-stack.conf` |
| Production-current | fehlt |
| Production-Empfänger / cicd.json | beide noch nicht installiert |
| Verschlüsselter Mount | erwarteter Mapper, ext4, rw/nosuid/nodev/noexec/relatime |
| Boot-Schutz | aktuelle Bootfreigabe gültig, Core-Pattern `|/bin/false`, LimitCORE=0, BindsTo=anna-target-stack.service |
| Swap | nur zram0, backing_dev `none` |
| Staging | aktiv, current → `releases/d0acefb0703b0eafe50162a57a33af64d5af8af6` |

Die abweichenden Bundle-Hashes beweisen keine funktionale Regression, aber sie widerlegen eine ungeprüfte Behauptung vollständiger Bytegleichheit. Vor dem ersten Release ist der konkrete neue Commit einschließlich der verbleibenden lokalen Backend-Änderungen zu reviewen und auf Staging zu testen. Das bisherige Production-Bundle bleibt als unveränderter Rückfallstand erhalten.

GitHub-CLI war lokal nicht authentifiziert; Repository-/Workflow-Lesezugriff über den Connector funktioniert. GitHub-Environment-Konfiguration ist über diesen Connector nicht verfügbar und bleibt separat zu bestätigen.

## 3. Ursache des fehlgeschlagenen Quality-Laufs

GitHub-Lauf [46419306192](https://github.com/AnnaFillanna/anna-filippi.studio/actions/runs/46419306192), Job 141850014064, main-Commit 08bb3e0:

`npm test` scheiterte bereits im vorgeschalteten Build an fehlenden Node-Typdefinitionen: `process` nicht bekannt (TS2580), `node:crypto` nicht auflösbar (TS2307). Die Migration enthält `@types/node` bereits korrekt in package.json **und** Lockfile. Keine neue Dependency erforderlich; diese vorhandene Korrektur muss mit nach main übernommen werden.

Zusätzlich Quality-Workflow auf dieselbe bestehende Node-Version wie Hetzner-Builds vereinheitlicht (24.23.0) und expliziten Typecheck vor Lint/Test ergänzt. Keine Tests entfernt, keine Schwellen reduziert. Lokale Prüfung erfolgte mit vorhandenem Node 24.15.0; die genaue Runner-Version bleibt im ersten frischen GitHub-Lauf zu bestätigen.

## 4. Umgesetzte lokale Änderungen

| Datei | Änderung |
|---|---|
| `.github/workflows/quality.yml` | Expliziter Typecheck, konsistente vorhandene CI-Node-Version. |
| `.github/workflows/hetzner-staging-artifact.yml` | main zusätzlich berücksichtigt; main-Staging standardmäßig gesperrt; veraltete Branch-Artefakte vor Transfer abgelehnt; Production nur per frischem Dispatch, erfolgreich bestandenem Build/Staging, Freigabevariable und geschütztem Environment; unverändertes Artefakt aus demselben Lauf. Neue Python-Prüfung in CI. |
| `deploy/hetzner/staging/activate-staging.py` | Bestehende Rückfallpfad-Regel als Konstante; Staging-Verhalten unverändert. Production kann zusätzlich genau das root-konfigurierte vorhandene Kandidatenrelease als Rückfallziel zulassen. |
| `deploy/hetzner/production/activate-production.py` | Adapter für vorhandenen Release-Core; fail-closed Boot-/Mapper-/Swap-/Core-/Service-/Nginx-/Admin-Pfad-Prüfungen; Backend- und lokale HTTPS-Healthchecks; begrenzte Kommandolaufzeit. Kein Stack-Neustart/Entsperren. |
| `deploy/hetzner/production/receive-production.py` | Wiederverwendung des bestehenden gesicherten Empfängers mit getrenntem Production-Spool und root-eigenem installiertem Aktivator. |
| `deploy/hetzner/production/forced-command.sh` | Genau ein erlaubtes SSH-Kommando, keine frei übergebenen Befehle/Argumente. |
| `deploy/hetzner/production/transfer.sh` | Gleiche geprüfte Archivbytes, SHA-256, gepinnter Hostkey, temporärer privater Schlüssel, eingeschränkter Production-Benutzer. |
| `deploy/hetzner/production/check-approval.py` | Explizites Benutzerreview desselben Laufs, main-only Environment, aktueller Branch-HEAD, keine Production-Reruns mit altem Review; Fehler führen vor Transfer zum Abbruch. |
| `deploy/hetzner/production/inventory.py` | Ausschließlich lesende, begrenzte Live-Bestandsaufnahme ohne vertrauliche Ausgabe. |
| `deploy/hetzner/production/README.md` | Einmalige administrative Voraussetzungen, Secrets/Variablen, Wiederanlauf und separat freizugebender SQL-Prozess. |
| `tests/production_cicd_test.py` | 26 Offline-Tests für Freigaben, Sicherheitsgrenzen, Gesundheitsprüfung und Production-Rollback. |
| Dieser Bericht | Befunde, Tests, Integrationsplan und Blocker. |

Der historische `hetzner-artifact.yml` bleibt unverändert build-only. Keine zusätzlichen Workflows, Dependencies, Analytics-Funktionen oder Änderungen an bestehenden Anwendungsdateien hinzugefügt. Production-Upstash bleibt unberührt; der historische Staging-Archivmarker ist keine Anweisung zur Redis-Umkonfiguration.

## 5. Prüfungen

| Prüfung | Ergebnis / Grenze |
|---|---|
| `npm run typecheck` | Bestanden. |
| `npm run lint` | Bestanden, keine ESLint-Warnungen. |
| `npm test` inklusive Frontend-/Prerender- und Server-Build | 160 Tests, **156 bestanden, 0 fehlgeschlagen, 4 optional übersprungen**. |
| Neue Production-CI/CD-Tests | **26 bestanden**, keine SSH-Verbindung/realen Dienste. |
| Bestehende staging_deploy_test.py | **13 bestanden**, einschließlich umask 077, Archivgrenzen und Rücksicherung. |
| Bestehende staging_receive_test.py | **4 bestanden**. |
| Bestehende staging_setup_test.py | **5 bestanden**; absichtlicher Negativtest zeigt eine argparse-Fehlermeldung, Suite erfolgreich. |
| YAML-Struktur beider geänderten Workflows | Vorhandener Ruby/Psych-Parser erfolgreich; kein actionlint installiert, keine Abhängigkeit nachinstalliert. GitHub-Expression-/Runner-Ausführung noch offen. |
| Shell-Syntax | `bash -n transfer.sh`, `sh -n forced-command.sh` bestanden. |
| `git diff --check` | Bestanden. |
| Erhalt lokaler Änderungen | SHA-256 aller 83 Ausgangsdateien unverändert. |

Die vier optionalen npm-Tests benötigen reale AAL2-Testkonfiguration bzw. Docker/Nginx-Integration und wurden nicht ungefragt aktiviert. Zwei Nginx-/Staging-Integrationstests bleiben im vorhandenen GitHub-Build ausdrücklich verpflichtend (`RUN_NGINX_TESTS=1`). Kein Test wurde hierfür deaktiviert. Ein erster Versuch in der eingeschränkten lokalen Ausführungsumgebung scheiterte bei Socket-Tests; dieser eigene Prozess wurde beendet. Die vollständige anschließende Prüfung mit erforderlichem lokalen Zugriff bestand wie oben dokumentiert.

Die lokale Produktionssimulation bestätigt auch: neue Healthchecks schlagen fehl → alter benannter Releasepfad wird wiederhergestellt → nur das konfigurierte Backend wird neu gestartet → Workflow bleibt fehlgeschlagen, obwohl das Rollback gesund ist. Sie belegt **keinen echten Remote-Rollback**.

## 6. Sichere Integration nach main

1. Live-Inventar mit Ausgangs-Release und Serverdateihashes bestätigen; anschließend freizugebenden Quellstand festlegen. Dirty Working Tree nicht als bereits veröffentlichten Commit deklarieren.
2. Vorhandene sechs Migrationscommits einschließlich package.json/Lockfile übernehmen. GitHub-Remote-main und Migrationsbranch entsprechen derzeit den lokalen Spitzen; unmittelbar vor Integration erneut prüfen.
3. Die noch unversionierten Redis-Helper zusammen mit ihren bereits lokal geänderten Importeuren und Tests reviewen. Copilot hat `server/redis-storage.js` und `server/redis-split-config.js` mit 8fc63ed bereits versioniert. Die Typdeklaration und verbleibende Kontakt-/Admin-Anpassungen sind noch lokal und gemeinsam zu prüfen. Bereits vorhandene CSS-Arbeiten getrennt reviewen, nicht versehentlich als CI/CD-Änderung verbuchen.
4. Migrations-/Backup-/Diagnoseskripte und Dokumentation einzeln auf Git-Eignung prüfen; nicht alle 83 Dateien pauschal stagen. Backup und Hashliste bis zum bestätigten Commit-Erhalt behalten.
5. Änderungen als überschaubare reviewed Commits/PR vorbereiten, Quality-Status verpflichtend machen. Remote-main meldet derzeit `protected:false`; Schutzregeln noch nicht verändert.
6. Production-Freigabevariable zunächst false; neue main-Staging-Strecke erst nach Bestätigung aktivieren. Keine alten wartenden Staging-Läufe genehmigen. Frischen Lauf auf dem integrierten Commit ausführen, Artefakt/SHA/Healthcheck prüfen.
7. Erst nach separat freigegebener Server-Vorbereitung und expliziter erster Production-Freigabe die neue Production-Strecke verwenden. Kein Force-Push, kein Reset, kein direktes Merge in dieser Sitzung.

## 7. Offene Blocker und gebündelte nächste Freigabe

**Vor dem ersten Production-Lauf zwingend:**

- Live-Release/Hashes und Service-/Nginx-/Admin-Pfade sind jetzt lesend bestätigt (Abschnitt 2). Vor der Freigabe den neuen Quellstand und den nicht bytegleichen Build ausdrücklich als neues Release reviewen; nicht erneut die Migration durchführen.
- Einmalige Umstellung von festem Release auf `current`, Erhalt des bestätigten Kandidaten als Rückfallziel sowie installierte root-eigene Deployment-Dateien/Profil gesondert freigeben. Dabei Asset-Kompatibilität bestehender Browser-Sitzungen prüfen; der Adapter blockiert unbekannte Shared-Asset-Konfigurationen.
- Eingeschränkten Production-Zugang und GitHub-Environment/Reviewer/Secrets prüfen/einrichten. Noch keine neuen Schlüssel erzeugt. Bestehende Zugänge nicht verändert. Hostfingerprint über vertrauenswürdigen Weg bestätigen.
- Aktuelles erfolgreiches verschlüsseltes Backup/isolierten Restore-Nachweis aus der bestehenden Migration dem Release zuordnen. Kein neuer Datenexport/Restore wurde hier durchgeführt.
- Frischer vollständiger GitHub-Staging-Lauf nach Integration; vorhandene Owner-/MFA- und relevante Backend-Prüfungen dort durchführen. Erst danach Production-Approve.

**Wiederanlaufgrenze:** automatische Deployments ersetzen keine manuelle Entsperrung des verschlüsselten Stacks nach Host-Neustart. Dieses bestätigte Sicherheitsmodell bleibt erhalten. Bei geschlossenem Stack erfolgt Abbruch, keine eigenmächtige Reparatur.

**SQL:** separat reviewte/prüfsummengebundene Migration, Backup-/Restore-Beleg, Test in isolierter Umgebung, konkrete Freigabe und Kompatibilitätsprüfung für App-Rollback. Keine automatischen SQL-Schritte bei jedem Deployment. Einzelheiten im Production-README.

## 8. Tatsächlicher Veröffentlichungsstatus

Keine Commits, Pushes, Workflow-Dispatches, Environment-Mutationen, SSH-Deployments, Production-/DNS-/Vercel-/Supabase-Änderungen ausgeführt. Keine älteren wartenden Artefakte genehmigt. Keine Test-E-Mails versandt. **Lokale Vorbereitung abgeschlossen; ein funktionierender automatischer Production-Lauf ist noch nicht nachgewiesen.**

## Primärquellen zur GitHub-Freigabeprüfung

- [Deployment Environments REST API](https://docs.github.com/en/rest/deployments/environments)
- [Deployment Branch Policies](https://docs.github.com/en/rest/deployments/branch-policies)
- [Review-Historie eines Workflow-Laufs](https://docs.github.com/en/rest/actions/workflow-runs#get-the-review-history-for-a-workflow-run)

Die Prüfung nutzt dokumentierte Environment-/Branch-/Review-Antworten. Nicht verifizierbare Berechtigungen oder API-Antworten führen zum Abbruch. Es wurde keine kostenpflichtige Funktion eingerichtet.


## 9. Fortsetzung nach Copilots Ergänzungen

Neu übernommen und ohne Änderungen erhalten:

- `ce4e9b8`: Studio-Logo und Header aktualisiert.
- `62623db`: zwei Bildpfad-Erwartungen in Routing-/Bildtests an das tatsächliche neue Logo angepasst; keine Prüfungen entfernt.
- `8fc63ed`: sechs vorhandene Server-/API-/Redis-/Testdateien versioniert. Gegen die zuvor gesicherten lokalen Inhalte keine neue Änderung dieser Dateien.

Zusätzlicher privater Zwischenstand: `/private/tmp/anna-cicd-20261212/continuation-before.tar`, 89 lokale/unversionierte Dateien. Alle 83 ursprünglichen Dateiinhalte weiterhin unverändert. TypeScript, ESLint, Frontend-/Server-Build und npm-Tests erneut erfolgreich (156 bestanden, 4 optional übersprungen).

GitHub-Lauf [49000539554](https://github.com/AnnaFillanna/anna-filippi.studio/actions/runs/49000539554) für **8fc63ed**: Build erfolgreich, einschließlich Typecheck, Lint, npm-Tests, drei Python-Suites und beiden eingeschalteten Nginx-/Staging-Integrationstests. Deployment wartet. **Nicht freigegeben.** Dieser Lauf enthält die noch uncommittierten neuen CI/CD-Dateien nicht und ist deshalb kein Abnahmelauf der neuen Pipeline.

Die zunächst blockierte Terminalaktion (Enter/q in unklarer Ausgabeansicht) wurde nicht erzwungen. Nach Rückmeldung der Benutzerin und erneuter Sichtprüfung wurde eine getrennte Sitzung mit dem vorhandenen Host geöffnet und ausschließlich lesend verwendet. Kein Production-Zustand verändert.


## 10. Genehmigte Pfadumstellung und Wiederherstellung am 13.12.2026

### Ergebnis

Die ausdrücklich freigegebene einmalige Vorbereitung wurde durchgeführt. `current` zeigt auf den unveränderten Release `candidate-d0-0b4aa2b8`. Nginx und Backend verwenden den vorbereiteten Releasepfad. Es wurde kein neuer Anwendungscode veröffentlicht, keine Datenmigration ausgeführt und kein DNS-Eintrag verändert.

Der erste Umstellungsversuch war nicht erfolgreich: Der bestehende Node-Einstieg vergleicht seine Modul-URL mit dem Aufrufpfad. Beim Start über den Symlink unterschieden sich diese Pfade; der Prozess endete ohne Listener. Wiederholte Starts durch systemd/Upholds führten anschließend zum Startlimit. Der ursprüngliche Rollback stellte Dateien wieder her, bestätigte jedoch zunächst keinen gesunden Dienst. Die ursprüngliche Konfiguration wurde danach vollständig wiederhergestellt und Backend, HTTPS-Inhalt sowie geschützter Admin-Endpunkt erneut erfolgreich geprüft. Die genaue Dauer der Unterbrechung wurde nicht gemessen.

Die gezielte Korrektur startet Node mit `--preserve-symlinks-main`. Dadurch bleiben Einstiegspfad und Modul-URL konsistent, ohne Anwendungsdateien zu verändern. Der lokale Bootstrap setzt beim Rollback außerdem das systemd-Startlimit zurück. Der Healthcheck enthält nun den erforderlichen Proxy-Header `X-Real-IP: 127.0.0.1`; fehlende Header hatten zuvor eine gesonderte ungültige Proxy-Anfrage verursacht.

### Tatsächlich überprüft

- Vorprüfung: ursprüngliche Unit-/Nginx-Hashes, unveränderter Backend-Hash, gesunder ursprünglicher Release, gesperrtes CI-Profil und leere Deployment-Schlüsseldatei.
- Anschließende korrigierte Umstellung: `REPAIR_OK`; Backend-Healthcheck und HTTPS-Inhalt erfolgreich, Serverdatei unverändert.
- Unabhängige Nachprüfung: Backend, Nginx und verschlüsselter Stack jeweils `active`; Node-Flag vorhanden; `current` zeigt auf den bisherigen Release; CI-Profil weiterhin `enabled: false`.
- Sicherung vor erfolgreicher Umstellung: `/var/backups/anna-cicd-binding-retry-s0pqsx6h`, einschließlich ursprünglicher Konfiguration und SUCCESS-Vermerk. Erste Sicherung: `/var/backups/anna-cicd-binding-9ui4j0gr`.
- Keine echte Kontaktanfrage versandt. Keine Schlüssel erzeugt oder bestehende SSH-Zugänge entfernt. Keine neuen Deployment-Berechtigungen aktiviert; die beim ersten Rollback entfernte sudoers-Freigabe wurde nicht wiederhergestellt.

### Lokale Absicherung und verbleibende Schritte

`deploy/hetzner/production/bootstrap-current.py` und `tests/production_bootstrap_test.py` enthalten die Korrekturen einschließlich eines realen Node-Regressionstests für den Symlink-Einstieg. Die Bootstrap-Suite umfasst sieben Tests; die Production-CI/CD-Suite 26 Tests. Die früher dokumentierten vollständigen Anwendungstests werden durch diese gezielten Script-Prüfungen nicht ersetzt.

Noch erforderlich: lokale Änderungen getrennt reviewen und sicher integrieren; Production-Environment/Reviewer, eingeschränkten Deployment-Zugang und Secrets vervollständigen; einen **frischen** Staging-Lauf des integrierten Standes prüfen. Alte wartende Artefakte nicht freigeben. Erst nach ausdrücklicher Freigabe darf das erste neue Production-Anwendungsrelease erfolgen. Der tatsächliche automatische Production-End-to-End-Lauf ist weiterhin nicht nachgewiesen. Keine Commits, Pushes oder Workflow-Freigaben in dieser Fortsetzung.


## 11. Eingeschränkter Zugang und GitHub-Environment – 14.12.2026

Der separate ED25519-Deployment-Schlüssel wurde ausschließlich für `anna-production-deploy` eingerichtet. Fingerprint: `SHA256:n+QTgNd2JS6xWKCd4W3DrWkVSx/GarByjUTrawzgLds`. Der private Teil liegt geschützt außerhalb des Repositorys und wurde nicht ausgegeben. Root-kontrollierte AuthorizedKeys erzwingen `restrict` und den festen Wrapper; sudoers wurde mit `visudo -c` validiert. Bestehende SSH-Zugänge wurden nicht verändert. Kein Service-Neustart und keine Release-Aktivierung.

Praktischer SSH-Negativtest: Hostkey stimmt mit dem vertrauenswürdig ausgelesenen ED25519-Fingerprint überein; Authentifizierung erfolgreich, fremde Originalcommand `forbidden-probe` mit Exit 64 abgewiesen. Der zusätzliche Test des echten Empfängers mit leerem stdin wurde von der automatischen Sicherheitsprüfung vor Ausführung abgelehnt, weil dafür die echte Production-Deployment-Command aufgerufen werden müsste. Dieser Test ist nicht bestanden oder ausgeführt und wurde nicht umgangen.

GitHub-Environment `hetzner-production` live bestätigt: Required Reviewer AnnaFillanna, ausschließlich Branch main, Administrator-Bypass deaktiviert. Diese bereits vorhandenen Regeln wurden nicht neu angelegt. Variablen `HETZNER_PRODUCTION_HOST` und `HETZNER_PRODUCTION_KNOWN_HOSTS` gespeichert. `HETZNER_PRODUCTION_SSH_KEY` noch nicht gespeichert: persönliche Eingabe im Browser erforderlich. Serverprofil bleibt `enabled: false`.

Ein neuer Staging-Lauf der noch lokal liegenden CI/CD-Erweiterungen ist weiterhin offen. Es wurde kein alter wartender Lauf genehmigt und kein Commit/Push durchgeführt. Vollständige Pipeline-Bereitschaft ist noch nicht bestätigt. Nächste Schritte: Secret durch Inhaberin speichern, gezielte CI/CD-Änderungen unter Erhalt sonstiger lokaler Änderungen integrieren, frischen Staging-Lauf samt Healthchecks prüfen. Erstes echtes Production-Deployment weiterhin separat freigabepflichtig.
