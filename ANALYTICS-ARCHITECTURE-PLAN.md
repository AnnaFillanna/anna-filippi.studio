# Architekturplan: Analytics & Brand Intelligence

**Projekt:** Anna Filippi Studio
**Stand:** 29. November 2026
**Status:** Architektur-Audit und Planung; keine Implementierung
**Repository:** lokales Projekt `ANNA FILIPPI`, Branch `main`

> Dieser Bericht ist ein Architekturvorschlag, keine Sicherheitszertifizierung,
> Datenschutz- oder Rechtsberatung und keine Bestätigung externer Konten,
> Berechtigungen, Tarife oder produktiver Daten. API-Funktionen und
> Anbieterbedingungen können sich ändern; vor einer späteren Implementierung
> sind sie erneut anhand der verlinkten Dokumentation zu prüfen.

## 1. Zusammenfassung

Das bestehende Projekt ist **keine Next.js-Anwendung**, sondern eine mit Vite
gebaute React-/TypeScript-Website mit React Router, serverseitigem Rendern zum
Build-Zeitpunkt und statischem Prerendering. Vercel stellt außerdem einzelne
Node-Serverless-Handler unter `api/` bereit. Dieser Bestand kann erweitert
werden, ohne die öffentliche Website nach Next.js zu migrieren.

Die zentrale architektonische Einschränkung: Prerendering erzeugt öffentlich
auslieferbares HTML. Ein React-Routen-Guard, `robots.txt` oder `noindex` kann
dieses Dokument nicht zur serverseitig geschützten Route machen. Für den
geforderten Schutz müssen alle Daten- und Schreibzugriffe serverseitig
authentifiziert und autorisiert werden. Wenn auch der HTML-Endpunkt nur nach
Anmeldung erreichbar sein soll, benötigt die Admin-Route zusätzlich eine
verlässliche Request-Time-Schranke auf Vercel oder einen separat serverseitig
ausgelieferten Dashboard-Einstieg. Diese Vercel-Integration ist vor der
Implementierung mit einem geschützten Preview-Prototyp zu verifizieren.

Supabase JS ist als Abhängigkeit und Client-Vorbereitung vorhanden. Der
Browser-Client verwendet ausschließlich die öffentlichen Vite-Variablen und
schaltet persistente Sessions derzeit ab. Im untersuchten Anwendungscode gibt
es keinen Login, keine Admin-Rolle und keine Analytics-Abfragen. Die
Datenbanktypen sind ausdrücklich leer. Eine lokale Migration für
`kontaktanfragen` liegt vor; ob sie auf einer Datenbank ausgeführt wurde, ist
nicht belegt. Die aktive Kontaktzustellung nutzt Resend und Upstash statt
Supabase.

Es gibt bereits einen wöchentlichen Google-Search-Console-Workflow. Er
authentifiziert sich mit GitHub OIDC/Google Workload Identity und erzeugt
Berichte und CSV-Artefakte, schreibt aber nicht in Supabase und betreibt kein
Dashboard. Er ist eine nützliche vorhandene Grundlage; sein Anzeigename
„Anna Google Analytics“ darf nicht mit einer GA4-Integration verwechselt
werden.

**Empfohlenes MVP:** ein Projekt (Anna Filippi Studio), ein bis zwei
administrative Konten, GSC-Tageswerte und begrenzte Query-/Seitenberichte,
manuell bestätigte monatliche Anfrage-Zähler ohne Nachrichtentexte,
Integrations-/Synchronisationsstatus sowie optionale PageSpeed-Snapshots.
GA4-Tracking, Wettbewerbsdaten, OpenSEO-Abfragen und automatische
AI-Visibility-Daten gehören wegen Consent-, Kosten- und/oder
API-Verfügbarkeitsfragen nicht in die erste Lieferung.

Keine Quellcodeänderung, Installation, Migration, Supabase-Änderung,
Umgebungsvariablenänderung, produktive Datenabfrage oder -änderung, kein
Commit, Push oder Deployment wurde für diesen Bericht vorgenommen.

## 2. IST-Analyse

### 2.1 Stack und Auslieferung

| Bereich | Bestand | Konsequenz für die Erweiterung |
|---|---|---|
| UI | React 19, React Router 7, TypeScript 5.7, Vite 6 | Dashboard als bestehendes React-Feature integrierbar; kein Next.js voraussetzen. |
| Styling | SCSS Modules und gemeinsame Variablen in [`src/styles/variables.scss`](./src/styles/variables.scss) | Bestehende Tokens, insbesondere Bordeaux, Ivory, dunkle Schrift und definierte Typo-/Abstandsvariablen nutzen. |
| Build / SSR | [`scripts/build.mjs`](./scripts/build.mjs) baut Client und Server-Renderer und rendert die Seiten aus [`src/routes.ts`](./src/routes.ts) in statische HTML-Dateien. [`src/App.tsx`](./src/App.tsx) unterscheidet Server- und Browser-Router. | Build-Prerendering ist keine Request-Time-Authentifizierung. Eine Admin-Seite darf nicht versehentlich als öffentliche Sitemap-Seite aufgenommen werden. |
| Hosting | [`vercel.json`](./vercel.json) enthält Routen-/Redirect-Konfiguration; Serverless-Handler liegen unter `api/`. Keine Cron-Konfiguration in der geprüften Vercel-Datei. | Bestehende Vercel-Functions sind die naheliegende API-Erweiterung. Cron wäre eine neue, separat abzustimmende Konfiguration. |
| Serverless | [`api/contact.js`](./api/contact.js), [`api/legal.js`](./api/legal.js), [`api/project-ratings.js`](./api/project-ratings.js), [`server/contact-delivery.js`](./server/contact-delivery.js) | Vorhandene Muster umfassen Input-Limits, Allow-Lists, Origin-Prüfung, Rate-Limits, Timeouts und `no-store`; ein wiederverwendbarer Admin-Auth-Guard existiert nicht. |
| Supabase | `@supabase/supabase-js` ist installiert; [`src/lib/supabase/client.ts`](./src/lib/supabase/client.ts) erzeugt den Browser-Client verzögert und deaktiviert Session-Persistenz/Refresh. | Das ist noch keine Auth- oder Server-Integration. Server-Session-Verifikation muss eigens entworfen werden. |
| Schema | [`src/lib/supabase/database.types.ts`](./src/lib/supabase/database.types.ts) ist absichtlich leer. | Kein verlässlicher Datenbank-Snapshot. Typen erst nach freigegebener Migration generieren. |
| Migration | [`supabase/migrations/20261021000100_create_kontaktanfragen.sql`](./supabase/migrations/20261021000100_create_kontaktanfragen.sql) enthält einen vorbereiteten, restriktiven Entwurf mit RLS, Grants und Prüfungen. | Datei vorhanden bedeutet nicht, dass die Migration produktiv angewendet wurde. Nicht als vorhandenes Live-Schema behandeln. |
| Kontakt | Die aktive Anfrage wird serverseitig an Resend übergeben; Upstash dient Rate-Limit-/Idempotenzzuständen. Die Kontaktzustellung speichert den Anfrageinhalt nicht in einer Analytics-Tabelle. | Kein verlässlicher historischer Anfragezähler aus Supabase vorhanden. Inhalte nicht nachträglich zu Analytics-Rohdaten machen. |
| Tests | `node:test`-basierte Suite; `npm test` führt Routing- und vorhandene `.test.mjs`-Tests aus und baut zuvor. `npm run typecheck`, `npm run lint`, `npm run build` vorhanden. | Neue Handler, Parser, RLS-Regeln und Zeiträume brauchen gezielte Tests; für RLS zusätzlich Datenbank-Policy-Tests in einer getrennten Testumgebung. |
| Charts | Keine Chart-Bibliothek in [`package.json`](./package.json). | Keine bestehende Analytics-Chart-Abhängigkeit, die übernommen werden könnte. |

### 2.2 Routing, SEO und öffentliche/private Trennung

`src/routes.ts` verwaltet die öffentlichen Seitentitel und Beschreibungen.
`scripts/build.mjs` rendert die dort gelisteten Seiten und erstellt daraus
`dist/sitemap.xml`. Die vorhandenen Seiten sind öffentliche Inhalte; ein
geschützter Admin-Bereich ist in der untersuchten Routenstruktur nicht
implementiert.

Bei einer späteren Erweiterung müssen deshalb **öffentliche Sitemap-Routen**
und **interne App-Routen** ausdrücklich getrennt werden. Keine Admin-Route in
die anonyme `pages`-Sammlung aufnehmen, aus der Build-Sitemap und Metadaten
abgeleitet werden. Für `/admin/*` zusätzlich `X-Robots-Tag: noindex, nofollow`
bzw. entsprechendes Meta setzen und aus der Sitemap ausschließen. Ein
`Disallow` in `robots.txt` kann ergänzen, ist aber keine Zugriffskontrolle.

### 2.3 Supabase, Auth und Environment-Variablen

In der untersuchten Anwendung gibt es keinen Aufruf von Supabase Auth,
`getUser`, `signInWithPassword`, serverseitigem Supabase-Client oder
Service-Role-Key. Keine öffentliche Registrierung oder Admin-Berechtigung ist
im Frontend implementiert. Die bestehende Datenbank-Migration entzieht
öffentlichen Rollen bewusst Rechte auf die dort beschriebene Tabelle; sie
belegt keine globale Konfiguration der Supabase-Projektrollen.

**Nur Variablennamen und ihre Verwendung wurden geprüft.** `.env.local`-Werte,
Vercel-Werte, GitHub-Variable-Werte, Schlüssel und Tokens wurden nicht
ausgelesen oder in diesen Bericht übernommen.

| Variablenname(n) | Verwendung im Projekt |
|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Öffentliche Build-/Browser-Konfiguration des Supabase-Clients; laut Clientprüfung keine geheimen Server-Schlüssel. |
| `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_SERVICE_ACCOUNT` | GitHub-Repository-Variablen für Google Workload Identity im bestehenden GSC-Workflow. |
| `RESEND_API_KEY`, `CONTACT_EMAIL_FROM`, `CONTACT_EMAIL_TO`, `CONTACT_FROM`, `CONTACT_TO`, `CONTACT_ENABLED`, `CONTACT_ALLOWED_ORIGINS` | Serverseitige Kontaktzustellung und Freigabe/Absenderkonfiguration. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `UPSPLASH_REDIS_REST_TOKEN`, `RATE_LIMIT_SECRET` | Redis-Verbindung, bestehender Schreibschutz-/Rate-Limit-/Idempotenzablauf. `UPSPLASH_...` ist ein Kompatibilitätsalias im Code. |
| `PROJECT_RATINGS_ENABLED`, `PROJECT_RATINGS_ALLOWED_ORIGINS`, `PROJECT_RATINGS_SECRET` | Serverseitige Projektbewertungen. |
| `IT_RECHT_API_TOKEN`, `IT_RECHT_STORAGE_PREFIX` | Serverseitige IT-Recht-Integration und Redis-Schlüsselpräfix. |

Für Analytics wird **keine** neue Variable jetzt eingerichtet. Später
erforderliche Zugangsdaten müssen ausschließlich serverseitig und getrennt
nach Preview/Production hinterlegt werden. Insbesondere niemals einen
Supabase-Secret-/Service-Role-Key mit `VITE_` exponieren.

### 2.4 Bereits vorhandene GSC- und Qualitätsautomatisierung

Der Workflow [`.github/workflows/google-search-analytics.yml`](./.github/workflows/google-search-analytics.yml):

- läuft wöchentlich und manuell;
- nutzt GitHub OIDC und Google Workload Identity mit dem Scope
  `webmasters.readonly`, keinen im Workflow hinterlegten privaten
  Google-Schlüssel;
- wählt eine verifizierte Property aus einer expliziten Allow-List;
- fragt Kennzahlen für zwei Siebentageszeiträume sowie Query- und Page-Dimension
  ab;
- begrenzt Query-/Page-Auszüge aktuell auf 100 Zeilen;
- lädt CSV/Markdown als Actions-Artefakte mit 30 Tagen Aufbewahrung hoch;
- persistiert nichts in Supabase und stellt keinen Dashboard-Endpunkt bereit.

Der Workflow-Endpunkt verwendet aktuell `date.today()` und wartet drei Tage
vor dem GSC-Enddatum. GSC-Datumsgrenzen sind laut API-Dokumentation Pacific
Time (UTC−7/−8); der tägliche Scheduler für neue Synchronisierung muss diese
Provider-Zeit explizit berücksichtigen. Keine aus einem Top-100-CSV
berechneten Summen als vollständige Site-Summen ausgeben.

### 2.5 Ist-Sicherheitsmerkmale und Grenzen

In den vorhandenen Serverless-Handlern sind unter anderem
Request-Größenlimits, Datenvalidierung, Methoden-Allow-Lists, Origin-Prüfungen,
Rate-Limits, begrenzte externe Requests, `Cache-Control: no-store` und
serverseitige Verwendung von Provider-Zugangsdaten sichtbar. Die
Kontaktzustellung vermeidet das Loggen von Nachrichteninhalten und
Infrastrukturfehlern. Dies sind gute Muster, ersetzen aber nicht:

- eine gemeinsame, getestete Authentifizierungs-/Autorisierungsfunktion;
- eine Mitgliedschaftsprüfung für jedes Projekt;
- geschützte Admin-HTML-Auslieferung, falls die Route selbst nicht öffentlich
  erreichbar sein soll;
- RLS und passende SQL-Grants auf **jeder** Analytics-Tabelle;
- Tests für Zugriff über API, SQL-/Data-API und unterschiedliche Rollen.

## 3. Empfohlene Zielarchitektur

### 3.1 Prinzipien

1. **Ein Projekt im MVP, Schema projektfähig:** Jede Kennzahl und jeder Lauf
   gehört verpflichtend zu einem `project_id`.
2. **Dashboard ist lesend:** Provider-Abfragen und privilegierte
   Schreiboperationen laufen serverseitig; der Browser erhält nur
   aggregierte, für die angemeldete Person freigegebene Daten.
3. **RLS plus Grants:** Policies allein genügen nicht. Tabellenzugriffe,
   Views, Funktionen und Rollenrechte separat minimal vergeben.
4. **API- und Quelltrennung:** GSC, GA4, Bing, PSI, manuelle Werte und spätere
   AI-Visibility bleiben im Datenmodell als getrennte Quellen erkennbar.
5. **Idempotente Läufe:** Wiederholte Tage/Zeiträume werden über eindeutige
   Constraints und Upserts ersetzt, nicht doppelt addiert.
6. **Fehlend ist nicht Null:** `NULL`, `no_data`, `partial`, `stale`,
   `unavailable` und numerischer Wert `0` sind unterscheidbar.
7. **Datenminimierung:** Aggregierte Messwerte statt Besucherkennungen,
   Roh-IP-Adressen, vollständiger Kontaktanfragen oder unnötiger Antworttexte.
8. **Keine unfreigegebenen laufenden Kosten:** externe SEO-/KI-Lookups erst
   nach expliziter Budgetfreigabe.

### 3.2 Authentifizierung und Autorisierung

**Authentifizierung:** Supabase Auth mit privater, serverseitig verwalteter
Sitzung. Für SSR-/Cookie-Sitzungen dokumentiert Supabase `@supabase/ssr`.
Jeder Server-Handler muss den Cookie-/Bearer-Sessionkontext serverseitig
validieren (z. B. `getUser`/`getClaims` nach aktueller Supabase-Empfehlung);
ein vom Browser gelieferter User-Name, eine `user_metadata`-Rolle oder eine
lokal gespeicherte Sessionbehauptung ist keine Autorisierung.

**Autorisierung:** Eine Datenbanktabelle für Projektmitgliedschaften mit
serverseitig geprüfter Rolle. Für das erste Studio-Projekt nur
explizit eingeladene Admin-Konten; Signup deaktivieren, Benutzer manuell
einladen/erstellen und MFA für Admins aktivieren, sofern der ausgewählte Tarif
und Auth-Modus dies unterstützen. Rollen niemals aus frei änderbaren
Nutzer-Metadaten beziehen.

**Wichtige Entscheidung für diese Vite-/Static-Site:** Es gibt keinen
eingebauten Next.js-Middleware- oder SSR-Request-Guard. Ein statischer
Admin-Shell ohne Daten kann zwar clientseitig angezeigt werden; sie ist dann
aber nicht selbst „nur für angemeldete Nutzer erreichbar“. Serverseitige
Prüfung jedes API-Aufrufs schützt die Daten, erfüllt jedoch nicht die strengere
Anforderung, dass auch der HTML-Endpunkt autorisierte Anfragen voraussetzt.
Vor Phase 2 sind daher zwei Optionen in einem Vercel-Preview zu bewerten:

- **Bevorzugt bei striktem Routenschutz:** Request-Time-Gate für `/admin/*`
  über einen für dieses Vite-Projekt tatsächlich unterstützten Vercel-Handler
  bzw. separat serverseitig ausgelieferten Dashboard-Einstieg. Der Gate prüft
  Session und Admin-Rolle vor Auslieferung des Shells. Keine Annahme über
  Next.js-Middleware treffen.
- **Kleinster Eingriff, aber schwächere Seitenverbergung:** öffentliche,
  datenfreie statische Shell mit `noindex`, während jede Daten-API
  serverseitig streng geschützt wird. Das ist nur akzeptabel, wenn der
  Auftraggeber ausdrücklich bestätigt, dass die Shell öffentlich abrufbar
  sein darf.

In beiden Optionen gilt: Jede interne API wird unabhängig von der UI geschützt.
Auth- und Analytics-Antworten erhalten `Cache-Control: private, no-store`;
keine CDN-Caches für Nutzer-Sitzungen. Schreibende Requests benötigen
CSRF-Schutz (SameSite-Cookie plus Origin-Prüfung oder gleichwertig),
strikte Schema- und Zeitraumvalidierung, Rate-Limits und auditierbare,
geheimnisfreie Fehlerprotokolle.

### 3.3 Komponenten und Datenfluss

```text
Browser (Admin-UI)
   │ sichere Sitzung; keine Provider-Schlüssel
   ▼
Admin-Route / API-Gate ─── Auth-Prüfung ─── Projektmitgliedschaft/Rolle
   │
   ├── Dashboard-API ─── Supabase Postgres + RLS
   │
   └── Sync-API / geplanter Job
          ├── Google Search Console
          ├── optional GA4 / Bing / PageSpeed
          └── validierte Upserts + Sync-Protokoll
```

Der Dashboard-Request fragt nur gespeicherte, bereits normalisierte
Aggregationen ab. Kein Provider-API-Aufruf pro Seitenaufruf. Ein
Synchronisierungsjob ruft externe APIs mit begrenzter Parallelität auf,
validiert ihre Antworten und schreibt transaktional/ idempotent.

## 4. Vorgeschlagene Ordnerstruktur

Die Struktur ist ein Vorschlag, kein angelegter Code. Sie berücksichtigt
bestehende Root-`api/`, `src/`, `server/` und `supabase/`-Konventionen.

```text
api/
  admin/
    session.ts                 # Session-/Rollenprüfung oder Login-Status
    analytics-overview.ts      # nur autorisierte, aggregierte Antwort
    search-performance.ts
    integrations.ts
  cron/
    analytics-sync.ts          # geplanter Aufruf; eigener Cron-Secret-Guard
src/
  features/
    admin-analytics/
      pages/
      components/
      charts/
      api/
      types.ts
      *.module.scss
  lib/
    auth/
      server-session.ts
      require-analytics-role.ts
    supabase/
      client.ts                # bestehender öffentlicher Client erhalten
      server.ts                # neuer server-only Client, falls freigegeben
    analytics/
      validation.ts
      repository.ts
      sync/
        common.ts
        gsc.ts
        ga4.ts                 # spätere Phase
        bing.ts                # spätere Phase
        pagespeed.ts
server/
  analytics/
    sync-runner.ts             # provider-agnostische Orchestrierung
    lock.ts
supabase/
  migrations/
    <timestamp>_analytics_schema.sql
  tests/
    analytics_rls.test.sql
```

Die vorhandenen API-Dateien sind JavaScript; TypeScript-Dateien im
Vercel-Functions-Kontext und deren Build-Verhalten müssen vorab mit dem
aktuellen Vercel-Projekt verifiziert werden. Keine TypeScript-Syntax in
Produktionshandlern voraussetzen, bis dieser Buildpfad geprüft ist.
`database.types.ts` wird nach bestätigter Migration aus der tatsächlichen
Testdatenbank generiert.

## 5. PostgreSQL-Schemaentwurf

### 5.1 MVP-Tabellen

| Tabelle | MVP-Felder (Vorschlag) | Eindeutigkeit / Zweck |
|---|---|---|
| `analytics_projects` | `id uuid PK`, `slug`, `name`, `primary_domain`, `timezone`, `status`, `created_at`, `updated_at` | Ein Studio-Projekt; Domain und Zeitzone explizit. `slug` eindeutig. |
| `analytics_project_members` | `project_id FK`, `user_id FK auth.users`, `role`, `created_at` | Zusammengesetzter PK `(project_id, user_id)`. Rollen nur `owner`, `admin`, ggf. später `viewer`. |
| `analytics_integrations` | `id`, `project_id FK`, `provider`, `external_property_id`, `status`, `granted_scopes`, `safe_config jsonb`, `last_attempt_at`, `last_success_at`, `created_at`, `updated_at` | Eindeutig `(project_id, provider, external_property_id)`. Nur Metadaten, **keine** API-Secrets/Tokens. |
| `analytics_daily_metrics` | `id`, `project_id`, `source`, `metric_key`, `metric_date date`, `value numeric NULL`, `unit`, `dimensions jsonb`, `dimensions_key`, `data_status`, `source_updated_at`, `synced_at` | Eindeutig `(project_id, source, metric_key, metric_date, dimensions_key)`. Für GSC-Impressionen, Klicks, Aggregat-CTR/Position; dimensions-basiert. |
| `analytics_search_queries` | `id`, `project_id`, `source`, `metric_date`, `query text NULL`, `page_url text NULL`, `country`, `device`, `clicks`, `impressions`, `ctr`, `avg_position`, `synced_at` | Eindeutig über Projekt, Quelle, Datum und normalisierte Dimensionen. `query NULL` zulassen, wenn Quelle/anonymisierte Abfrage keinen Query-Wert liefert. |
| `analytics_sync_logs` | `id`, `project_id`, `integration_id`, `source`, `period_start`, `period_end`, `status`, `rows_received`, `rows_upserted`, `started_at`, `finished_at`, `error_code`, `error_summary` | Ein Lauf je Versuch; eindeutige Lauf-ID. Keine Tokens, Response-Bodies, personenbezogenen Inhalte oder vollständigen Request-Header. |

**Direkt nach MVP oder bei konkretem Bedarf:**

- `analytics_page_performance`: PSI-Snapshots mit Projekt, URL,
  `strategy/device`, Messzeit, Lighthouse-Version, Lab-/Field-Kennzeichnung,
  Kategorien und nullable Core-Web-Vitals. Kein täglicher Messwert vortäuschen,
  wenn nur ein einzelner Snapshot existiert.
- `analytics_traffic_sources`: GA4-Zeitreihen nach freigegebenen
  Source/Medium-/Channel-Gruppen, Sessions und konfigurierte Key Events.
- `analytics_backlinks`: Bing-/Drittanbieter-Linkdaten mit Quelle, Abrufzeit,
  URL-Hash oder normalisiertem Ziel, wenn das Datenmodell später tatsächlich
  benötigt wird.
- `analytics_ai_visibility`: dokumentierte API-/Export- oder manuelle
  Beobachtungen mit Plattform, Zeitraum, cited URL, Query-Sample und
  Erfassungsmethode. Nicht als automatisierte Bing-Daten ausgeben, solange
  kein offizieller Zugriff bestätigt ist.

### 5.2 Constraints und Indizes

- `project_id NOT NULL` und Fremdschlüssel auf jeder projektspezifischen
  Tabelle; keine globale Zeile ohne Projektkontext.
- `CHECK` für Quelle, Status, nichtnegative Klicks/Impressionen, gültigen
  Gerätewert und erlaubte Rollen; CTR-Speichereinheit eindeutig dokumentieren
  (z. B. Anteil `0..1`, Anzeige als Prozent).
- `value` bleibt nullable. „Keine Daten“, API-Ausfall oder fehlender
  Quellwert nicht mit numerischer Null gleichsetzen.
- Unique Keys für Upsert/Replay-Sicherheit; Dimensionen deterministisch
  kanonisieren. `jsonb` allein nicht als willkürlichen Unique-Key verwenden.
- Indizes mindestens auf `(project_id, source, metric_date)`,
  `(project_id, metric_date)`, `(project_id, query)` und
  `(integration_id, started_at desc)`.
- Query- und URL-Dimensionen können personenbezogene Inhalte enthalten:
  kurze Speicherfristen/Maskierung festlegen und Parameter- bzw.
  Querystring-Bestandteile aus URLs entfernen.
- Projektdatenlöschung mit dokumentierter Aufbewahrung und expliziter
  Bestätigung; `ON DELETE CASCADE` erst nach Prüfung des Löschkonzepts wählen.

### 5.3 RLS und Rollenrechte

- RLS auf **jeder** exponierten Tabelle aktivieren; Grants ebenfalls
  ausdrücklich auf das notwendige Minimum reduzieren.
- `analytics_projects` und Kindtabellen für `authenticated` nur dann lesbar,
  wenn `auth.uid()` Mitglied des jeweiligen Projekts ist.
- Membership-Policies so gestalten, dass Nutzer keine eigene Rolle erhöhen,
  keine fremden Mitglieder anlegen und keine Admin-Rolle selbst vergeben
  können. Benutzerverwaltung nur über kontrollierten Admin-/Serverprozess.
- Schreibrechte für Importdaten im MVP nur dem vertrauenswürdigen
  Synchronisierungspfad geben. Dashboard-Admins erhalten keine allgemeine
  SQL- oder Tabellen-Schreibberechtigung auf Rohimporten.
- Admin-/Integrations-Tabellen nicht öffentlich über `anon` lesbar machen.
  Supabase `service_role` umgeht RLS und bleibt strikt serverseitig; nie als
  Browser-Client-Schlüssel verwenden.
- Views und `SECURITY DEFINER`-Funktionen separat prüfen, da sie RLS
  unbeabsichtigt umgehen können. Fester `search_path`, minimale Grants,
  keine generischen „read all projects“-Funktionen.
- Migrationen zunächst in einer getrennten Entwicklungs-/Staging-Datenbank
  ausführen. Tests für `anon`, Admin des Projekts, Nichtmitglied und später
  Admin eines anderen Projekts müssen sowohl erlaubte als auch verbotene
  Lese-/Schreibzugriffe beweisen.

Supabase weist ausdrücklich darauf hin, dass Policies und SQL-Grants
zusammenwirken; RLS beseitigt bereits erteilte Tabellenrechte nicht
[Dokumentation](https://supabase.com/docs/guides/database/postgres/row-level-security).

## 6. API-Integrationsmatrix

### 6.1 Datenquellen

| Quelle | Bestätigte API-/Datenmöglichkeiten | Authentifizierung / Rechte | Limits, Aktualität und Kosten | Empfehlung |
|---|---|---|---|---|
| **Google Search Console** | `POST .../sites/{siteUrl}/searchAnalytics/query`; Datum, Query, Seite, Land, Gerät und Suchtyp; Klicks, Impressionen, CTR, durchschnittliche Position. Offizielle API warnt, dass nicht zwingend alle Zeilen geliefert werden und bevorzugt Top-Zeilen zurückkommen. | OAuth 2.0; Scope `webmasters.readonly` ist für den MVP ausreichend. Google-Konto/Servicekonto braucht Berechtigung auf bestätigter Property. Bestehender GitHub-Workflow nutzt OIDC/Workload Identity. | API-Datumswerte sind Pacific Time. Daten typischerweise nach 2–3 Tagen verfügbar. `rowLimit` höchstens 25.000 pro Anfrage; `startRow`-Pagination möglich, aber interne Such-/Datengrenzen bedeuten keine Garantie vollständiger Queries. API-/Property-Kontingente beachten. Separate kostenpflichtige GSC-Abogebühr ist nicht dokumentiert; Google-Quota und GitHub-/Hostingkontingente dennoch prüfen. | **MVP-Priorität 1.** Bestehenden Workflow nicht parallel neu erfinden: entscheiden, ob er kontrolliert um eine DB-Übergabe erweitert oder durch serverseitigen Job ersetzt wird. Täglich mit 3-Tage-Verzug abrufen; letzte 7 Tage idempotent nachladen. |
| **Google Analytics Data API (GA4)** | `POST https://analyticsdata.googleapis.com/v1beta/properties/{property}:runReport`; `runRealtimeReport` für Realtime. Metriken u. a. Nutzer, Sessions, Source/Medium, Key Events; gleiche Berichtsdatenbasis wie GA4-Berichte und deren Reporting Identity. | OAuth 2.0; Konto/Servicekonto benötigt GA4-Lesezugriff auf Property; Google Cloud-Projekt und aktivierte API erforderlich. Secrets nur serverseitig. | Standard-Property: Core-Quota 200.000 Tokens/Tag, 40.000/Stunde/Property, 14.000/Stunde/Projekt/Property; komplexe Reports verbrauchen mehr, Limits können sich ändern. GA4 ist im Standardangebot kein eigenständiger Analytics-API-Aufpreis; Konto-/Cloud-/Implementierungskosten separat prüfen. Daten können verzögert/thresholded sein; aktuelle Verfügbarkeit pro Property prüfen. | **Spätere Phase.** Kein Tracker im aktuellen Code nachgewiesen. Erst Zweck, Consent, GA4-Property, Consent-Modus und Key-Event-Definition klären. |
| **Bing Webmaster API** | Microsoft dokumentiert Search-/Indexdaten: Rank & Traffic Stats, Link Details, Keyword Details und Crawl Stats. REST-APIs verwenden; Microsoft kündigt für Legacy SOAP/POX den Ruhestand zum 31.08.2026 an. | Microsoft dokumentiert OAuth 2.0 als empfohlen und alternativ einen API-Key für verifizierte Bing-Webmaster-Sites. OAuth: registrierte App, redirect URI und serverseitig verwahrter Client-Secret/Refresh-Token. Die alte API-Key-Dokumentation nennt einen benutzerweiten Key. | Im untersuchten offiziellen aktuellen Überblick keine belastbare numerische API-Quota für Reporting-Reads gefunden. Keine Rate-Limit-Zahl erfinden; Portal/API-Antworten überwachen. Kosten eines kostenpflichtigen API-Abos sind nicht dokumentiert; Verfügbarkeit und Bedingungen prüfen. Datenlatenz je Bericht im Portal beobachten. | **Phase 5 optional.** Vorher Site verifizieren, REST-Endpunkte und konkrete Metriken im aktuellen Referenzbereich bestätigen; OAuth bevorzugen und Legacy-SOAP-Beispiele nicht übernehmen. |
| **PageSpeed Insights API** | `GET https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed`, URL plus `strategy=mobile|desktop`, Lighthouse-Kategorien; Response enthält `lighthouseResult`, `analysisUTCTimestamp`, `loadingExperience` und `originLoadingExperience`. Letztere können CrUX-Felddaten enthalten. | Google-Cloud-Projekt/aktivierte API und aktuelle Zugriffsmethode prüfen. Die Methodendokumentation nennt den OAuth-Scope `openid`; API-Key-/Cloud-Quota-Einstellungen vor Umsetzung in der Google Cloud Console verifizieren. Öffentliche Ziel-URL einschränken auf die konfigurierte Projekt-Domain. | Methodenseite dokumentiert keine stabile Kosten-/Quota-Zahl; konkrete Projektkontingente vor Automatisierung prüfen. Lighthouse ist ein einzelner Lab-Lauf, nicht Web-Vitals-Felddaten. CrUX liefert nur verfügbare, aggregierte Felddaten; URL-/Origin-Fallback und fehlende Werte sichtbar machen. Kein Abo in diesem Plan vorausgesetzt. | **MVP optional/später.** Zunächst monatlich oder wöchentlich für begrenzte Kernseiten und mobile Strategie; Snapshots mit Messzeitpunkt und Laufversion speichern. Kein Aufruf bei jedem Dashboard-Load. |
| **Supabase / interne Kennzahlen** | Eigene Postgres-/Data-API-Abfragen für gespeicherte Analytics-Werte; optional eigener, aggregierter Anfragezähler. Der derzeitige Kontaktversand speichert die Nachricht nicht in Supabase. | Supabase Auth/JWT plus RLS für Dashboard-Lesezugriff. Server-Sync verwendet eng beschränkten Serverzugriff; Service-Role nur im Backend, falls überhaupt notwendig. | Nicht externer Analytics-Provider; Last/Kosten abhängig vom unbekannten Supabase-Tarif, Datenbankgröße und Funktionsverbrauch. Keine Auskunft über aktuelle Projekt-/Tarifwerte im Audit. | **MVP:** Dashboard-Metriken aus eigener Datenbank. Kundenanfragen zunächst manuell als Monatsaggregat ohne personenbezogene Details erfassen oder erst nach Freigabe minimalen Zähler integrieren. |
| **OpenSEO** | Der Name ist mehrdeutig. Falls `openseo.gg` gemeint ist: veröffentlichte REST-API mit Bearer API-Key; Lookup-Katalog enthält u. a. Keyword-/SERP-/Domain-/Backlink-/On-Page-/Lighthouse-/AI-Compare-Funktionen. Google-Search-Console-Verbindung ist laut API-Doku kostenlos, kostenpflichtige Lookups nicht. | API-Key wird als `Authorization: Bearer ...` gesendet und handelt im Namen des Kontos; Schlüssel serverseitig und widerrufbar halten. Drittanbieter-Provider-Schlüssel (in der Doku YepAPI) wird zusätzlich im OpenSEO-Konto verwaltet. | Lookup-Kosten sind abhängig von Funktion/Umfang; Dokumentation bietet `dryRun=1`, `maxCostUsd` und Ausgabenlimit. Beispielpreise der API-Doku sind Beispiele und kein verbindlicher Gesamtpreis. KI-Läufe können token-/anfragebasiert kosten. | **Nicht Teil des kostenneutralen MVP.** Zuerst Produkt eindeutig bestätigen, DPA/Datenschutz und konkrete Datenquellen prüfen, Nutzungskosten deckeln und eine manuelle Budgetfreigabe einholen. |
| **Bing AI Performance** | Offizielle Ankündigung beschreibt im Bing Webmaster Tools Public Preview Citation-Gesamtzahlen, durchschnittlich zitierte Seiten, Grounding-Query-Stichproben, URL-Aktivität und Zeitverlauf für ausgewählte Microsoft-AI-Flächen. | Zugriff über Bing Webmaster Tools und verifizierte Site. | In den geprüften offiziellen Ressourcen keine dokumentierte AI-Performance-API oder bestätigte Exportfunktion gefunden. Öffentliche Preview, Abdeckung und Verzögerung sind nicht mit vollständiger AI-Sichtbarkeit gleichzusetzen. | **Nur manuelle Portalbeobachtung**, bis Microsoft eine offizielle API oder einen ausdrücklich bestätigten Export dokumentiert. Keine Scraper oder undokumentierte Endpunkte. |

### 6.2 Synchronisierungsregeln je Quelle

- **GSC:** Property-Zeitraum in PT behandeln; täglicher Abruf mit Enddatum
  mindestens drei Tage zurück; letzte 7–14 Tage regelmäßig erneut upserten,
  da Daten verspätet/revidiert sein können. Backfill in begrenzten Datumsblöcken
  bis zur tatsächlich verfügbaren Historie; Query-Zeilen nicht als vollständig
  deklarieren.
- **GA4:** Property-Zeitzone abfragen und speichern; zunächst geschlossene
  Tage synchronisieren, API-Quotas mitsamt Tokenverbrauch protokollieren,
  Threshold-/Sampling-/No-data-Status separat halten.
- **Bing:** Erst nach konkreter REST-Referenz und erfolgreichem manuellen
  Verbindungstest Frequenz festlegen. `Retry-After`, soweit geliefert,
  respektieren.
- **PSI:** nur kuratierte URL-Allow-List; 1–2 Strategien pro Kernseite in
  begrenzter Frequenz. Messzeit und URL-Redirect-Endziel speichern.
- **AI/OpenSEO:** keine automatische Taktung ohne dokumentierte API,
  Datenqualität, Kostenobergrenze und schriftliche Freigabe.

## 7. Dashboard-Konzept und Datenqualität

### 7.1 MVP-Ansichten

1. **Übersicht:** Zeitraumwahl, Impressionen, organische Klicks, CTR,
   durchschnittliche Position, gespeicherte Besucher-/Session-Kennzahlen
   (erst nach GA4-Freigabe), manuell/aggregiert bestätigte Kundenanfragen,
   Conversion Rate nur bei definiertem Nenner. Jede Karte zeigt Quelle,
   Zeitraum, letzte Synchronisierung und Status.
2. **SEO Analytics:** GSC-Query- und Seiten-Tabelle mit Datum, Klicks,
   Impressionen, CTR, Position; Sortierung/Filter und deutlich gekennzeichnete
   Top-Row-/Anonymisierungsgrenzen. Bing-Spalte nicht mit Google-Daten
   zusammenführen.
3. **Web Analytics:** erst nach GA4-Freigabe: Sessions, Nutzer, Channel,
   Source/Medium und konfigurierte Key Events; getrennte GA4-Ansicht.
4. **Technical SEO:** PSI-Mobil-/Desktop-Snapshots mit Messdatum,
   Lighthouse-Score und vorhandenen CrUX-Metriken; Lab- und Felddaten
   unterscheidbar.
5. **Kundenanfragen:** Monatsanzahl als Aggregat; keine Nachrichten, Namen,
   Budgets oder E-Mail-Adressen im Analytics-Dashboard.
6. **Integrationen:** Provider-Status, letzter erfolgreicher Lauf,
   Daten-Enddatum, Anzahl importierter Zeilen, gekürzte/sanitizierte
   Fehlermeldung, manuelles erneutes Anstoßen für autorisierte Admins.
7. **Reports:** Zeitraumvergleich und CSV-Export erst mit projektbezogener
   Autorisierung, begrenztem Zeitraum und CSV-Escaping gegen Spreadsheet-Formeln.
8. **AEO/GEO / Brand Intelligence:** bis zu verifizierter Datenquelle als
   „nicht verfügbar“ oder „manuell erfasst“ zeigen; keine geschätzten
   AI-Zitationen oder erfundenen Wettbewerbswerte.

### 7.2 Kennzahlen korrekt berechnen

- Zeitraumvergleiche nur für gleich lange, abgeschlossene Zeitfenster und
  dieselbe Quelle, Property, Suchart, Geräte-/Länderauswahl.
- GSC-CTR aus Summe Klicks / Summe Impressionen berechnen; nicht tägliche
  CTR-Werte ungeprüft mitteln.
- Durchschnittliche Position nicht über Query-Zeilen einfach mitteln; falls
  neu berechnet, Gewichtung und Datenbasis dokumentieren. Bevorzugt die
  Google-Property-Aggregation für den passenden Scope anzeigen.
- GA4-Conversion Rate nur bei explizit definiertem Key Event und passendem
  Session-/User-Nenner. GSC-Klicks und GA4-Sessions sind verschiedene Quellen
  und kein identischer Nenner.
- Ein fehlender Tag/keine API-Antwort/keine ausreichende Stichprobe ist
  `keine Daten` oder `veraltet`, nicht 0.
- GSC-Datum ist PT, GA4 kann Property-Zeit verwenden, PSI-Erfassung kommt mit
  UTC-Zeitstempel. Europa/Berlin für UI-Planung verwenden, aber Quelldatum und
  Quellzeitzone speichern und nicht stillschweigend verschieben.
- Übersicht zeigt Datenalter und unvollständige Bereiche. Keine Kennzahl
  verschiedener Anbieter zu einem vermeintlichen gemeinsamen Total addieren.

### 7.3 Barrierefreiheit und Chart-Bibliothek

Es existiert keine Chart-Abhängigkeit. **Recharts** ist ein geeigneter
Kandidat, wenn interaktive Zeitreihen, Tooltips und mehrere Charttypen
benötigt werden. Die Recharts-v3-Dokumentation beschreibt eine
Accessibility-Layer mit Keyboard-/Screenreader-Unterstützung; dennoch braucht
jede Visualisierung eine verständliche Überschrift, Textzusammenfassung und
zugängliche Datentabelle. Screenreader-/Tastaturtests bleiben erforderlich.

Als Größenreferenz nennt Bundlephobia für Recharts 3.10.1 ungefähr 548 kB
minifiziert bzw. 146 kB gzip für das Paket. Das ist keine Messung des final
tree-shaken Projektchunks. Ein bestehender SEO-Phasenbericht nennt bereits
einen größeren minifizierten JS-Chunk; dieser Wert wurde im Rahmen dieses
Plans nicht neu gemessen. Deshalb:

- Recharts nicht ungeprüft in den öffentlichen Einstieg importieren;
- Dashboard-Charts bei Bedarf separat/lazy laden und tatsächlichen Build-Chunk
  messen;
- wenn nur wenige einfache Reihen benötigt werden, native SVG-/CSS-Charts
  gegen Tabellenalternative und Wartungsaufwand abwägen;
- Farben allein nicht als Datenkodierung verwenden; Fokus, Kontrast,
  Tooltip-Tastaturzugriff, Reduced Motion und schmale Viewports testen.

Quellen: [Recharts Accessibility API](https://recharts.github.io/api/),
[Recharts Größen-/Responsive-Doku](https://recharts.github.io/en-US/guide/sizes/),
[Bundlephobia-Recharts](https://bundlephobia.com/package/recharts).

## 8. Automatisierung, Zuverlässigkeit und Datenaktualität

### 8.1 Optionen im vorhandenen Projekt

| Ansatz | Vorteile | Risiken / Voraussetzungen | Einschätzung |
|---|---|---|---|
| Vorhandene GitHub Actions | GSC-OIDC/Workload-Identity ist bereits vorhanden; wöchentlicher Job läuft außerhalb von Vercel-Functions. | Aktuell nur CSV/Markdown-Artefakte; DB-Schreibzugriff würde zusätzliche Credentials oder einen streng autorisierten Ingest-Endpunkt benötigen. Artifact-Aufbewahrung 30 Tage ist kein Langzeitspeicher. Workflow-Laufhistorie/Property-Zugriff sind nicht bestätigt. | Gute Übergangs-/GSC-Basis; bestehenden OAuth-Vorteil erhalten. |
| Vercel Cron / Schedules | Natürlicher Aufruf einer bestehenden Vercel Function; zentraler Servercode und DB-Zugriff. Cron in allen Vercel-Plänen verfügbar. | Hobby: maximal ein Aufruf pro Tag; Zeitpräzision nur Stunde ±59 Minuten; Function-Limits/-Nutzung gelten. Aktuelle Dokumentation bezeichnet Cron als Legacy und nennt Migration zu Schedules. GSC-OIDC aus GitHub ist nicht automatisch auf Vercel übertragbar. | Für tägliche kleine Jobs möglich, wenn Tarif, Zeitfenster, Auth und Deployment-Unterstützung bestätigt sind. |
| Supabase Cron (`pg_cron`) + Edge Function | Cron-Jobs und Laufstatus in Supabase; kann SQL oder HTTP-Request/Edge Function starten. Scheduling von sehr häufig bis jährlich möglich. | Datenbank-/Edge-Nutzung hängt von Projektplan/Quotas ab; ein Job pro Projekt/Quelle und Locks nötig. HTTP-Secret sicher speichern; keine Schlüssel im Cron-SQL-Text. Lange Exporte nicht in einer Datenbanktransaktion ausführen. | Gute Option, falls Supabase bereits zuverlässig betrieben wird und GSC-Auth serverseitig tragfähig gelöst ist. |
| Supabase Edge Functions | Isolierter serverseitiger Provider-Adapter und HTTP-Integrationen. | Runtime-/Invocation-/Wall-clock-Limits, Logs und Secrets müssen Tarifgrenzen entsprechen; GSC-Schlüssel-/OIDC-Flow ist gesondert zu bauen. | Sinnvoll, wenn Supabase ohnehin Orchestrator ist; nicht allein deshalb zusätzliche Infrastruktur schaffen. |
| n8n | Spätere visuelle Orchestrierung bei mehreren Datenquellen/Workflows. | Zusätzlicher Hosting-/Cloud-Tarif, Credential- und Update-Betrieb, Datenfluss-/DSGVO-Prüfung, Doppelstarts. | Nicht im MVP. Self-hosting ist nicht kostenfrei im Betrieb, auch wenn Software Open Source ist. |

### 8.2 Empfohlener Ablauf

Für den kostengünstigen Start den **bestehenden GSC-GitHub-Workflow** als
Authentifizierungsbasis beibehalten, aber erst nach Entscheidung eine
idempotente Übergabe an einen geschützten Ingest-Endpunkt oder einen anderen
serverseitigen Sync-Pfad ergänzen. Keine Supabase-Admin-Schlüssel in
öffentlichen Actions-Artefakten oder Client-Bundles. Falls GitHub Actions
direkt in Supabase schreibt, dafür ein neues, eng begrenztes Secret und
rollen-/tabellenseitige Rechte getrennt prüfen; kein breit verwendbarer
Service-Role-Key, sofern eine schmalere Schreibschnittstelle genügt.

Ein späterer Scheduler wählt genau einen primären Auslöser:

1. vor dem Request prüfen: erlaubte Quelle, Projekt, Zeitraum, aktiver
   Integrationsstatus;
2. verteilten Lock pro `project_id + provider + period` erwerben;
3. begrenzte Provider-Anfragen, Timeout, Retry mit exponentiellem Backoff und
   Jitter; `Retry-After` respektieren;
4. Antworten schema-validieren und in Transaktion mit Unique-Key/Upsert
   speichern;
5. Sync-Log schreiben, Fehler ohne Token/Body/PII;
6. Lock freigeben, aktualisierte Quell-/Datenendzeit ausweisen;
7. nach Ausfall gezielte Nachholung statt kompletter unkontrollierter
   Backfill-Schleife.

Supabase Cron empfiehlt laut Dokumentation höchstens acht gleichzeitig
laufende Jobs und höchstens zehn Minuten Laufzeit pro Job. Für den MVP ist
höchstens ein täglicher Sync-Job mit kleinem Umfang vorgesehen. Für
`Europe/Berlin` die Sommerzeit explizit behandeln: UTC-Cron ist saisonal um
eine Stunde verschoben; nur eine dokumentierte Plattform-Zeitzone verwenden,
wenn sie im konkreten Vercel-/Supabase-Setup verfügbar und verifiziert ist.

### 8.3 Backfill und Aufbewahrung

- initialer GSC-Backfill in kleinen Tages-/Wochenblöcken; Fortschritt/Cursor
  persistent und wiederaufnehmbar, keine parallelen Voll-Backfills;
- laufend jüngste unvollständige Tage nachladen, ältere abgeschlossene Tage
  nicht bei jedem Lauf erneut komplett abfragen;
- GA4-Historie erst anhand tatsächlicher Property-/API-Verfügbarkeit und
  Berichtseinstellungen definieren;
- PSI ist ein Snapshot-Verlauf, keine beliebig rückwirkend abrufbare
  historische Messreihe;
- Query-/Backlink-/AI-Dimensionen erhalten festgelegte Aufbewahrungszeit,
  möglichst aggregate-first. Lösch- und Exportprozesse dokumentieren;
- Datenalter pro Quelle separat zeigen. Ein erfolgreicher Scheduler-HTTP-Status
  bedeutet nicht automatisch, dass der Dateninhalt vollständig/frisch ist.

## 9. Sicherheit und Datenschutz

### 9.1 Zugriffsschutz

- keine öffentliche Registrierung; nur manuell provisionierte/invitierte
  Konten;
- serverseitige Sessionprüfung und Projektrollenprüfung auf jeder Admin-API;
- falls HTML-Routenschutz gefordert ist, Request-Time-Gate vor Auslieferung;
- RLS plus Minimal-Grants; explizite Verweigerung für anonyme Nutzer und
  Nichtmitglieder;
- Supabase `service_role`, OAuth refresh tokens, Google/Bing/OpenSEO-Schlüssel
  niemals im Browser, Git, Logs, CSVs oder Analytics-Metadaten;
- Admin-/API-Antworten `private, no-store`, kein öffentliches CDN-Caching;
- Admin und Login immer `noindex`; zusätzlich aus Sitemap auslassen;
- Rate-Limit pro Konto/IP, sichere Fehlerantworten, begrenzte Parallelität;
- automatisierte Tests für fremde Projekt-ID, geänderte Request-Rolle,
  abgelaufene Sitzung, fehlendes Cookie, CSRF, Export und Sync-Endpunkt.

### 9.2 Geheimnisse und Provider-Authentifizierung

Secrets in Vercel-Environment-Variablen oder einem geeigneten Secret Store
speichern, getrennt für Production/Preview, mit dokumentiertem Rotationsweg.
Für viele Projekte/OAuth-Verbindungen ist ein dedizierter, verschlüsselter
Credential-Store mit Schlüsselverwaltung/Rotation zu planen. Niemals
API-Schlüssel unverschlüsselt in `analytics_integrations` speichern. Dort
höchstens `credential_ref`, Provider, Scopes, Status und Ablaufmetadaten
ablegen.

GitHub OIDC des bestehenden GSC-Workflows hat den Vorteil, dass kein
langfristiger privater Google-Key im Repository nötig ist. Die
Workload-Identity-Trust-Policy und Servicekonto-Berechtigung müssen in
Google Cloud geprüft werden, bevor der Workflow weitere Ziele beschreiben
darf.

### 9.3 Datenschutz / DSGVO

- **GA4/Tracker:** Im aktiven Anwendungscode wurden keine GA4-/GTM- oder
  Vercel-Analytics-Initialisierung und keine eigene Consent-Management-
  Komponente gefunden. Das beweist nicht, dass externe Konten nicht existieren.
  Vor GA4-Einbau Zweck, Endgerätezugriff, Consent, Widerruf, Anbieter,
  Datenübermittlung, Aufbewahrung und Datenschutzhinweis fachlich prüfen.
  Keine Analytics-Skripte vor der erforderlichen Freigabe laden.
- **GSC-Suchanfragen:** Query-Texte können sensible oder personenbezogene
  Begriffe enthalten; Google liefert nicht alle Query-Daten. Nur erforderliche
  Dimensionen speichern, Zugriff beschränken, Aufbewahrung festlegen und
  Freitext-Exporte schützen.
- **Kontaktanfragen:** Der aktuelle Versand nutzt Resend/Upstash und enthält
  keine Analytics-Persistenz. Keine Namen, E-Mails, Nachrichten, Budgets,
  IP-Adressen oder Request-IDs in Analytics-Events oder Charts übertragen.
  Falls nur eine Anfragezahl benötigt wird: monatlichen Aggregatzähler oder
  manuell eingetragenen Monatswert ohne Nachrichteninhalt bevorzugen.
- **Bing/OpenSEO:** Auftragsverarbeitung, Drittlandbezug, Nutzungsbedingungen,
  Weitergabe an Datenanbieter und Betroffenen-/Löschprozesse vor Nutzung
  prüfen. Kostenfreie Such-Console-Daten bedeuten keine automatische
  Datenschutzfreigabe für weitere Datenanbieter.
- **Logs:** nur Lauf-ID, Provider, Status, Datumsbereich, Row-Count,
  sanitizierter Fehlercode und Zeitstempel; niemals Provider-Antworten,
  Tokens oder Kontaktinhalte.
- **CSV:** Rollenprüfung, Zeit-/Zeilenlimit, Zellwerte gegen CSV-/Formel-
  Injection neutralisieren, Exportzugriff protokollieren.
- **Aufbewahrung/Löschung:** für jede Quelle Zweck, Granularität, Frist,
  Export und Löschung definieren. Keine Rohdaten „für später“ unbegrenzt
  sammeln.

Rechtliche Einordnung der konkreten Website-/Consent-Implementierung muss
separat erfolgen. Dieser Architekturbericht behauptet keine DSGVO-Konformität.

## 10. Wirtschaftlichkeit

Die aktuellen Vercel- und Supabase-Kontotarife, Nutzungen, Abrechnungen und
verfügbaren Quotas wurden nicht eingesehen. Daher ist kein belastbarer
Gesamtpreis oder Tarifstatus bekannt.

| Komponente | Planungsannahme | Kosten-/Tarifrisiko |
|---|---|---|
| GSC | vorhandene, lesende API-Verbindung weiterverwenden | keine zusätzliche Analytics-Abogebühr in der geprüften API-Doku belegt; Google-/GitHub-Kontingente und aktuelle Projektquoten dennoch prüfen |
| GA4 | nicht im ersten MVP | Standardangebot und Data API-Quota sind nicht mit Consent-/Entwicklungs-/Betriebskosten gleichzusetzen |
| Bing Webmaster | optionale kostenlose Webmaster-Integration | verifizierte Site, aktuelle REST-API-Zugangsbedingungen/Quotas prüfen |
| PSI | begrenzte Läufe im Projektkontingent | genaue Google-Cloud-Quota für das Projekt nicht bestätigt |
| Supabase | kein neues Projekt/Upgrade vorausgesetzt | aktueller Tarif, Datenbank-/Storage-/Egress-/Auth- und Functions-Limits unbekannt; vor Backfill/Job prüfen |
| Vercel Cron | tägliche Ausführung kann auf Hobby genügen | Cron inklusive, aber Function-Usage-Limits gelten; Hobby einmal täglich und ±59 Minuten Zeitpräzision; bestehender Tarif unbekannt |
| Recharts | MIT-Lizenz, keine laufende Bibliotheksgebühr | Bundlegröße, Wartung und Tests kosten Entwicklungszeit |
| OpenSEO / YepAPI / KI-Lookups | explizit aus MVP ausgeschlossen | bezahlte Lookups/Token können variabel anfallen; nur mit Kostenobergrenze und Freigabe |
| n8n | nicht im MVP | Self-hosting benötigt Betrieb; Cloud kann Abonnement erfordern |

**Kostenneutrale Zielrichtung:** bestehende GSC-Integration, ein kleiner
Supabase-Datensatz innerhalb des vorhandenen Kontingents, genau ein
täglicher Job und manuelle PSI-Abfragen. Ob das tatsächlich ohne
Mehrkosten im bestehenden Konto bleibt, muss die Eigentümerin in Vercel,
Supabase und GitHub bestätigen. Kein kostenpflichtiger Tarif wird hier
vorausgesetzt oder gebucht.

## 11. MVP-Funktionsumfang

### Enthalten

- Login für eingeladene Admins; keine öffentliche Registrierung;
- Projekt `Anna Filippi Studio`, zeitzonenbewusste Darstellung;
- serverseitig geschützter Admin-Datenzugriff und getrennte API;
- GSC-Karten: Klicks, Impressionen, aggregierte CTR und Position, Quelle,
  Datenalter und Vergleichszeitraum;
- begrenzte GSC-Query-/Seiten-Tabellen, ohne Vollständigkeitsversprechen;
- Integrationsstatus und Sync-Laufprotokoll;
- fehlende/veraltete/partielle Daten sichtbar unterscheiden;
- manuell/aggregiert eingetragene monatliche Kontaktanfragenzahl;
- optionaler PSI-Snapshot für eine kleine, kuratierte URL-Liste;
- responsives Layout, Tastaturbedienung, Kontrast und Daten-Tabellenalternative;
- nichtöffentliche Route aus öffentlicher Sitemap und Indexierung ausschließen.

### Nicht enthalten

- GA4- oder Drittanbieter-Tracking vor Consent-/Rechtsprüfung;
- automatische Bing-AI-Performance, solange keine offizielle API/Export-
  Schnittstelle bestätigt ist;
- kostenpflichtige OpenSEO-/YepAPI-/KI-Abfragen;
- Backlink-Datenbank, Wettbewerber-Ranktracking oder Prompt-Automatisierung;
- automatisierte Monatsberichte, E-Mail-Versand oder Kundenzugang;
- personenbezogene Rohdaten und Nachrichtenspeicherung;
- Änderungen am bestehenden Kontaktversand, Stripe oder sonstigen Backend-
  Abläufen.

## 12. Priorisierte Implementierungs-Roadmap

| Phase | Umfang / Abhängigkeiten | Benutzeraktionen | Tests / Abnahmekriterien | Hauptrisiken |
|---|---|---|---|---|
| **1. Architektur-Audit und Planung** | Bestandsaufnahme, Auth-/Route-Entscheidung, Datenmodell, Quellen und Kosten. Dieser Bericht schließt die Planungsphase ab. | Supabase-/Vercel-Tarif und gewünschte Strenge des HTML-Routenschutzes bestätigen. | Bericht geprüft; keine Anwendungscode-/Datenbankänderung. | Unbekannte externe Konto-/Tarifkonfiguration. |
| **2. Admin-Bereich, Authentifizierung, Datenbank** | Invite-only Supabase Auth; Membership-/Project-Schema; RLS, Grants, Login und serverseitiger API-Guard; Route-Time-Gate in Preview validieren. | Admin-E-Mail(s) selbst in Supabase provisionieren; Auth-Provider, MFA, Callback-URLs, Preview-Projekt und erlaubte Domain bestätigen. Secrets ausschließlich direkt in Anbieter-Dashboard eintragen. | Migration in Testprojekt; RLS-Allow/Deny-Tests für anon/admin/Nichtmitglied; API Auth-/CSRF-/Cache-Tests; direkter Zugriff auf Admin-Route abweisen, falls Gate-Ziel verbindlich. | Statischer Build kann HTML nicht selbst zur Laufzeit schützen; Supabase Auth/Email-Konfiguration kann zusätzliche Einrichtung erfordern. |
| **3. Google Search Console** | Vorhandene OIDC-Berechtigung prüfen; Datenmodell und idempotente GSC-Upserts; bestehende 100-Zeilen-/30-Tage-Artefaktgrenzen nicht als DB-Gesamtdaten übernehmen. | Google Property, Workload Identity Trust, Servicekonto-Rechte und erlaubte Site-URL bestätigen; keine Credentials im Chat senden. | Mock-API, PT-Datumsgrenzen, 2–3-Tage-Verzug, Pagination-/Row-Limits, Wiederholungen und Query-Redaktion testen; Werte gegen GSC-UI für denselben Zeitraum vergleichen. | API liefert nur begrenzte Top-Zeilen; historische Summen können nicht aus Query-Auszügen rekonstruiert werden. |
| **4. Dashboard und Visualisierung** | Overview, SEO-Tabellen, Zeitraumvergleich, Stale-/No-data-Status, responsive Oberfläche; Chart-Kandidat nach Bundlemessung. | KPI-Definitionen und Zeitraumvoreinstellungen bestätigen. | TypeScript, ESLint, Build, Handler-Tests; Playwright/Browser bei Desktop/Mobile, Keyboard/Screenreader, Tabelle als Chart-Alternative. | Missverständliche Quellmischung, unvollständige Aggregationen, zusätzliches JS. |
| **5. GA4, Bing und PageSpeed** | Einzelne Provider-Adapter nacheinander; API-Version, Auth und Daten-/Fehlerzustände zentral normalisieren, aber Quellen getrennt halten. | GA4-Property/Key Events und Consent/Datenschutzhinweis entscheiden; Bing Site verifizieren und OAuth-App konfigurieren; PSI-URL-Liste/Messfrequenz freigeben. | Provider-Mocks, Quota-/401-/429-/5xx-Fälle, Berechtigungsentzug, Datenlatenz, PSI Lab vs CrUX und Bing REST-Referenz prüfen. | Consent-/DSGVO-Aufwand, nicht dokumentierte Bing-Quotas, geänderte APIs. |
| **6. Automatische Synchronisierung** | Einen Scheduler wählen (GHA oder Vercel/Supabase); Lock, Retry, Idempotenz, Backfill-Cursor, Alarmierung, Datenalter. | Vercel-/Supabase-Tarif und UTC-/Sommerzeitverhalten bestätigen; Scheduler und Benachrichtigungsweg freigeben. | Doppelstart und Timeout simulieren; Jobfehler nicht als Erfolg markieren; Backfill fortsetzbar; Aufruf authentifiziert und gegen manuelle Requests abgesichert. | Doppelter Scheduler, Cron-Zeitpräzision und Provider-Quota. |
| **7. Brand Intelligence, AEO und GEO** | OpenSEO/Others nur als eigene Quellen; Bing AI zunächst manuell dokumentieren; optionaler AI-Snapshot mit Provenienz/Confidence. | Exakten OpenSEO-Anbieter, Budgetobergrenze, Vertrag/Datenschutz und AI-Scope freigeben; Bing-Export/API-Erkundung durch offizielle Quelle bestätigen. | Kostenlimit vor jedem Paid Call; Dry-run; Ausfall/keine Daten; wiederholbare manuelle Erfassung mit Datum, Plattform, Methodik. | Laufende variable Kosten; API nicht öffentlich; KI-Mentions nicht reproduzierbar. |
| **8. Multi-Projekt-Unterstützung** | Membership-/RLS-Regeln, Projektwechsel, Credentials pro Projekt, Mandantentrennung und Löschpfade. | FILLANNA/Kundenprojekte nur nach gesonderter Freigabe und Rechte-/Datenmodellentscheidung aufnehmen. | Cross-tenant-Tests für alle Tabellen, Views, CSV-Export, Jobs und Storage; Projekt-Ausschluss darf keine Daten durchsickern lassen. | RLS-Fehlkonfiguration oder globale Admin-Bypass-Pfade. |
| **9. Reports und optionale KI-Analyse** | CSV-Export, Zeitraumberichte, spätere monatliche Zusammenfassung; KI nur nach Kosten-/Datenschutzfreigabe und als assistive Auswertung. | Reportempfänger, Aufbewahrung, KI-Anbieter und zulässige Daten festlegen. | CSV-Formeltest, Rollen-/Projektgrenzen, reproduzierbare Metriken; KI-Aussagen mit Quellen/Unsicherheit und ohne automatische Änderungen. | Datenabfluss, irreführende Kausalität, kostenpflichtige Tokens. |

## 13. Offene Fragen und notwendige manuelle Konfiguration

1. **Routenschutz:** Muss ein nicht angemeldeter Aufruf von
   `/admin/analytics` bereits am HTML-Endpunkt abgewiesen werden, oder genügt
   ein öffentliches, datenfreies Shell mit vollständig geschützten APIs?
   Für die strengere Zielvorgabe wird serverseitiges Request-Time-Gating
   empfohlen.
2. **Auth-Administratoren:** Welche Admin-Konten sollen eingeladen werden?
   Email/Passwort, OTP oder anderer Flow? Ist MFA für alle Admins verbindlich?
3. **Supabase:** Welches Projekt ist für Analytics vorgesehen und welcher
   aktuelle Tarif/Region gilt? Diese Informationen wurden nicht aus dem
   Dashboard abgerufen.
4. **Vercel:** Welcher Tarif und welche Runtime-/Cron-Funktionen sind für das
   Studio-Projekt aktiv? Functions-/Cron-Nutzung und Preview-Protection sind
   nicht verifiziert.
5. **Google:** Ist GSC für `annafilippi.studio` aktiv, welcher Propertytyp
   gilt, und haben Servicekonto/Workload Identity die nötigen Rechte? Der
   Workflow belegt nur den konfigurierten Codepfad, nicht erfolgreiche
   Produktionsläufe.
6. **GA4:** Existiert eine Property? Wenn ja, welcher Daten-/Consentstatus und
   welche Key Events? Im Code ist keine GA4-Integration gefunden.
7. **Bing:** Ist die Domain in Bing Webmaster Tools verifiziert? Werden
   REST-Reporting-APIs tatsächlich für diese Property freigeschaltet?
8. **OpenSEO:** Ist konkret `openseo.gg` gemeint? Wenn ja, sind YepAPI-
   Zugang, Anbieterbedingungen und ein maximales Monatsbudget zu bestätigen.
9. **Kontaktanfragen:** Reicht ein manuell erfasster Monatszähler? Ein
   serverseitiger Zähler wäre eine eigenständige Änderung am Kontaktfluss,
   die separat freigegeben und datenschutzrechtlich geprüft werden muss.
10. **AI Performance:** Ist manuelle Erfassung aus dem Bing-Portal als
    Übergang akzeptabel, bis eine offiziell dokumentierte API/Exportfunktion
    existiert?
11. **Zeitzone/Aufbewahrung:** `Europe/Berlin` für Anzeige/Reports bestätigt;
    pro Datenquelle Originalzeitzone erhalten. Welche Query-/Performance-
    Historie und Fristen werden tatsächlich benötigt?
12. **Berichte:** Wer darf CSV exportieren und wohin sollen spätere Reports
    ausgegeben werden? Kein Versand an Kundinnen/Kunden im MVP.

Keine dieser Angaben muss per Chat mit Secrets beantwortet werden. Schlüssel,
Tokens und Passwörter sind direkt in den jeweiligen Anbieteroberflächen
einzurichten.

## 14. Risiken und technische Alternativen

| Risiko / offene Annahme | Gegenmaßnahme / Alternative |
|---|---|
| Static HTML wird irrtümlich als geschützt angesehen. | Vercel-Request-Time-Gate in isoliertem Preview verifizieren oder separaten SSR-Einstieg bereitstellen; API-Guard bleibt unabhängig davon Pflicht. |
| Admin-Routen landen durch die generierte `pages`-Map in der Sitemap. | Public Route Registry und App-Routen trennen; Sitemap-/HTML-Tests müssen `admin` ausschließen. |
| Supabase Service-Role umgeht RLS. | Browser nie mit Service-Role; Serverzugriffe eng begrenzen; möglichst JWT/RLS-Pfad oder minimale dedizierte Ingest-Schnittstelle nutzen. |
| GSC Query-Limits werden als vollständige Daten missverstanden. | Top-Row-/Anonymisierungsgrenzen an UI kennzeichnen; Aggregate getrennt abfragen; nicht aus Query-CSV totals bilden. |
| Vercel Hobby-Cron ist nicht zeitgenau genug. | tägliche Toleranz akzeptieren, GHA/Supabase Cron erwägen; keine stündliche Aktualität im MVP versprechen. |
| Zwei Scheduler laufen gleichzeitig. | genau einen Scheduler aktivieren; idempotente Unique Keys und Lock pro Quelle/Projekt/Zeitraum. |
| Bing/AI-Endpunkt ist veraltet oder nicht dokumentiert. | ausschließlich aktuelle REST-Referenz/official export; sonst manuelle Erfassung bzw. Funktion weglassen. |
| OpenSEO-Lookups verursachen variable Kosten. | kein Paid Call ohne Dry Run, Max-Cost-Ceiling, Monatsbudget und ausdrückliche Zustimmung. |
| Daten fehlen, werden verspätet geliefert oder durch Thresholding reduziert. | nullable Werte, Data Status, Quell-/Enddatum, fehlende Daten nicht als 0 darstellen. |
| Chart-Bibliothek erhöht öffentlichen JS-Chunk. | lazy-load in Admin-Feature, Bundle-Vergleich, ggf. native SVG plus zugängliche Tabelle. |
| Cross-Project-Erweiterung erlaubt Datenleck. | `project_id NOT NULL`, Membership-RLS, minimal Grants und automatisierte Negativtests schon vor Kundenprojekten. |

## 15. Offizielle Quellen und Prüfstand

Die folgenden Dokumentationen wurden für die technische Machbarkeit
herangezogen; abgerufen am 29.11.2026, soweit die Seite verfügbar war.

### Google Search Console

- [Search Analytics: query](https://developers.google.com/webmaster-tools/v1/searchanalytics/query) — Endpoint, Scope, PT-Datumsgrenzen, Zeilen-/Aggregationseinschränkungen.
- [Search Analytics how-to / data availability](https://developers.google.com/webmaster-tools/v1/how-tos/all-your-data) — übliche Datenlatenz und Abfrage-/Pagination-Hinweise.

### Google Analytics Data API

- [Data API Overview](https://developers.google.com/analytics/devguides/reporting/data/v1)
- [Data API limits and quotas](https://developers.google.com/analytics/devguides/reporting/data/v1/quotas)
- [runReport REST reference](https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/properties/runReport)

### Bing Webmaster und AI Performance

- [Bing Webmaster API overview](https://learn.microsoft.com/en-us/bingwebmaster/) — Reporting-Bereiche; Hinweis auf SOAP/POX-Ruhestand am 31.08.2026 und REST-Migration.
- [Getting access to the API](https://learn.microsoft.com/en-us/bingwebmaster/getting-access) — OAuth 2.0 empfohlen; alternativ API-Key und Site-Verifizierung.
- [OAuth 2.0 guide](https://learn.microsoft.com/en-us/bingwebmaster/oauth2)
- [AI Performance Public Preview announcement](https://blogs.bing.com/webmaster/2026/2/Introducing-AI-Performance-in-Bing-Webmaster-Tools-Public-Preview/) — UI-Bericht und seine Citation-/Page-/Query-Signale; kein API-Endpunkt in dieser Ankündigung.

### PageSpeed Insights

- [PageSpeed Insights `runPagespeed` method](https://developers.google.com/speed/docs/insights/rest/v5/pagespeedapi/runpagespeed) — GET-Endpunkt, Mobile/Desktop, Lighthouse und CrUX-Felder.
- Projektbezogene genaue Quotas vor Einsatz in [Google Cloud API & Services](https://console.cloud.google.com/apis/dashboard) bestätigen.

### Supabase, Vercel und OpenSEO

- [Supabase SSR client](https://supabase.com/docs/guides/auth/server-side/creating-a-client) — cookie-basierte SSR-Sitzungen und serverseitige User-Validierung.
- [Supabase Auth](https://supabase.com/docs/guides/auth)
- [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) — Grants und Policies, Service-Role-Bypass, Policy-Tests.
- [Supabase Cron](https://supabase.com/docs/guides/cron) und [Edge Function scheduling](https://supabase.com/docs/guides/functions/schedule-functions)
- [Vercel Cron usage and pricing](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing) — Hobby täglich/±59 Minuten; Function-Nutzung gilt. Dokumentation weist Cron als Legacy mit geplantem Wechsel zu Schedules aus.
- [OpenSEO REST API](https://openseo.gg/docs/rest-api) — nur falls genau dieser Anbieter gemeint ist; Bearer-Key, kostenpflichtige Lookups und Budget-Caps.

### Charts

- [Recharts API](https://recharts.github.io/api/) — accessibilityLayer/Chart-API.
- [Recharts responsive sizing](https://recharts.github.io/en-US/guide/sizes/)
- [Bundlephobia: Recharts](https://bundlephobia.com/package/recharts) — Paketgrößenreferenz, kein finaler Projekt-Bundlewert.

### Lokale Referenzen

- [Projekt-README](./README.md)
- [`package.json`](./package.json)
- [`src/App.tsx`](./src/App.tsx), [`src/routes.ts`](./src/routes.ts)
- [`scripts/build.mjs`](./scripts/build.mjs), [`vercel.json`](./vercel.json)
- [`src/lib/supabase/client.ts`](./src/lib/supabase/client.ts),
  [`src/lib/supabase/database.types.ts`](./src/lib/supabase/database.types.ts)
- [`supabase/migrations/20261021000100_create_kontaktanfragen.sql`](./supabase/migrations/20261021000100_create_kontaktanfragen.sql)
- [`.github/workflows/google-search-analytics.yml`](./.github/workflows/google-search-analytics.yml)
- [`docs/SUPABASE.md`](./docs/SUPABASE.md),
  [`docs/KONTAKT-SUPABASE.md`](./docs/KONTAKT-SUPABASE.md)
- [`docs/SEO-AEO-GEO-PHASE-5-AUDIT.md`](./docs/SEO-AEO-GEO-PHASE-5-AUDIT.md),
  [`docs/SEO-AEO-GEO-PHASE-5-FINAL.md`](./docs/SEO-AEO-GEO-PHASE-5-FINAL.md)

## 16. Abschluss und Freigabepunkt

Dieser Bericht schließt ausschließlich die Planungsphase ab. Es wurden keine
Migrationen ausgeführt und keine Admin-Routen, API-Endpunkte, Tracker oder
Abhängigkeiten hinzugefügt. Vor der Implementierung sind insbesondere
Routenschutz-Variante, Auth-Administratoren, Supabase-/Vercel-Tarife,
GSC-Zugriff und Datenschutzumfang manuell zu bestätigen.

**Es wird auf ausdrückliche Freigabe gewartet, bevor Implementierung,
Konfiguration oder Datenbankarbeiten beginnen.**
