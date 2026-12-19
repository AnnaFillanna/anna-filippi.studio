# Production-CI/CD – vorbereitete, gesperrte Deployment-Strecke

Stand: 14.12.2026. **Die genehmigte Pfadbindung und der eingeschränkte SSH-Zugang sind installiert; das Serverprofil bleibt deaktiviert.** Der neue Job bleibt ohne die beiden Repository-Freigabevariablen inaktiv. Die laufende Anwendung, Upstash, Datenbanken, DNS und Vercel werden nicht konfiguriert oder migriert.

## Ablauf

1. Push auf `main`: Quality und Artefakt-Build; Staging nur bei `HETZNER_MAIN_STAGING_ENABLED=true`.
2. Für Production einen **neuen** manuellen Lauf dieses Workflows auf dem aktuellen `main` starten, `deploy_production=true`. Keine alten wartenden Läufe freigeben, keine Wiederholung alter Production-Läufe.
3. Derselbe Lauf testet, baut und aktiviert zuerst Staging. Bestehende Staging-Environment-Regeln bleiben bestehen.
4. Erst anschließend: Environment `hetzner-production` manuell freigeben. Production übernimmt genau dasselbe Archiv aus demselben Lauf – kein weiterer Build und kein frei eingebbarer Artefakt-/Run-Identifier.
5. Vor Transfer werden konfigurierte Reviewer, ein protokolliertes positives Review durch einen dieser Benutzer, main-only Deployment-Regeln und die aktuelle `main`-SHA geprüft. Fehlender API-Lesezugriff führt zum Abbruch, nicht zu einem Überspringen.
6. Root-eigener Empfänger prüft Transfer, Archiv, Boot-/Verschlüsselungszustand und vorhandenen Rückfallstand. Atomarer Symlink-Wechsel, Neustart ausschließlich des Backends, Healthchecks. Bei Fehler: vorheriger Symlink, Backend-Neustart und erneuter Healthcheck. Datenbank-Rollback ist **nicht** Bestandteil dieses Mechanismus.

Der alte Workflow `hetzner-artifact.yml` bleibt ein manueller **Build ohne Deployment**. Sein Archiv ist kein Promotion-Artefakt und wird vom neuen Empfänger nicht akzeptiert. Der historische TARGET-Marker `staging-local-supabase-redis` bleibt zur bytegleichen Promotion erhalten; er ändert keine Production-Redis-Konfiguration. Production verwendet weiterhin ihre bestehenden serverseitigen Einstellungen.

Die Preisseite wird als `public/preise/index.html` ausgeliefert. `/preise/index.html` soll wie die anderen HTML-Aliase mit HTTP 308 auf `/preise` umleiten. Die angepasste Nginx-Vorlage ändert die aktive Serverkonfiguration nicht: Vor einem späteren Release die tatsächliche Konfiguration und den im Deployment-Profil hinterlegten Nginx-Hash prüfen und eine gegebenenfalls nötige Anpassung separat freigeben. Der isolierte Nginx-Integrationstest prüft den Redirect.

## Einmalige Vorbereitung – erst nach Live-Abgleich und Freigabe

Die folgende Liste beschreibt die Einrichtung. Bereits erledigte Schritte nicht erneut ausführen; den aktuellen Nachweis enthält `docs/HETZNER-PRODUCTION-CICD-VORBEREITUNG.md`, Abschnitte 10–11.

- Mit dem vorhandenen administrativen Zugang `inventory.py` ausschließlich lesend ausführen. Es liefert Service-/Releasepfade, COMMIT sofern vorhanden und SHA-256 von Server und Startseite, keine Environment-Werte oder Schlüssel. Mit dem freizugebenden Git-/Build-Stand vergleichen. Ein benannter Release-Ordner allein belegt keine Git-Identität.
- Das aktuelle Release vollständig erhalten. Nginx-Root, systemd `ExecStart` und effektives `ADMIN_HTML_PATH` müssen gemeinsam auf `/srv/anna-studio/current` umgestellt werden; der Socket bleibt unverändert. `current` zeigt initial auf das **vorhandene, bestätigte** Release, nicht auf eine erfundene Commit-ID. Bei abweichenden realen Pfaden erst das Profil anpassen/reviewen.
- Vor dieser einmaligen Bindungsänderung Konfigurationen sichern, Rückfallbefehle festlegen und Nginx-/systemd-Prüfung durchführen. Keine Änderung von Secrets, Datenbankpfaden, Upstash, Docker-Stack, Entsperrung oder Bootfreigabe. Alte Chunk-/Asset-URLs gesondert beurteilen: dieser Adapter unterstützt nur release-lokale Assets, keinen ungeprüften Shared-Assets-Kopierer.
- Root-eigenes Verzeichnis `/usr/local/libexec/anna-production-deploy` mit geprüften Dateien einrichten: `activate-production.py`, `receive-production.py`; zusätzlich den **hier geprüften** `staging/activate-staging.py` als `release-core.py` und `staging/receive-staging.py` als `receiver-core.py`. Keine vom Deploy-Benutzer überschreibbaren Dateien/Eltern. Der Workflow lädt keinen privilegierten Aktivator hoch. Änderungen an diesen Dateien sind separate administrative Releases.
- Root-eigenes Spool-Verzeichnis `/var/lib/anna-production-deploy`, Modus 0700. Empfänger nimmt keine Argumente an, erzwingt Lock, Größenlimit, SHA-256 und Archivprüfung. Entpackte Releases behalten lesbare 0755/0644-Rechte auch bei umask 077.
- Separaten eingeschränkten Benutzer `anna-production-deploy` und vorhandene geeignete Schlüsselzuordnung prüfen; keine neuen Schlüssel ungeprüft erzeugen oder bestehende löschen. Root-eigene AuthorizedKeys mit `restrict,command="/usr/local/libexec/anna-production-deploy/forced-command.sh"`; keine interaktive Shell/PTY, Port-/Agent-/X11-Weiterleitungen. Wrapper root-eigen und nicht vom Deploy-Benutzer beschreibbar. Sudo ausschließlich für `/usr/bin/python3 -I /usr/local/libexec/anna-production-deploy/receive-production.py`, keine Wildcards/weiteren Argumente. Sudoers vor Aktivierung mit `visudo -c` prüfen. Bestehende Admin-Zugänge erhalten.
- `/etc/anna-studio/cicd.json`: root:root, 0600; alle Eltern root-eigen, nicht gruppen-/weltbeschreibbar. Exakt diese Felder, reale Werte vorher bestätigen: `enabled`, `base`, `service`, `user`, `socket`, `stack_service`, `mount`, `mount_source`, `boot_approval`, `nginx_site`, `nginx_sha256`, `bootstrap_release`. `enabled` zunächst **false**. `bootstrap_release` ist der exakt bestätigte relative Rückfallpfad (z. B. der vorhandene Kandidat), kein Muster. `nginx_site` bezeichnet die reale Konfigurationsdatei, `nginx_sha256` ihre nach Prüfung berechnete SHA-256. Der Adapter akzeptiert keinen nicht bestätigten Konfigurationswechsel.
- Das aktuelle verschlüsselte Setup verlangt einen aktiven Stack, denselben ext4-Mapper mit rw/nodev/nosuid/noexec, aktuelle private Bootfreigabe, deaktivierte Core Dumps sowie zram ohne Datenträger-Backing. Service muss an den Stack gebunden sein und LimitCORE=0 behalten. Die effektiven Socket-/Admin-HTML-Pfade werden geprüft, ohne andere Prozessumgebungswerte auszugeben.
- Nach einem Neustart bleibt die **manuelle** Entsperrung und Boot-Sicherheitsfreigabe erforderlich. CI führt weder LUKS-Entsperrung noch `--approve-boot`, Stack-Start, Reboot oder Rescue aus. Ein gesperrtes System blockiert das Deployment.

## GitHub-Konfiguration

- Repository: `HETZNER_MAIN_STAGING_ENABLED` und `HETZNER_PRODUCTION_CICD_ENABLED` erst nach getrennten Prüfungen auf `true`. Bis dahin fehlen sie oder bleiben false.
- Environment `hetzner-production`: ausdrücklich benannter Benutzer als Required Reviewer, Custom deployment branch policy **nur Branch `main`**, keine Tags/Wildcards. Selbstfreigabe durch die verantwortliche Inhaberin ist möglich; der Workflow verlangt trotzdem ein tatsächlich protokolliertes Review. Team-only Reviewer werden derzeit nicht unterstützt. Administrativen Bypass deaktivieren; die zusätzliche Review-Prüfung verhindert einen Transfer ohne positives Benutzerreview.
- Nur dort Secret `HETZNER_PRODUCTION_SSH_KEY`, Variablen `HETZNER_PRODUCTION_HOST`, `HETZNER_PRODUCTION_KNOWN_HOSTS`. Kein privater Schlüssel im Repository. Hostkey ist zusätzlich auf den bisher dokumentierten ED25519-Fingerprint festgelegt; vor Aktivierung über vorhandenen vertrauenswürdigen Zugang bestätigen, nicht aus ungeprüftem `ssh-keyscan` übernehmen.
- `GITHUB_TOKEN` hat im Production-Job lediglich `contents:read` und `actions:read`. Wenn die Environment-API damit nicht lesbar ist: Ursache und passende minimale Berechtigung separat prüfen; **kein** pauschaler Admin-PAT und kein Bypass.
- `main` vor Integration mit PR-/Quality-Regeln schützen. Die Remote-Abfrage am 12.12. zeigte `protected:false`. GitHub-Environment-Regeln wurden noch nicht live bestätigt. Keine kostenpflichtige Funktion aktivieren.
- Existing Staging-Secrets/-Variablen und Freigaberegeln erhalten.

## SQL-Migrationen – eigener Freigabeprozess

Kein Workflow/Empfänger ruft `psql`, Supabase-Migrationen oder Datenbankrestores auf. Das Archiv enthält ausschließlich public/server/COMMIT/TARGET.

Vor einem Release mit SQL-Änderungen:

1. Migrationen in `supabase/migrations/` einzeln identifizieren, Prüfsummen und Reihenfolge protokollieren; Ist-Schema/Migrationshistorie read-only abgleichen. Bereits angewendete Dateien nicht verändern.
2. Kompatibilität der neuen **und bisherigen** Anwendung mit dem Zielschema prüfen. Erweiterung vor Umstellung; destruktive Bereinigung später separat. Ein App-Rollback macht Schemaänderungen nicht rückgängig.
3. Aktuelles verschlüsseltes Backup und erfolgreichen isolierten Restore-Nachweis vorlegen; Speicherbedarf, Locks, erwartete Dauer und Abbruchkriterien festlegen. Kein Restore über Production.
4. Genau diese SQL-Dateien zunächst in isolierter Testdatenbank/Staging ausführen und Funktionsprüfungen durchführen; keine Production-Zugangsdaten in GitHub-Logs.
5. Eigene Freigabe mit Ziel, Dateihashes, Backup-ID und Wiederherstellungsplan einholen. Ein normaler App-Deployment-Approve gilt **nicht** als SQL-Freigabe.
6. Ausführung durch den bereits vorhandenen geschützten administrativen Weg, Transaktion nur wenn die konkrete Migration sie unterstützt. Ergebnis/Migrationshistorie dokumentieren. Erst danach kompatibles App-Release freigeben.

## Prüfgrenzen

Lokal simulierte Freigaben und Rollbacks sind kein Nachweis eines realen GitHub→SSH→Production-Laufs. `/health`, unautorisierte Admin-Session (401) und bytegleiche HTTPS-Startseite prüfen die grundlegende Aktivierung, aber weder Login/MFA noch E-Mail-Zustellung oder alle Datenbankfunktionen. Vor dem ersten Production-Lauf ist ein frischer vollständiger Staging-Lauf einschließlich geschützter Backend-Funktionstests nötig. Keine echte Kontaktanfrage ohne Freigabe.

Am 14.12.2026 live bestätigt: Environment mit Required Reviewer AnnaFillanna, main-only und ohne Administrator-Bypass; Host und Known-Hosts gespeichert. Die Inhaberin hat das Secret HETZNER_PRODUCTION_SSH_KEY gespeichert; seine Existenz wurde bestätigt, nicht sein Inhalt ausgelesen. Frischer Staging-Nachweis und erstes ausdrücklich freizugebendes Production-Deployment stehen noch aus.
