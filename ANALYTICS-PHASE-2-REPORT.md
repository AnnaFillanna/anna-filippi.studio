# Analytics – Phase-2-Bericht

**Status:** Phase 2.4 wurde lokal nachgehärtet und gegen einen isolierten Auth-Dienst geprüft; der echte TOTP-Faktorentzug sperrt alte AAL2-Tokens in Session API, Proxy und REST. **Eine Produktionsfreigabe besteht nicht:** Vercel-Laufzeit und gehostete Rate-Limit-Konfiguration sind nicht verifiziert, und die neue Migration wurde nicht remote angewendet. Es gab keine produktive/Remote-Migration, keine externen Supabase-/Vercel-Änderungen, keinen Commit, Push oder Deployment.

## 1. Implementierte Funktionen

- Separater Vite-Einstieg für den Admin-Bereich; Admin-Komponenten werden nicht vom öffentlichen Einstieg importiert.
- Routen `/admin/login`, `/admin/analytics`, `/admin/analytics/integrations` und `/admin/analytics/settings`.
- Vercel Routing Middleware als Request-Time-Guard vor der statischen Auslieferung. Die Login-Seite bleibt erreichbar; geschützte Seiten benötigen eine gültige Supabase-Sitzung und eine aktive Mitgliedschaft im Projekt `anna-filippi-studio`. Direkter Aufruf von `/admin.html` wird abgewiesen.
- Invite-only-Login, Logout und Session-Abfrage über `/api/admin/session`. Es gibt keine Registrierungsfunktion.
- Supabase-Sitzungen werden serverseitig mit `auth.getUser()` geprüft. Rollen stammen ausschließlich aus `analytics_project_members`, niemals aus frei änderbaren User-Metadaten.
- Der geschützte Admin-Zugriff verlangt serverseitig AAL2. Der Login unterstützt TOTP-Einschreibung, Verifikation und Challenge; offene, unbestätigte Einschreibungen werden nur nach ausdrücklichem Neustart ersetzt.
- Session-Cookies sind `HttpOnly`, bei HTTPS `Secure` und `SameSite=Lax`. Admin- und Session-Antworten erhalten `Cache-Control: private, no-store`; Admin-Antworten zusätzlich `X-Robots-Tag: noindex, nofollow, noarchive`.
- Schreibende Login-/Logout-Requests prüfen den `Origin`, erwarten JSON beim Login und begrenzen den Request-Body auf 8 KiB. Antworten geben keine Auth- oder Datenbankdetails preis.
- Responsive, deutschsprachige Oberfläche mit Bordeaux-/Ivory-Farben, Empty States und den Statuskennzeichnungen „Geplant“. Es werden keine Kennzahlen erfunden und keine Aktionen als verfügbar dargestellt, wenn sie nicht implementiert sind.
- Keine Chart-Abhängigkeit, keine GA4-/GSC-Synchronisierung und keine Supabase-Service-Role-Schlüssel.

## 2. Geänderte und erstellte Dateien

**Geändert**

- `package.json`, `package-lock.json`: die zuvor ausdrücklich freigegebenen Pakete `@supabase/ssr` und `@vercel/functions`; ESLint-Skript auf Server- und Admin-Code erweitert.
- `tsconfig.json`: Server-, API- und Proxy-Code in den strikten TypeScript-Check aufgenommen.
- `vite.config.ts`: separater Admin-MPA-Einstieg; temporäre/minimale Build-Kontexte ohne `admin.html` bleiben kompatibel.
- `vercel.json`: Routing Middleware und Admin-Rewrites; bestehende öffentliche Regeln bleiben erhalten.
- `src/lib/supabase/database.types.ts`: TypeScript-Typen für das Analytics-MVP.
- `scripts/routing.test.mjs`: prüft weiterhin die öffentlichen Routen und zusätzlich Admin-Rewrites, Sitemap-Ausschluss und getrennte Einstiege.

**Neu**

- `admin.html`, `proxy.ts`, `server/admin-auth.ts`, `api/admin/session.ts`
- `src/admin/main.tsx`, `src/admin/api.ts`, `src/admin/AdminApp.tsx`, `src/admin/AdminApp.module.scss`
- `supabase/migrations/20261129164100_create_analytics_mvp.sql`
- `supabase/preflight/analytics_schema_preflight.sql`
- `supabase/tests/analytics_rls.test.sql`
- `tests/admin-auth.test.mjs`
- `ANALYTICS-PHASE-2-REPORT.md` (dieser Bericht)

Der bereits vorhandene, ungetrackte Bericht `ANALYTICS-ARCHITECTURE-PLAN.md` wurde nicht verändert.

## 3. Authentifizierungsarchitektur

`proxy.ts` prüft geschützte Seiten vor der statischen Auslieferung. Der Proxy akzeptiert ausschließlich die drei vorgesehenen Dashboard-Pfade. Nicht angemeldete Besucher werden zur Login-Seite geleitet; angemeldete Benutzer ohne Projektmitgliedschaft erhalten `403`; bei Auth-/Datenbankfehlern wird `503` zurückgegeben. Unbekannte Admin-Pfade und der direkte Aufruf der statischen Shell liefern `404`.

Die API ist als Vercel Web Handler mit benannten `GET`-, `POST`- und `DELETE`-Exporten umgesetzt. Login prüft nach erfolgreicher Supabase-Authentifizierung die Projektmitgliedschaft; nicht berechtigte Sitzungen werden lokal beendet. Logout beendet die aktuelle Sitzung und entfernt auch abgelaufene Auth-Cookies. Supabase-Fehler, einschließlich Rate-Limit-Antworten, werden nicht als erfolgreiche Anmeldung ausgegeben.

**TOTP/AAL2 ist im lokalen Anwendungscode umgesetzt.** Passwort-Login führt entweder in eine bestehende TOTP-Challenge oder in die Einrichtung; Verifikation aktualisiert die Auth-Sitzung, danach werden AAL2 und Projektmitgliedschaft erneut serverseitig geprüft. Login und Admin-API erlauben keinen Zugriff mit AAL1. Der Login nutzt weiterhin Supabase-Auth-Rate-Limits; ein zusätzlicher anwendungsseitiger IP-Rate-Limiter ist nicht enthalten. Die Einstellungen des tatsächlichen Supabase-Projekts und der vollständige Auth-/Vercel-E2E-Ablauf sind noch nicht verifiziert.

## 4. Datenbankschema und RLS

Die lokale Migration erstellt die sechs MVP-Tabellen:

- `analytics_projects`
- `analytics_project_members`
- `analytics_integrations`
- `analytics_daily_metrics`
- `analytics_search_queries`
- `analytics_sync_logs`

Wesentliche Eigenschaften:

- Jede Datenzeile ist einem Projekt zugeordnet. Zusammengesetzte Fremdschlüssel binden Integration, Projekt und Provider konsistent aneinander.
- Eindeutige Idempotenzschlüssel umfassen Projekt, Integration und Quelle. Für nullable Suchdimensionen wird `UNIQUE NULLS NOT DISTINCT` verwendet; dafür prüft die Migration PostgreSQL 15 oder neuer.
- Fehlende/unverfügbare Werte bleiben `NULL` und werden zusätzlich durch `data_status` gekennzeichnet; sie werden nicht zu Nullwerten umgedeutet.
- Integrationsdaten enthalten keine API-Secrets oder OAuth-Tokens. Sync-Protokolle speichern nur begrenzte Fehlercodes, keine vollständigen Fehlermeldungen oder Kontaktinhalte.
- RLS ist aktiviert und erzwungen. Projekt- und Analytics-Daten sind für authentifizierte Mitglieder lesbar; die Membership-Policy gibt nur die eigene Mitgliedschaft frei und fragt keine Membership-Tabelle ab, wodurch Rekursion vermieden wird.
- `anon` und `service_role` haben keine Tabellenrechte; `authenticated` erhält ausschließlich `SELECT`. Es gibt keine Browser-Schreibrechte und keine Policy zum Ändern von Rollen.
- Restriktive Policies für alle sechs Tabellen verlangen zusätzlich einen signierten JWT-Claim `aal = aal2`; fehlender Claim und `aal1` verweigern den Zugriff.
- Das Projekt `Anna Filippi Studio` wird in der Migration standardmäßig aktiv angelegt. Es wird jedoch kein Benutzer und keine Membership angelegt.

**Wichtiger nächster Datenbankpunkt:** Da auch `service_role` keine Tabellenrechte erhält, benötigt eine spätere Synchronisierung einen separat geprüften, eng begrenzten serverseitigen Schreibweg (zum Beispiel eine kontrollierte Datenbankfunktion oder gezielte Grants). Dieser Schreibweg ist absichtlich nicht Teil von Phase 2.

Der SQL-Preflight enthält ausschließlich lesende Abfragen. Die pgTAP-Datei enthält Prüfungen zu projektübergreifender Isolation, Rollenmanipulation, anonymem Zugriff, Schreibverboten und nullsicherer Idempotenz.

## 5. Admin-Oberfläche

Übersicht, Integrationen und Einstellungen sind nutzbar. Es werden ausschließlich Empty States gezeigt. Die Bereiche SEO Analytics, Web Analytics, AEO & GEO, Technical SEO, Brand Intelligence, Kundenanfragen und Reports sind als „Geplant“ gekennzeichnet. Die mobile Navigation enthält dieselben Kennzeichnungen.

Es wurden keine öffentlichen SEO-Metadaten, Sitemap-Einträge oder öffentlichen Seiteninhalte geändert. Die bestehende Sitemap wird weiterhin ausschließlich aus den öffentlichen Routen erzeugt.

## 6. Prüfungen und Ergebnisse

| Prüfung | Ergebnis |
|---|---|
| `npm run typecheck` | Bestanden |
| `npm run lint` | Bestanden |
| `npm test` einschließlich Production Build | **122/122 Tests bestanden** |
| Produktionsbuild / Prerendering | Bestanden; öffentliche Seiten und Admin-MPA erzeugt |
| `git diff --check` | Bestanden |
| Admin-Auth-/CSRF-/Proxy-/TOTP-Tests | 13 fokussierte Tests bestanden |
| Responsive Sichtprüfung | Frühere Admin-Shell lokal geprüft; die neue MFA-Einrichtungsansicht wurde nicht separat browserbasiert geprüft |
| pgTAP gegen PostgreSQL | Lokal nach AAL2-Änderung: **31/31 Tests bestanden**; alle sechs Tabellen verweigern AAL1 und fehlenden AAL-Claim; keine Remote- oder Produktionsdatenbank verwendet |
| TypeScript und ESLint nach MFA-Änderung | Bestanden; keine neue Dependency installiert |
| Vercel-Routing-Laufzeit / Preview | Nicht ausgeführt: Vercel CLI ist nicht installiert; es wurde kein Preview-Deployment erstellt |

Die visuelle Prüfung verwendete ausschließlich eine lokale Layoutvorschau mit einer simulierten Sitzung. Diese temporäre Vorschauseite wurde anschließend entfernt. Sie bestätigt **nicht** die Vercel-Request-Time-Sperre.

### Öffentliche Bundle-Größe

Gemessen wurde der von `index.html` geladene JavaScript-Graph einschließlich des von Vite geteilten Chunks:

- Baseline vor der Änderung: **560,53 kB / 174,81 kB gzip**
- Nach der Änderung: **559,50 kB / 173,90 kB gzip**
- CSS einschließlich gemeinsam genutztem Font-CSS: etwa **95,48 kB**, praktisch unverändert zur Baseline von **95,47 kB**

Der Admin-Einstieg lädt seinen eigenen Anwendungscode; der öffentliche Einstieg importiert ihn nicht. Vite teilt React-Code zwischen beiden Einstiegen, ohne die gemessene öffentliche JS-Gesamtgröße zu erhöhen.

`npm audit --omit=dev` meldete **0 Schwachstellen in Produktionsabhängigkeiten**. Der vollständige Audit meldet **8 moderate Hinweise** im Entwicklungsabhängigkeitsbaum, unter anderem zu Vite-/TypeScript-ESLint-Abhängigkeiten. Diese wurden nicht automatisch aktualisiert, da sie außerhalb des Phase-2-Umfangs liegen.

## 7. Offene Sicherheits- und Betriebsrisiken

1. **Request-Time-Guard nicht auf Vercel verifiziert.** Die Konfiguration folgt der offiziellen [Vercel-Routing-Middleware-Dokumentation](https://vercel.com/docs/routing-middleware); der tatsächliche Request-Lauf muss vor Freigabe mit einem Preview geprüft werden.
2. **Keine Remote-Datenbanktests ausgeführt.** Migration und pgTAP wurden in Phase 2.2 nur lokal ausgeführt. Der Remote-Preflight wurde manuell im Dashboard gelesen; Migration und RLS wurden dort nicht getestet.
3. **Kein Owner-Konto/Membership vorhanden.** Es wurden keine Nutzer angelegt. Nach Freigabe muss ein eingeladener Benutzer manuell dem aktiven Projekt zugeordnet werden.
4. **Sicherheit und Recovery noch nicht produktionsreif.** Ein echter lokaler TOTP-Flow ist inzwischen geprüft; nach Faktorentzug blieb jedoch ein zuvor ausgestelltes AAL2-Token zunächst zugriffsberechtigt. Neueinrichtung nach Faktorentzug ist allein mit einer Passwortsitzung möglich. Der lokale Test erzielte bei 200 Fehlanmeldungen kein HTTP 429; die produktive Limit-Konfiguration ist unbekannt. Details und weitere Blocker stehen in Phase 2.4.
5. **Künftige Schreibpfade fehlen.** Die gegenwärtigen Grants lassen keine Analytics-Schreibvorgänge zu; Phase 3 muss einen minimalen, projektgebundenen Writer entwerfen.
6. **Vercel-Kosten sind nicht verifiziert.** Routing Middleware wird laut Vercel über Fluid Compute abgerechnet. Tarif, Freikontingent und erwartete Aufrufe müssen vor einem Preview/Deployment geprüft werden. Es wurde kein kostenpflichtiger Dienst gebucht.
7. **Projektkonfiguration nicht vollständig lokal prüfbar.** Im Repository existiert keine `supabase/config.toml`; Build- und Output-Einstellungen des Vercel-Projekts wurden nicht aus einem externen Dashboard ausgelesen.

## 8. Auswirkungen auf die öffentliche Website

Die öffentliche Sitemap und alle bestehenden Seiten werden weiterhin über den bestehenden Prerendering-Prozess erzeugt. Die Routing-Tests für öffentliche Seiten, SEO-Metadaten, interne Links und Sitemap sind Bestandteil der bestandenen vollständigen Testsuite. Der öffentliche JavaScript- und CSS-Umfang bleibt praktisch unverändert. Der bestehende Google-Search-Analytics-Workflow sowie Kontakt-, Resend-, Upstash- und weitere Backend-Funktionen wurden nicht geändert.

## 9. Benötigte Environment-Variablen

Es wurden keine neuen Variablennamen eingeführt. Für die serverseitige Supabase-Anbindung werden dieselben bereits vorhandenen Namen verwendet:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

Die Werte wurden nicht ausgegeben oder geändert. Ein `service_role`-Schlüssel wird nicht benötigt. Für Vercel müssen die beiden Variablen in den erforderlichen Scopes zur Laufzeit verfügbar sein. Der Admin-Login benötigt zusätzlich die bereits im Projekt verwendeten Variablen `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` und `RATE_LIMIT_SECRET` (mindestens 32 Zeichen). Fehlt die gemeinsame Redis-Konfiguration oder ist sie nicht erreichbar, wird der Login sicher mit HTTP 503 abgewiesen. Diese Werte wurden nicht ausgelesen oder geändert.

## 10. Manuelle Supabase-Einrichtung

Die folgenden Schritte sind **nur eine Anleitung** und wurden nicht ausgeführt:

1. Eine isolierte lokale oder ausdrücklich freigegebene nichtproduktive Supabase-Umgebung verwenden. Im Studio-Repository gibt es keine `supabase/config.toml`; den temporären lokalen Teststack nicht mit einem Remote-Projekt verbinden.
2. Vor einer später freigegebenen Migration `supabase/preflight/analytics_schema_preflight.sql` in einem lesenden Kontext ausführen. PostgreSQL-Version (mindestens 15), Auth-Rollen und gleichnamige Tabellen/Policies prüfen.
3. Erst nach Freigabe die Migration ausschließlich lokal/nichtproduktiv anwenden und die Datenbanktests ausführen, zum Beispiel mit einer lokal eingerichteten Supabase CLI: `supabase db reset` und `supabase test db`. **Nicht gegen Produktion ausführen.**
4. In Supabase Auth öffentliche Registrierung deaktiviert lassen und das erste Konto über den Invite-Flow anlegen. Kein Konto wird durch diese Implementierung automatisch angelegt.
5. Nach erfolgreicher Migration die Projektmitgliedschaft für die eingeladene Person als Administrator in der SQL-Konsole einrichten. Beispiel; `ADMIN_EMAIL_HIER_EINSETZEN` vor dem Ausführen ersetzen:

   ```sql
   insert into public.analytics_project_members (project_id, user_id, role)
   select project.id, auth_user.id, 'owner'
   from public.analytics_projects as project
   join auth.users as auth_user
     on lower(auth_user.email) = lower('ADMIN_EMAIL_HIER_EINSETZEN')
   where project.slug = 'anna-filippi-studio'
   on conflict (project_id, user_id) do nothing;
   ```

6. Die Mitgliedschaft anschließend lesend prüfen. Rollen ausschließlich über die geschützte Datenbankverwaltung vergeben, niemals aus User-Metadaten ableiten. Vor der ersten TOTP-Einschreibung nach unabhängiger Identitätsprüfung die einmalige Freigabe eintragen:

   ```sql
   insert into public.analytics_totp_enrollment_permissions (user_id, authorized_by)
   values ('EINGELADENE_USER_UUID', 'FREIGEBENDE_OWNER_UUID')
   on conflict (user_id) do update
     set authorized_by = excluded.authorized_by,
         authorized_at = clock_timestamp();
   ```

   Die Tabelle ist für Anwendungsrollen gesperrt. Eine spätere Recovery benötigt eine neue, separat autorisierte Freigabe nach der letzten Faktorbestätigung.
7. Für das nichtproduktive Supabase-Projekt TOTP-Einschreibung und -Verifikation aktivieren und mit dem Admin-Login testen. Die Anwendung verlangt AAL2; eine lokale oder Preview-Freigabe ersetzt keine manuelle Prüfung der Auth-Einstellungen.

## 11. Manuelle Vercel-Einrichtung und Preview-Prüfung

1. Im Vercel-Projekt Root Directory, Build Command (`npm run build`) und Output Directory (`dist`) bestätigen. Die Dashboard-Einstellungen wurden nicht ausgelesen.
2. Die bestehende Routing-Middleware-Konfiguration aus `vercel.json` im Projekt prüfen: `proxy.ts`, Matcher `/admin/:path*` und `/admin.html`; keine zusätzlichen Rewrite-Regeln für öffentliche Routen entfernen.
3. Die beiden bestehenden Supabase-Variablen sowie `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` und `RATE_LIMIT_SECRET` nur in einem freigegebenen Preview-Scope verfügbar machen. Keine neuen Google-Credentials oder Secrets anlegen; Login-Limits müssen bei fehlender Redis-Konfiguration geschlossen fehlschlagen.
4. **Vor Deployment Kosten prüfen:** Routing Middleware läuft vor dem CDN-Cache und unterliegt laut Vercel der Fluid-Compute-Abrechnung.
5. Nach ausdrücklicher Freigabe einen Preview-Test durchführen. Prüffälle:
   - Ohne Cookie: `/admin/analytics` leitet zu `/admin/login`.
   - Direkter Aufruf von `/admin.html`: `404`.
   - Login mit gültiger, eingeladener Membership: Dashboard erreichbar.
   - gültiges Konto ohne Membership: `403`; manipulierte User-Metadaten geben keine Rolle.
   - ungültige/abgelaufene Sitzung: kein Dashboardzugriff; Cookie wird entfernt.
   - fremder `Origin` bei POST/DELETE: `403`.
   - Login-/Admin- und Session-Antworten: `private, no-store`; Admin: `X-Robots-Tag: noindex`.
   - Logout beendet die Sitzung; Sitemap enthält keine Admin-Routen.
6. Erst nach erfolgreichem Preview und separater Freigabe über Produktion sprechen. In dieser Phase wurde nichts deployed.

## 12. Nächste Schritte für Phase 3

1. Supabase-Preflight und Migration ausschließlich in einer freigegebenen nichtproduktiven Datenbank verifizieren; pgTAP-Tests ausführen.
2. Owner-Invite und Membership manuell einrichten; TOTP-Einschreibung, Challenge und Auth-Rate-Limits in einer nichtproduktiven Umgebung verifizieren.
3. Vercel-Preview erst nach Kosten- und Umgebungsprüfung freigeben und Request-Time-Sperre, AAL1-Umleitung sowie AAL2-Zugriff real testen.
4. Für Google Search Console einen serverseitigen, projektgebundenen Schreibweg mit minimalen Grants entwerfen. Dabei auf dem vorhandenen OIDC-/Workload-Identity-Workflow aufbauen und `.github/workflows/google-search-analytics.yml` unverändert lassen.
5. Erst danach die GSC-Synchronisierung und Datenqualitäts-/Idempotenztests umsetzen. Keine Migration oder Synchronisierung in Produktion ohne ausdrückliche Freigabe.

## Phase 2.2 – Lokale Migrationstests

**Testumgebung:** Separates temporäres Projekt unter `/tmp/af-analytics-phase2-2/project`; daraus wurde keine Verbindung zu einem Remote-Projekt hergestellt (`linked_project: null`, Datenbankziel `127.0.0.1:54322`). Die Migration und Tests wurden dorthin kopiert; das Projekt enthält keine Kontaktanfragen-Migration. Der bestehende Studio-Arbeitsbaum und das separate FILLANNA-Projekt wurden für die Tests nicht verändert.

- Docker Desktop/Engine: `29.9.3`, ARM64; Docker-VM-Limit `3.825 GiB`.
- Supabase CLI `3.4.0` wurde nur temporär installiert. Das Docker-CLI-Binary war nicht im `PATH`; `docker info` wurde deshalb über das signierte Binary im Docker.app-Bundle ausgeführt.
- Lokale Datenbank: Supabase-Postgres `17.12.0.002` (gleiche Major-Version wie das Remote-Projekt mit PostgreSQL 17.11).
- Aktiv war ausschließlich der lokale PostgreSQL-Container. Gemessene Nutzung nach den Tests: etwa `119.3 MiB`; Auth, REST, Storage, Realtime, Studio und weitere Dienste liefen nicht.
- Trotz Ausschluss wurden Images für einige nicht gestartete Supabase-Dienste (unter anderem Auth, Storage und Realtime) heruntergeladen. Sie liefen nicht als Container; dadurch entstanden keine Cloud-Projektänderungen oder Supabase-Kosten.
- `supabase db reset` meldete ausdrücklich `Target: local stack (127.0.0.1:54322)` und spielte `20261129164100_create_analytics_mvp.sql` erfolgreich ein.
- Der Read-only-Preflight lief anschließend ebenfalls ausschließlich lokal: PostgreSQL `17.12`, Auth-Objekte und lokale Migrationshistorie vorhanden; alle sechs Tabellen in `public`, RLS aktiviert und erzwungen; je Tabelle nur `SELECT` für `authenticated`; keine `analytics_%`-Funktionen. `anon`, `authenticated` und `service_role` hatten `public_schema_usage`; `service_role` zeigte erwartungsgemäß `BYPASSRLS`.
- `supabase test db`: **19/19 Prüfungen bestanden**. Die ursprünglichen 18 Tests prüfen unter anderem projektübergreifende RLS-Isolation, Mitgliedschaftsgrenzen, Idempotenz, Rollenmanipulation, User-Metadaten und anonymen Zugriff.
- Eine zusätzliche temporäre AAL1-Probe bestätigte, dass ein Mitglied mit simuliertem `aal1`-JWT-Claim das Analytics-Projekt lesen kann. Diese Prüfung ist absichtlich so formuliert, dass ein bestandener Test die fehlende AAL2-Sperre **belegt**, nicht die MFA-Sicherheit bestätigt.

**Historische Grenze dieser Phase-2.2-Prüfung:** Der Datenbanktest simuliert Claims und prüft RLS; der Supabase-Auth-Dienst war nicht gestartet. Die zunächst positive AAL1-Probe hatte die fehlende Assurance-Bedingung offengelegt. Phase 2.3 ergänzt die verpflichtenden AAL2-Policies und den serverseitigen Guard; die echten Auth-Token-Upgrades bleiben bis zum separaten E2E-Test offen. Der frühere Sicherheitsbefund zu Finance-Analytics bleibt ebenfalls offen.

**Migrationshistorie:** Die lokale Testumgebung hat ihren eigenen lokalen Migrationszustand; der lokale Preflight bestätigte dort eine Historientabelle. Die im Remote-Preflight fehlende `supabase_migrations.schema_migrations`-Tabelle bleibt ungeklärt und wurde nicht repariert oder verändert. Vor jeder künftigen Remote-Migration muss die tatsächliche Historie unabhängig rekonstruiert und abgeglichen werden; `db push`, `db reset --remote` und Migration-Reparaturen wurden nicht ausgeführt.

## Phase 2.3 – Lokale AAL2-/TOTP-Härtung

- `authorizeAdmin()` prüft nach `auth.getUser()` die Assurance-Stufe. AAL1 wird vor der Membership-Abfrage abgewiesen und je nach TOTP-Status zu Challenge, offener Einrichtung oder Einrichtung geleitet.
- Login, Session-API und geschützte Routen behandeln MFA-Zustände explizit. Das Enrollment-Geheimnis und der QR-Code werden nur in einer `private, no-store`-Antwort und im flüchtigen React-State der Einrichtungsansicht verwendet; sie werden nicht geloggt oder in Web Storage geschrieben.
- Ein noch nicht bestätigter TOTP-Faktor wird beim erneuten Aufruf nicht still entfernt. Die Benutzerin kann ihn mit einem Code bestätigen oder ausdrücklich „Offene Einrichtung verwerfen und neu starten“ wählen.
- Die Migration ergänzt restrictive AAL2-Policies mit `USING` und `WITH CHECK` auf allen sechs Analytics-Tabellen. pgTAP prüft AAL1- und fehlenden-AAL-Claim-Verweigerung für jede Tabelle.
- Validierung: `npm run typecheck`, `npm run lint`, `npm test` (122/122 einschließlich Production Build), `git diff --check` und lokale `supabase test db` (31/31) bestanden. Die Datenbank wurde nur unter `127.0.0.1:54322` zurückgesetzt und geprüft.
- Die lokale CLI startete für diesen Schritt nur PostgreSQL; Auth/Kong wurden nicht als laufende Container bestätigt. Ein echter TOTP-Enrollment-/Challenge-/Token-Upgrade-Test und Vercel-Preview bleiben daher offen. Das temporäre Testprojekt ist nicht mit einem Remote-Projekt verknüpft; das Produktivprojekt und FILLANNA wurden nicht geändert.

## Phase 2.4 – Sicherheitsvalidierung und Vorbereitung

### Umfang und Ergebnisse

Die Testumgebung war ausschließlich `127.0.0.1:54321` und `127.0.0.1:54322` im bestehenden temporären Projekt ohne Remote-Verknüpfung. Es liefen nur PostgreSQL, Auth, REST und Kong. Bei einer Messung belegten sie zusammen rund 266 MiB; sie wurden danach gestoppt. TOTP wurde nur in der temporären lokalen Konfiguration aktiviert und anschließend wieder deaktiviert. Lokale Testkonten und ihre Memberships wurden nach den Tests entfernt; keine Zugangsdaten wurden protokolliert.

| Prüfung | Ergebnis und Grenze |
|---|---|
| Echter lokaler Auth-/TOTP-Ablauf | Passwort-Login führte bei AAL1 zur Einrichtung; Enrollment und TOTP-Verifikation erlaubten AAL2-Zugriff. Nach Logout erforderte die erneute Anmeldung eine neue Challenge, die erfolgreich verifiziert wurde. Die Tests riefen den echten Session-Handler und Auth-Dienst auf, nicht die Browser-Oberfläche. |
| AAL1/AAL2 und RLS | Direkter lokaler REST-Zugriff mit echtem AAL1-Token lieferte kein Projekt; mit AAL2 und Membership das eigene Projekt. `supabase test db`: 31/31, einschließlich fehlendem AAL-Claim und Projektisolation. Der fehlende Claim wurde dort simuliert, nicht durch Auth ausgestellt. |
| Erneuerung | Lokaler Refresh rotierte den Refresh-Token; die erneuerte AAL2-Sitzung blieb für das Mitglied nutzbar. |
| Logout | Die Session-API lieferte nach Logout auch bei Wiedereinsetzen des zuvor kopierten Cookies HTTP 401. Dies ist ein lokaler Test, keine Aussage über alle anderen Sessions oder Deployments. |
| Faktorverlust | Administrative Entfernung eines bestätigten Testfaktors führte **nicht zur sofortigen Sperre des bereits ausgestellten AAL2-Tokens**: Session-API und Proxy lieferten zunächst HTTP 200. Ein anschließender Refresh wurde akzeptiert, lieferte aber AAL1; danach gab die Session-API HTTP 428 zurück. Ein Passwort-Login konnte erneut einen Faktor einrichten. |
| Anmelde-Rate-Limit | 200 lokale Fehlanmeldungen führten zu keinem HTTP 429. Dies belegt nur, dass dieser lokale Test keinen wirksamen Passwort-Limiter nachgewiesen hat; es beweist weder das Fehlen noch die Höhe eines Limits im Cloud-Projekt. Ein zusätzlicher anwendungsseitiger Login-Limiter ist nicht implementiert. |
| QR-Code | Die tatsächliche SDK-Antwort enthält bereits einen Data-URL-Präfix; die API fügt ihn erneut hinzu. Die resultierende Bild-URL ist ungültig. Der manuelle Einrichtungsschlüssel funktionierte im lokalen Test; die QR-Darstellung ist bis zur Korrektur ein Funktionsblocker. |
| Routing | Direkte Aufrufe der Proxy-Funktion wiesen `/admin.html`, unbekannte Pfade, doppelte Schrägstriche, Slash-Endungen und getestete kodierte Varianten mit 404 ab; die vorgesehenen Dashboard-Pfade leiteten ohne Cookie um. Dies prüft **nicht**, ob Vercel seinen Matcher für alle Varianten ausführt oder vorher normalisiert. |
| Vercel und Browser | Kein Deployment und kein echter Vercel-Routingtest; die neue MFA-Ansicht und QR-Darstellung wurden nicht im Browser validiert. |

### Sicherheitsbefunde und Freigabeblocker

1. **Hoch – Faktorentzug sperrt ein vorhandenes AAL2-Token nicht sofort.** Der Guard akzeptiert das aktuelle AAL2 und prüft beim AAL2-Fall nicht den aktuellen Faktorstatus; die RLS verlässt sich ebenfalls auf den JWT-Claim. Bereits gestohlene gültige Tokens eines weiterhin berechtigten Mitglieds können im beobachteten Zeitfenster Zugriff ermöglichen. Die maximale Dauer wurde nicht gemessen. Die sofortige Sperre und die Wirkung auf direkte Datenbankzugriffe müssen vor Produktivfreigabe konzipiert und real getestet werden.
2. **Mittel – Erst- und Wiederherstellungseinschreibung benötigen nur ein gültiges Passwort.** Kennt eine andere Person das Passwort, kann sie im Zeitfenster ohne bestätigten Faktor selbst einen Faktor einrichten. Unabhängige Identitätsprüfung und kontrollierte Freigabe der Neueinrichtung fehlen. Eine Membership-Sperre kann Datenzugriff begrenzen, verhindert aber allein keine ungewollte Faktoreinschreibung.
3. **Mittel – Login-Ratenbegrenzung nicht nachgewiesen.** Die App behandelt HTTP 429 des Anbieters, besitzt aber keinen eigenen Login-Limiter. Der lokale Negativtest erlaubt keine Schlussfolgerung über die Cloud-Konfiguration. Der [Supabase-Rate-Limit-Dokumentation](https://supabase.com/docs/guides/auth/rate-limits) zufolge gilt für Passwort- und Refresh-Grants der Token-Endpunkt; IP-basierte Limits hinter einem serverseitigen Proxy können mehrere Nutzer unter einer Server-IP zusammenfassen. Die tatsächliche Erkennung und Begrenzung muss vor Freigabe in einer isolierten Umgebung verifiziert werden. Keine unüberlegte Weitergabe von IP-Headern oder Einsatz privilegierter Schlüssel.
4. **Funktionsblocker – TOTP-QR-Code doppelt präfixiert.** Vor einem visuellen Enrollment-Test muss die URL korrigiert und mit dem echten SDK und im Browser geprüft werden.
5. **Preview-/Migrationsblocker:** keine bestätigte sichere Vercel-Laufzeit und kein isoliertes Cloud-Testprojekt; Remote-Migrationshistorie fehlt weiterhin. Das Free-Limit von zwei aktiven Projekten ist laut Eigentümerin erreicht. Kein Preview darf auf die Produktionsdatenbank zeigen, solange diese Voraussetzungen ungeklärt sind.

### Zugangswiederherstellung – nur vorbereitet, nicht freigegeben

1. Vorab Zugang zum Supabase-Dashboard getrennt absichern und einen unabhängigen, nicht öffentlich dokumentierten Identitätsprüfungsprozess festlegen. Dashboard-MFA und dessen Recovery-Codes schützen das **Supabase-Konto**; sie sind keine Recovery-Codes für den App-Benutzer.
2. Bei Verlust/Verdacht keine automatisierte Selbstfreischaltung anbieten. Die betroffene Projektmitgliedschaft vor dem Faktorentzug durch eine autorisierte Person sperren; direkte Analytics-REST-Zugriffe und alte AAL2-Tokens müssen dann ebenfalls verweigert werden. Bestehende Benutzersitzungen ausdrücklich widerrufen und auch deren unmittelbare Wirkung prüfen.
3. Erst nach unabhängiger Identitätsprüfung und Sicherung des Passwortkontos den betroffenen Faktor mit einer separat autorisierten administrativen Methode entfernen. Supabase dokumentiert hierfür die serverseitige [Admin-Faktorentfernung](https://supabase.com/docs/reference/javascript/auth-admin-deletefactor). Ein privilegierter API-Schlüssel gehört niemals in Browser, Repository oder Protokolle.
4. Die App sperrt die Neueinschreibung standardmäßig über die dauerhaft gespeicherte TOTP-Faktorhistorie. Erst nach unabhängiger Identitätsprüfung und separater Freigabe durch eine autorisierte Person die Berechtigungstabelle aktualisieren; die Freigabe muss nach dem letzten bestätigten Faktor liegen und wird bei erfolgreicher Verifikation verbraucht. Neue TOTP-Einrichtung und Identität des neuen Faktors unter kontrollierten Bedingungen überprüfen. Erst danach die notwendige Projektmitgliedschaft wiederherstellen und alte sowie neue Sitzungen und direkten REST-Zugriff erneut prüfen.
5. Diese Schritte sind ein Entwurf, **kein getesteter oder freigegebener Recovery-Prozess**. Insbesondere fehlen eine technische Sperre der unautorisierten Neueinschreibung und ein getesteter Sofort-Widerruf. Keine MFA-RLS-Sperre global deaktivieren und keinen `service_role`-Schlüssel in der App verwenden.

### Sicheres Vercel-Preview – manuelle Vorbereitung

1. Kosten und Projekt-/Teamtarif im Vercel-Dashboard prüfen; keine kostenpflichtige Option aktivieren. [Vercel Authentication](https://vercel.com/docs/deployment-protection/methods-to-protect-deployments/vercel-authentication) ist laut Dokumentation auf allen Tarifen verfügbar; Passwortschutz ist laut [Preisübersicht](https://vercel.com/docs/deployment-protection) auf Hobby nicht verfügbar und auf Pro kostenpflichtig.
2. Erst nach ausdrücklicher Freigabe eine isolierte, nichtproduktive Supabase-Umgebung auswählen. Bei ausgeschöpftem Free-Projektlimit ist dafür eine gesonderte Entscheidung nötig; niemals die Produktionsdatenbank als Testersatz verwenden.
3. Vercel Authentication für den Preview-Scope einschalten und Berechtigungen prüfen; keine teilbaren Bypass-Links oder Automations-Bypass-Tokens erstellen. Schutz muss vor dem Deployment aktiv sein; Aliase und etwaige alternative Deployment-URLs mitprüfen. Ein Vercel-Schutz ersetzt nicht den App-Guard.
4. Für den Preview-Scope ausschließlich `VITE_SUPABASE_URL` und `VITE_SUPABASE_PUBLISHABLE_KEY` auf das isolierte Projekt setzen; keine Werte in diesen Bericht, Git oder Logs schreiben. Weitere öffentliche Website-Funktionen brauchen gegebenenfalls bereits bestehende separate Konfiguration; sie dürfen nicht versehentlich auf produktive Schreibdienste zeigen.
5. Nach separater Preview-Freigabe serverseitig alle Routenvarianten prüfen: direkte Shell, kodierte Zeichen/Schrägstriche, Mehrfach-Slashes, Groß-/Kleinschreibung, Dot-Segmente, Slash-Endungen, HEAD/GET, Umschreibungen und direkte API-Aufrufe. Ohne AAL2 darf niemals die geschützte Shell oder Analytics-Daten ausgeliefert werden; Header `private, no-store` und `noindex` sowie Logout und öffentliche Sitemap prüfen. Zusätzlich mit echtem Browser QR-Einschreibung und Mobilansicht prüfen.
6. Vercel-Authentication-Login kann die Prüfung des App-Guards verdecken. Daher Tests nach kontrollierter Vercel-Authentifizierung sowohl ohne App-Sitzung als auch mit AAL1 und AAL2 durchführen; die Schutzschicht nicht öffentlich abschalten.

### Spätere Migration – Backup, Ausführung und Rollback

**Noch nichts ausführen.** Zuerst Blocker beheben, ein isoliertes Preview abnehmen und separat eine Produktionsfreigabe einholen.

1. Das echte Schema und die fehlende Migrationshistorie über die bestehenden Read-only-Preflight-Abfragen erneut prüfen; vorhandene Objekte, Policies, Grants und `kontaktanfragen` dokumentieren. Eine fehlende Historie darf nicht automatisch repariert oder als leere Datenbank interpretiert werden.
2. Ein verschlüsseltes, zugriffsbeschränktes und außerhalb des Repositories gespeichertes Backup mit dokumentiertem Zeitpunkt und Aufbewahrung erstellen. Laut [Supabase-Backupdokumentation](https://supabase.com/docs/guides/platform/backups) sind automatische tägliche Backups für Pro/Team/Enterprise beschrieben; für Free werden regelmäßige eigene Exporte empfohlen. Keine Kosten oder vorhandene Backups voraussetzen.
3. Vorab einen vollständigen, zur konkreten Umgebung passenden Export- und Wiederherstellungsumfang festlegen: Rollen, Schema, Daten, Auth-/Storage-Besonderheiten und getrennte Storage-Objekte sowie nicht von SQL-Dumps erfasste Einstellungen. Ein Datenbank-Dump kann personenbezogene Daten und vertrauliche Konfiguration enthalten. Zugangsdaten nicht in Shell-Historie, Prozessargumente, Git oder Protokolle schreiben.
4. Ein Restore in einer **separaten isolierten** Umgebung ohne Produktionsanbindung üben und Vollständigkeit, Rechte, RLS, Kontaktfunktion sowie Auth-Einstellungen prüfen. Ein Dump allein ist kein Wiederherstellungsnachweis. Ein Cloud-Testprojekt oder kostenpflichtige Funktion wird dafür nicht vorausgesetzt.
5. Wartungsfenster, verantwortliche Person, Abbruchkriterien, Monitoring und Restore-Ziel vereinbaren. Nur die exakt geprüfte Migration anwenden; sie enthält `BEGIN`/`COMMIT`. Kein `db reset --remote`, kein pauschales `db push` und keine automatische Reparatur der Migrationshistorie.
6. Nach einer späteren autorisierten Anwendung RLS, Grants, Membership, AAL1/AAL2, direkte REST-Zugriffe, Kontaktfunktion und Migrationshistorie verifizieren. Bis zur Freigabe der Zugriffstests keinen produktiven Admin-Zugriff öffnen.
7. Rollback vorab separat entwerfen und in der isolierten Umgebung üben: bei unvollständiger Transaktion deren Rollback abwarten; nach Commit Zugriff zuerst sperren und ausschließlich neu angelegte Analytics-Objekte nach Abhängigkeitsprüfung gezielt zurücknehmen oder aus dem verifizierten Backup wiederherstellen. Tabellen wie `kontaktanfragen` niemals löschen oder überschreiben. Ein Rückbau nach produktiver Nutzung kann Analytics-Daten vernichten und benötigt eine eigene Freigabe sowie einen aktuellen Export.

### Quellen und offene manuelle Entscheidungen

- [Supabase TOTP](https://supabase.com/docs/guides/auth/auth-mfa/totp): TOTP ist laut aktueller Dokumentation kostenlos; `aal2`/`aal1` kann einen veralteten JWT nach Faktorentfernung anzeigen.
- [Supabase Sessions](https://supabase.com/docs/guides/auth/sessions): JWT-Lebensdauer und Session-Widerruf müssen getrennt betrachtet werden.
- [Supabase CLI Backup/Restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore): Dumps übertragen nicht automatisch alle Projekteinstellungen oder Storage-Objekte.
- Projektinhaberin: Sicherheitsbefunde priorisieren, isolierte Testumgebung und Wiederherstellungsprozess entscheiden, Kosten und Vercel-Preview-Schutz prüfen; erst danach gesondert Preview und spätere Migration freigeben.

### Nachtrag – Phase 2.4 lokale Nachhärtung (2026-11-30)

Die folgenden Ergebnisse wurden ausschließlich im bereits laufenden, nicht verknüpften lokalen Projekt `/tmp/af-analytics-phase2-2/project` auf `127.0.0.1` bestätigt. Es wurden keine zusätzlichen Container gestartet; aktiv blieben nur Datenbank, Auth, REST und Kong. Keine Produktions-/Remote-Datenbank oder Vercel-Umgebung wurde verändert.

| Prüfung | Bestätigtes Ergebnis |
|---|---|
| Faktorentzug mit echtem Auth-Dienst | Der Integrationstest hat TOTP tatsächlich eingerichtet und verifiziert, danach den Faktor über die Auth-API entfernt und das vorher ausgestellte AAL2-Token wiederverwendet. Session API verweigerte es; der Proxy leitete es zum Login um. |
| Direkte REST-Zugriffe | Vor dem Entzug lieferten alle sechs Analytics-Tabellen je einen Testdatensatz. Nach dem Entzug lieferten direkte REST-Lesezugriffe mit demselben alten Token für alle sechs Tabellen keine Zeilen. Testkonto und Testdaten wurden anschließend entfernt. |
| Passwort-Only-Wiederanmeldung | Ein erneuter Passwort-Login wurde auf MFA-Einrichtung geleitet; der Versuch, danach ohne separate Datenbankfreigabe einen Faktor einzuschreiben, wurde mit HTTP 403 abgewiesen. Faktorhistorie wird über einen Auth-Tabellentrigger gespeichert; Berechtigungen sind nicht für Anwendungsrollen beschreibbar und werden nach erfolgreicher Verifikation verbraucht. |
| Login-Rate-Limit | Serverseitiger gemeinsamer Upstash-Redis-Limiter: maximal fünf Versuche pro normalisiertem Konto und 30 pro vertrauenswürdiger Vercel-Clientadresse innerhalb von zehn Minuten. Redis-Schlüssel enthalten nur HMAC-Digests; fehlende/fehlerhafte Redis-Konfiguration blockiert den Login mit HTTP 503. Atomarität, Limits, 429/Retry-After und Fail-Closed-Verhalten wurden mit einem lokalen Mock getestet; echte Upstash- und gehostete Supabase-Limits wurden nicht kontaktiert. |
| pgTAP | Vollständige aktuelle Suite: **43/43 Assertions bestanden**, einschließlich fehlendem AAL-Claim mit sonst gültigen Session-Claims und physisch gelöschtem Faktor für alle sechs Tabellen. |
| Anwendung und Build | `npm test`: Build erfolgreich, **129 bestanden, 1 opt-in Integrationstest übersprungen**. Der echte lokale Auth-Integrationstest wurde separat ausgeführt: **1/1 bestanden**. `npm run typecheck`, `npm run lint` und `git diff --check` bestanden. |
| TOTP-QR | Doppelte `data:`-Präfixierung wird vermieden; SDK-Data-URLs bleiben unverändert. |
| Preview | Vercel-Routen und Umgebungsanforderungen wurden vorbereitet/dokumentiert. Kein Preview-Deployment; Vercel-CLI fehlt und externe Preview-Schutz-/Kosten-/Routing-Einstellungen sind nicht verifiziert. |

Die Migration `20261130123000_harden_analytics_mfa_recovery.sql` wurde nur in dieser lokalen Testdatenbank ausgeführt; die lokale Migrationshistorie wurde nicht manuell angepasst. Ein künftiger CLI-Reset des temporären Projekts spielt die versionierte Migration erneut ein. Vor einem späteren nichtproduktiven Einsatz muss eine autorisierte Person für die erste Einschreibung eine Berechtigung vergeben (siehe Abschnitt 10); Faktor-Wiederherstellung bleibt ein separater, manuell autorisierter Prozess. Ein produktiver Rollout, eine Preview-Freigabe und eine Remote-Migration benötigen weiterhin eigene Freigaben.
