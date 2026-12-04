# Kontaktformular: E-Mail über Resend

Aktueller Ablauf: `/api/contact` validiert die Anfrage, prüft Origin, Honeypot, Rate Limit (5 je IP/10 Minuten), `CONTACT_ENABLED` und den Redis-Schalter `contact:control:enabled`. Anschließend sendet `server/contact-delivery.js` ausschließlich an Resend. Es gibt keine Supabase-Konfiguration, SQL-Abfrage oder Speicherung in `kontaktanfragen` mehr im Kontaktprozess.

Die E-Mail enthält Name, E-Mail, Projekt, Budget und Nachricht. Die validierte Interessentenadresse ist `reply_to`. Erfolg erst nach bestätigter Resend-ID und bestätigtem Redis-Abschluss; dies bestätigt die Annahme des Versandauftrags, nicht die Zustellung im Postfach. Das Frontend verhindert paralleles Absenden und behält bei Fehlern die Angaben sowie die Anfrage-ID bei. Design und Formularfreigabe bleiben unverändert.

## Erforderliche Vercel-Variablen (serverseitig)

- `RESEND_API_KEY`: Sending-Key für eine verifizierte Absenderdomain.
- `CONTACT_EMAIL_FROM`: zulässiger Absender auf dieser Domain.
- `CONTACT_EMAIL_TO`: eigenes Empfangspostfach.
- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`: REST-Zugang zur bestehenden Redis-Datenbank mit EVAL/GET/SET/INCR/EXPIRE.
- `RATE_LIMIT_SECRET`: mindestens 32 zufällige Zeichen; nicht bei jeder Veröffentlichung wechseln.
- `CONTACT_ALLOWED_ORIGINS`: exakte erlaubte Origins, kommasepariert, z.B. `https://annafilippi.studio` ohne abschließenden Slash.
- `CONTACT_ENABLED`: exakt `true` für aktivierten Versand.

Zusätzlich muss Redis `GET contact:control:enabled` exakt `true` liefern. Der bestehende Frontendschalter `formEnabled` bleibt erhalten. Alte Aliase `CONTACT_FROM`, `CONTACT_TO`, `UPSPLASH_REDIS_REST_TOKEN` bleiben kompatibel; die oben genannten Namen haben Vorrang. Keine Secrets mit `VITE_`-Präfix verwenden.

Für Hetzner kann der Kontaktprozess statt Upstash den bereits vorhandenen Redis-Unix-Socket über `REDIS_SOCKET_PATH` verwenden. Der Pfad muss absolut sein; gleichzeitig konfigurierte Upstash-Werte oder ein nicht erreichbarer Socket verhindern den Versand. Der Dienstbenutzer benötigt Socket-Zugriff. Staging bleibt ohne `CONTACT_ENABLED=true` und den separaten Redis-Freigabeschalter geschlossen. Lokale Implementierung und Tests sind noch keine Staging-Aktivierung oder Bestätigung einer echten Resend-Zustellung.

### Vorbereitung des Hetzner-Stagingtests

- Die Projektinhaberin meldete am 04.12.2026, dass ein separates Resend-Sending-Credential sicher gespeichert ist und ein eigenes Testpostfach bereitsteht. Keine produktiven Zugangsdaten nach Staging übernehmen. Absender und Domainbegrenzung vor dem Test prüfen; keine DNS-Änderung ohne gesonderte Freigabe.
- Die bestehende geschützte Staging-Konfiguration benötigt nach Freigabe `RESEND_API_KEY`, `CONTACT_EMAIL_FROM`, `CONTACT_EMAIL_TO` und `CONTACT_ALLOWED_ORIGINS=https://staging.annafilippi.studio:8443`. Der vorhandene Socket und `RATE_LIMIT_SECRET` bleiben erhalten. Die Werte gehören nur in eine root-geschützte Environment-Datei, nicht in Repository, Chat oder Logs.
- `UnsetEnvironment` des laufenden Staging-Dienstes enthält laut Prüfung `RESEND_API_KEY`. Vor einem freigegebenen Test muss die effektive systemd-Konfiguration gezielt angepasst werden, ohne andere Einträge oder Supabase-/Redis-Drop-ins zu verlieren; eine bloße Environment-Datei genügt nicht. `CONTACT_ENABLED` und `contact:control:enabled` bleiben bis zur gesonderten Testfreigabe deaktiviert. Vor dem Setzen des Redis-Schalters sicherstellen, dass der Namensraum nicht von einem anderen Dienst verwendet wird.
- Die Projektinhaberin meldete am 04.12.2026 für den lokalen Redis `appendonly no`, RDB-Snapshots und `maxmemory-policy noeviction` bei 32 MiB. RDB allein kann jüngste bestätigte Zustände nach einem Ausfall verlieren; `appendfsync everysec` bewirkt bei deaktiviertem AOF keine AOF-Persistenz. Vor Produktionsbetrieb Persistenz, Kapazität, Backup und praktischen Restore samt Ausfallverhalten gesondert festlegen und prüfen. Keine Redis-Konfiguration oder Daten wurden hierfür geändert.
- Ein neues Release, die Aktivierung des Kontaktversands und eine echte Testmail benötigen jeweils die erforderliche ausdrückliche Freigabe. Ein lokaler Mock-Test bestätigt weder die Socket-Verbindung auf dem Server noch die E-Mail-Zustellung.

### Redis-Persistenz und Wiederherstellung vor Production

1. Zunächst auf dem Server nur lesend Speicherort und Zustand ermitteln: `sudo -A redis-cli -s /run/redis/redis-server.sock CONFIG GET dir dbfilename appenddirname appendfilename` und `sudo -A redis-cli -s /run/redis/redis-server.sock INFO persistence`. Ausgabe auf Dateipfade und Persistenzstatus beschränken; keine Redis-Werte ausgeben. Freien Plattenplatz, RAM und die tatsächlich verwendete Konfigurationsdatei prüfen.
2. Vor einer Umstellung ein frisches RDB-Backup erstellen: `BGSAVE` erst nach separater Freigabe starten und dessen erfolgreiche Fertigstellung und einen aktualisierten Speicherzeitpunkt überprüfen. Die entstandene Datei geschützt und verschlüsselt außerhalb des Servers sichern. Ein vorhandener Snapshot oder eine Prüfsumme allein ist kein Restore-Nachweis.
3. RDB und AOF gemeinsam sind eine mögliche Grundlage. Für die Kontakt-Idempotenz `appendfsync always` gegenüber `everysec` bevorzugen und die zusätzliche Latenz und den Speicher-/Plattenbedarf vorab messen. Auch `always` ersetzt weder Backups noch eine Strategie für beschädigte oder ältere Sicherungen. Einen zulässigen Datenverlust und das Verhalten bei unklarem Versand vor Production ausdrücklich festlegen.
4. AOF nicht einfach in die Konfiguration schreiben und Redis neu starten: Redis empfiehlt bei bestehendem RDB zunächst eine Sicherung und das Aktivieren von AOF auf der laufenden Instanz. Abschluss und Fehlerstatus des initialen AOF-Rewrites prüfen, erst dann die passende dauerhafte Konfiguration sicherstellen. Änderungen an Redis, ein Rewrite und gegebenenfalls ein Neustart benötigen einen eigenen abgestimmten Schritt; `CONFIG REWRITE` nicht ungeprüft auf eine gemeinsam genutzte Konfiguration anwenden.
5. Für ein AOF-Backup bei Redis 8 alle durch das Manifest referenzierten Dateien sichern; während eines AOF-Rewrites kann eine Kopie inkonsistent sein. Einen vom Produktivdienst getrennten Restore mit gleicher Redis-Version, eigenem Verzeichnis, eigenem Unix-Socket und deaktiviertem TCP durchführen. Auf dem isolierten Restore synthetische Testschlüssel und erwartete Zustände prüfen; niemals ein Backup ungeprüft über den laufenden Datenbestand legen.
6. Überwachung für fehlgeschlagene AOF-/RDB-Schreibvorgänge, Plattenplatz und die 32-MiB-`noeviction`-Grenze sowie einen getesteten Wiederherstellungs- und Rollback-Ablauf festlegen. Bei unklaren oder verlorenen Zuständen keine Anfrage blind erneut senden. Der Übergang bestehender Upstash-Zustände bleibt ein eigener Cutover-Schritt.

Quelle: [Redis Persistence](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/). Die hier beschriebenen Schritte sind vorbereitet, aber auf dem Server noch nicht ausgeführt oder praktisch getestet.

Nicht mehr für Kontakt benötigt: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `VITE_SUPABASE_URL`. `VITE_SUPABASE_PUBLISHABLE_KEY` war für den serverseitigen Kontaktversand ohnehin nicht erforderlich. Der vorhandene allgemeine Supabase-Client, seine `VITE_SUPABASE_*`-Konfiguration und das Paket bleiben unverändert. Im aktuellen Anwendungscode ist kein Aufrufer dieses Clients vorhanden; seine Entfernung ist nicht Teil dieser Kontaktumstellung. Keine produktiven Variablen, Tabellen oder Altanfragen wurden gelöscht. Vor dem Entfernen weiterer Variablen andere Anwendungen und Integrationen prüfen.

## Wiederholungen und Umstellung

Redis enthält nur HMAC-Fingerprint, Phase und Zeitstempel, keine Klartext-Formularinhalte. Reservierung und Zustandswechsel bleiben atomar. Wiederholungen und parallele Aufrufe verwenden denselben Resend-Idempotenzschlüssel; abgeschlossene IDs senden nicht erneut. Nach 23 Stunden wird ein unbestätigter Versand nicht automatisch wiederholt (Resend hält Schlüssel 24 Stunden vor). Unklare Zustände administrativ prüfen, keine neue ID als automatischen Wiederholungsversuch erzeugen.

Ein Wechsel von Upstash zu lokalem Redis überträgt vorhandene Zustände nicht automatisch. Vor einer Produktionsumschaltung müssen Persistenz und Restore des lokalen Redis sowie ein abgestimmter Übergang für laufende Anfragen und Rollback geklärt und getestet sein; getrennte Redis-Instanzen gewährleisten keine gemeinsame Wiedererkennung.

Bestehender Redis-Namensraum bleibt erhalten. Alte IDs aus dem Supabase-Ablauf haben einen anderen Fingerprint und werden abgewiesen, ohne deren Zustand zu ändern. So löst ein alter Browser-Retry nach dem Deployment keine zweite E-Mail aus. Vor manueller erneuter Anfrage Resend/Altbestand prüfen. Keine Redis-Schlüssel löschen oder flushen. Zustände behalten wie bisher keine TTL; Speicherbedarf beobachten. Eine neue Anfrage-ID ist weiterhin eine neue Anfrage; keine pauschale Exactly-once-Garantie.

## Datenschutz und Inbetriebnahme

Der Formularhinweis sagt nur, dass Angaben zur Bearbeitung der Anfrage verwendet werden; das bleibt zutreffend. Rechtstexte der Kanzlei werden nicht automatisch umformuliert. Falls die bereitgestellte Datenschutzerklärung die Speicherung von Kontaktanfragen in Supabase beschreibt, im IT-Recht-Kanzlei-Portal aktualisieren lassen. Resend, E-Mail-Aufbewahrung und Upstash-Sicherheitsverarbeitung bestehen weiterhin; nicht behaupten, dass keinerlei Speicherung stattfindet. Alte Supabase-Datensätze bleiben erhalten.

Nach Veröffentlichung die Variablen und Redis-Freigabe prüfen. Eine pausierte Supabase-Datenbank verhindert jetzt keine Kontaktanfrage mehr. Ein freigegebener manueller Test sollte einmalig mit eigenen Testangaben erfolgen; Resend-Status und Postfach prüfen. Automatisierte Tests senden keine echten E-Mails und greifen auf keine echten Datenbanken zu.

Prüfungen: `npm run typecheck`, `npm run lint`, `npm test` (einschließlich Production Build), zusätzlich `npx eslint api/contact.js server/contact-delivery.js tests/contact*.test.mjs --max-warnings 0`.

Offizielle Resend-Dokumentation: https://resend.com/docs/dashboard/emails/idempotency-keys und https://resend.com/docs/api-reference/emails/send-email.

Prüfergebnis: TypeScript, Frontend- und Server-ESLint, Production Build sowie alle 92 Tests erfolgreich. Keine echte E-Mail versendet; produktive Zugangsdaten und Zustellung wurden nicht live geprüft.
