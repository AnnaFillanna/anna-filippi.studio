# Anna Filippi Studio: Hetzner-Vorbereitung

**Status:** Lokale Vorbereitung, keine Serververbindung und kein Deployment. Production bleibt auf Vercel. Diese Anleitung ist keine Freigabe zur Ausführung.

## Architektur und Vertrauensgrenze

- Nginx liefert die vorgerenderten HTML-Seiten und Bilder aus. `/assets/` kommt aus einem gemeinsamen, releaseübergreifenden Asset-Verzeichnis.
- `/api/*`, `/admin` und `/admin/*` laufen über einen Unix-Socket zu einem einzelnen Node-24-Prozess. `/admin.html` ist direkt gesperrt. Der Node-Dienst nutzt denselben Admin-Guard und dieselben Handler wie Vercel.
- Nginx ersetzt `X-Real-IP` und `X-Forwarded-Proto` selbst und entfernt eingehende Vercel-/Forwarded-Header. Der Node-Adapter ersetzt `x-vercel-forwarded-for` mit der geprüften IP, bevor vorhandene Rate-Limit-Handler sie verwenden.
- Diese Grenze ist nur sicher, wenn ausschließlich Nginx und der Service-Account den Socket erreichen. Mitglieder von `www-data`, Root und andere privilegierte lokale Prozesse können den Proxy technisch imitieren. Keine fremden Nutzer oder Dienste in diese Gruppe aufnehmen. Node nicht zusätzlich auf einem TCP-Port betreiben.
- Die feste HTTPS-Origin wird nicht aus einem vom Client gesetzten Host-/Proto-Header konstruiert. Cookies bleiben `Secure`, `HttpOnly`, `SameSite=Lax`; mehrere `Set-Cookie`-Header bleiben getrennt. Admin-Antworten sind `no-store` und `noindex`.
- Die Konfiguration ist für **direkt** an Nginx angeschlossene Clients ausgelegt. Bei einem späteren Load Balancer/CDN muss die IP-Vertrauenskette separat entworfen und getestet werden; nicht ungeprüft `X-Forwarded-For` vertrauen.
- Der Dienst benötigt ausgehendes HTTPS für Supabase, Upstash und Resend. Fällt ein erforderlicher Dienst oder eine Konfiguration aus, bleiben die betroffenen Funktionen gesperrt; keine lokalen Fake-Erfolge.

## Vor jeder Serverarbeit

1. Explizite Deployment-Freigabe einholen. Die noch offenen Aufgaben **SSH-Härtung, Verifizierung des Server-Host-Fingerprints über einen unabhängigen vertrauenswürdigen Kanal und Prüfung der sudo-Konfiguration** müssen vorher abgeschlossen sein.
2. Tatsächliche Serverversionen, Nginx-Konfiguration, Firewall, vorhandene Sites, Plattenplatz und Verantwortlichkeiten prüfen. Keine Konfiguration anderer Projekte verändern. Das Beispiel definiert bewusst keinen `default_server`; dennoch können bestehende Regeln oder Ports kollidieren. Nicht aktivieren, bevor die gesamte bestehende Konfiguration geprüft wurde.
3. Ein funktionierendes und getestetes Backup sowie einen dokumentierten Rückweg zur aktuellen Vercel-Version bestätigen. Das Production-Supabase-Backup aus Phase 2.6 ist noch nicht erstellt bzw. wiederhergestellt getestet. Keine SQL-Migration voraussetzen.
4. DNS-Einträge einschließlich AAAA, aktuelle TLS-Zertifikate, Vercel-Domainzuordnung und erwarteten Production-Commit dokumentieren. Vercel während Migration und möglichem DNS-Rollback betriebsfähig halten.
5. Für `annafilippi.studio` **und** `www.annafilippi.studio` ein gültiges Zertifikat bereitstellen. Das Beispiel erwartet `/etc/letsencrypt/live/annafilippi.studio/{fullchain,privkey}.pem`. Zertifikatsausstellung und -erneuerung sind vorab separat zu planen; ein HTTP-01-Challenge funktioniert erst, wenn der Challenge-Traffic das richtige Ziel erreicht. Keine DNS-Änderung oder Zertifikatsaktion ohne Freigabe.

## Build und Artefakt

Der manuell gestartete Workflow [hetzner-artifact.yml](../../.github/workflows/hetzner-artifact.yml) verwendet Node 24.23.0, `npm ci`, Typecheck, ESLint, den bestehenden Build mit Tests sowie den Nginx-/Node-Containertest. Er erstellt ein Archiv mit `public/`, `server/`, Commit-ID und SHA-256-Prüfsumme. Archiv-Metadaten werden normalisiert; GitHub-Runner und Actions-Versionen müssen für strikte Byte-Reproduzierbarkeit trotzdem kontrolliert werden. Der Workflow überträgt oder deployt nichts.

Die optionalen GitHub-Variablen `VITE_SUPABASE_URL` und `VITE_SUPABASE_PUBLISHABLE_KEY` sind **öffentliche** Build-Werte, keine Service-Role-Schlüssel. Nicht gesetzte Werte ermöglichen einen Build, belegen aber keine funktionierende Analytics-Konfiguration. Vor einem funktionalen Release müssen Build-Ziel und serverseitiges Supabase-Ziel übereinstimmen. Andere Geheimnisse gehören nie in den Workflow oder das Artefakt. Vor Verwendung Commit-ID, Prüfungen, Prüfsumme und Zielumgebung verifizieren.

Lokal:

```sh
npm ci
npm run typecheck
npm run lint
npm test
RUN_NGINX_TESTS=1 node --test tests/hetzner-nginx.integration.test.mjs
```

Der letzte Test benötigt Docker und OpenSSL und startet kurzzeitig zwei isolierte Testcontainer sowie ein temporäres Docker-Volume. Der Node-Testcontainer hat kein Netzwerk. Standardmäßig wird dieser Test in `npm test` übersprungen und separat ausgeführt. Der echte lokale Supabase-TOTP-Test benötigt den explizit aktivierten lokalen Teststack und wird nicht automatisch gegen Cloud-Systeme ausgeführt.

## Geplanter Serveraufbau nach Freigabe

```text
/srv/anna-studio/releases/<commit>/public/     # nur lesbares Build-Artefakt
/srv/anna-studio/releases/<commit>/server/     # gebündelte Node-Laufzeit
/srv/anna-studio/current -> releases/<commit>
/srv/anna-studio/shared/assets/                # versionierte Vite-Assets
/etc/anna-studio/server.env                    # ausschließlich Serverkonfiguration
/run/anna-studio/app.sock                      # systemd-RuntimeDirectory
```

1. Einen eigenen Systembenutzer `anna-studio` ohne Login-Shell und Home-Verzeichnis einrichten. Er benötigt als Servicegruppe `www-data`; nur Nginx und dieser Dienst dürfen auf das Runtime-Verzeichnis und den Socket zugreifen. Die Releases und das gemeinsame Asset-Verzeichnis gehören einer administrativen Identität, nicht dem Servicebenutzer.
2. `server.env.example` außerhalb des Git-Repositories nach `/etc/anna-studio/server.env` übertragen und dort von einer berechtigten Person befüllen: Verzeichnis und Datei nur für Root zugänglich, z. B. `0700` und `0600`. systemd liest die Datei vor dem Wechsel zum Servicebenutzer. Werte nicht in Chat, Shell-Historie, Prozessargumente, CI-Artefakte oder Logs schreiben.
3. `PUBLIC_ORIGIN`, Supabase-URL/Publishable Key, Upstash-URL/Token, `RATE_LIMIT_SECRET`, Resend und Kontaktkonfiguration entsprechend dem freigegebenen Ziel prüfen. `CONTACT_ENABLED=false` und `PROJECT_RATINGS_ENABLED=false` bleiben gesperrt, bis deren explizite Abnahme erfolgt ist. Für Rechts- und Bewertungs-APIs zusätzliche Variablen aus dem Beispiel berücksichtigen. Keine `service_role`-Schlüssel für das Admin-Frontend verwenden.
4. Vorhandene Production-Redis-Identitäten, Secret-Werte, Kontakt-Idempotenzzustände und Legal-/Rating-Schlüssel während Vercel/Hetzner-Koexistenz erhalten. Eine Secret-Rotation, ein Redis-Flush oder veränderte IP-Normalisierung kann Limits, Bewertungen oder Wiederholungen beeinflussen und benötigt eine eigene Planung.
5. Das geprüfte Archiv in ein neues, unveränderliches Release-Verzeichnis entpacken. Keine `npm ci`- oder Build-Kommandos auf dem CPX12 ausführen. Alte Releases nicht überschreiben.
6. Vor dem Umschalten sämtliche Dateien aus `public/assets/` in `shared/assets/` aufnehmen. Bereits vorhandene gleichnamige Dateien müssen bytegleich sein; bei Abweichung abbrechen, niemals still überschreiben. Alte gehashte Assets während Rollback und für bereits offene Browser-Tabs erhalten. Die `immutable`-Cache-Regel gilt nur für vorhandene Assets, nicht für 404-Antworten.
7. Service-Datei und Nginx-Snippet installieren; `ExecStart=/usr/bin/node` erst nach Prüfung des echten Node-Pfads übernehmen. Konfiguration mit `systemd-analyze verify` und `nginx -t` prüfen. Nginx-Konfiguration und Snippet müssen gemeinsam installiert sein; nur Anna-Filippi-Vhosts betreffen.
8. Das neue `current`-Symlink innerhalb desselben Dateisystems atomar umschalten und den Dienst neu starten. Ein einzelner Prozess kann beim Neustart kurz nicht verfügbar sein; unterbrechungsfreie Umstellung ist damit nicht garantiert. Solange DNS auf Vercel zeigt, dortige Production nicht beeinträchtigen.
9. Vor der DNS-Umschaltung gezielt mit korrektem TLS-Hostname und einem ausdrücklich geprüften Ziel testen, z. B. später über `curl --resolve`. Ein Zertifikat muss trotzdem gültig sein; `-k` ist kein Produktions-Abnahmetest. `www`, IPv4 und IPv6 getrennt prüfen.

## Sicheres Staging

Für das separat vorbereitete, backendlose Loopback-Staging gilt die konkrete [Staging-Anleitung](./staging/README.md). Sie ist keine Freigabe zur Serververbindung oder Aktivierung.

Das mitgelieferte Nginx-Beispiel ist ausschließlich für die Production-Domain. Für Staging einen **separaten** Vhost, gültiges Zertifikat, Socket, systemd-Instanz und `PUBLIC_ORIGIN` konfigurieren; im Proxy-Snippet muss der fest gesetzte `Host` zum Staging-Origin passen. Keine Kopie aktivieren, die auf die Production-Domain umleitet.

Staging vor öffentlichem Zugriff authentifizieren und zusätzlich `X-Robots-Tag: noindex, nofollow` auf alle Antworten setzen. Kontakt und Bewertungen deaktivieren; keinen produktiven Redis-Token, Resend-Key oder produktives Supabase-Projekt anbinden. Auth-/MFA- und Schreibtests benötigen ein isoliertes Testbackend; ohne dieses bleiben sie blockiert. Bestehende Free-Tier-Limits und Kosten vor jeder Ressourcenerstellung prüfen. Die lokale Docker-Umgebung ist eine Alternative, sofern sie erreichbar und isoliert ist.

Staging-Hostname, Zertifikat, DNS-Eintrag, Zugangsschutz und jede Cloud-Konfigurationsänderung brauchen eine eigene Freigabe. Die statisch eingebetteten Production-Canonicals sind nur bei vollständig geschütztem/noindex Staging akzeptabel.

## Abnahme vor einer separaten DNS-Freigabe

- Alle Sitemap-Seiten, `robots.txt`, Canonicals, strukturierte Daten, Titles, Descriptions und HTML ohne JavaScript prüfen. Alias- und `www`-Redirects inklusive Query-Strings sowie echte 404 prüfen.
- Unbekannte Hosts, Forwarding-Header-Spoofing, direkte Socket-Rechte, Body-Limits, Cookies, HTTPS-Origin, Admin-No-Store/Noindex, AAL1/AAL2 und Faktorentzug testen. Direkte REST-Zugriffe auf alle sechs Analytics-Tabellen nur gegen das isolierte Testprojekt testen.
- Kontakt, Redis-Limits, Bewertungen, Legal-API und Resend mit isolierten Daten testen. Einen echten E-Mail-Zustelltest nur nach ausdrücklicher Freigabe und mit eigenen Testdaten durchführen.
- Bestehende Kontaktfunktion und IT-Recht-Kanzlei-Snippets im Browser testen. Keine Anfragen oder Rechtstexte anderer Personen ändern.
- Ressourcen auf dem CPX12 beobachten: freies RAM, Swap-Aktivität, CPU, Disk, Prozessanzahl und Antwortzeiten; Reserve für Sicherheitsupdates lassen. Der lokale Build maß rund 95 MB für `dist` und 1,2 MB für den Node-Bundle; dies ist keine Server-Lastmessung.

## Backup, Monitoring und Rollback

- Release-Archiv, Prüfsumme und vorherige Version verschlüsselt außerhalb des Servers aufbewahren. Serverkonfiguration und Secrets separat verschlüsselt sichern, Zugriff begrenzen und Restore in einer isolierten Umgebung prüfen. TLS-Private-Keys nicht in Release-Artefakte aufnehmen.
- Supabase-Daten, Auth-/Storage-Einschränkungen, Redis-Daten und Resend-Einstellungen sind getrennte Abhängigkeiten; ein Serverbackup ersetzt deren Backups nicht. Automatische Hetzner-Backups und Snapshots können kostenpflichtig sein und werden nicht vorausgesetzt.
- systemd-Prozesszustand, lokale Socket-Health (`GET /health` mit den vom Proxy erwarteten Host-/Proto-/IP-Headern), externen HTTPS-Status, TLS-Ablauf, Disk/RAM/Swap sowie die bestehenden GitHub-SEO-Jobs überwachen. Die Health-Route wird von Nginx nicht öffentlich weitergeleitet.
- Nginx protokolliert für diese Vhosts keine Query-Strings oder Client-IP. Logs rotieren und vor unberechtigtem Zugriff schützen; keine Bodies, Cookies, Tokens oder Kontaktinhalte protokollieren.
- Bei fehlerhaftem Release das frühere `current`-Ziel atomar wiederherstellen und den Dienst neu starten; alte `shared/assets` beibehalten. Konfiguration und Serviceversion müssen zum Release passen.
- Nach DNS-Umschaltung ist zusätzlich ein Rückschalten auf die dokumentierten Vercel-DNS-Einträge möglich. DNS-Caches und IPv6 können die Rückkehr verzögern. Vercel-Domain und laufende Version während dieser Zeit nicht entfernen. Gemeinsame Redis-/Supabase-Daten nicht zurücksetzen; keine SQL-Rollbacks als Teil des Host-Rollbacks.
