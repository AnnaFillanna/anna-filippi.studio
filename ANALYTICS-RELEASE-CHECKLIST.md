# Analytics Phase 2.5 – Release-Checkliste

**Projekt:** Anna Filippi Studio
**Stand:** Release-Vorbereitung; kein Preview-Deployment und keine produktive SQL-Migration
**Freigabestatus:** Gesperrt, bis die manuellen Voraussetzungen unten erfüllt und ausdrücklich freigegeben sind.

## 1. Verifizierter Stand

- Die Phase 2.4 wird mit den dokumentierten Ergebnissen akzeptiert: 129 Anwendungstests, 43/43 pgTAP-Assertions, 1/1 echter lokaler TOTP-End-to-End-Test sowie Typecheck, ESLint und Build erfolgreich.
- Die zwei Analytics-Migrationen wurden in einem frischen, isolierten lokalen Supabase-Projekt mit `supabase db reset --no-seed` in der richtigen Reihenfolge ausgeführt:
  - Beide Versionen sind in der lokalen Migrationshistorie vorhanden.
  - Alle sechs Analytics-Tabellen wurden angelegt und haben RLS aktiviert und erzwungen.
  - Die Enrollment-RPC und der Faktorhistorie-Trigger sind vorhanden.
  - Die Datenbank meldete PostgreSQL 17.12; das erwartete Studio-Projekt wurde angelegt.
  - `public.kontaktanfragen` war nicht vorhanden. Keine Kontaktmigration wurde ausgeführt.
- Nach den Prüfungen wurden ausschließlich die vier zu diesem temporären Teststack gehörenden Container gestoppt: `supabase_db_project`, `supabase_rest_project`, `supabase_auth_project` und `supabase_kong_project`. Volumes wurden nicht gelöscht.
- Es wurden weder produktive Datenbanken noch Vercel-Projekte geändert. Es gab kein Deployment, keine Installation und keinen Commit oder Push.

## 2. Exakte Analytics-Migrationsliste

Für Anna Filippi Studio sind für diesen Analytics-Umfang ausschließlich diese Dateien vorgesehen, in dieser Reihenfolge:

1. `supabase/migrations/20261129164100_create_analytics_mvp.sql`
2. `supabase/migrations/20261130123000_harden_analytics_mfa_recovery.sql`

Die bestehende `supabase/migrations/20261021000100_create_kontaktanfragen.sql` gehört **nicht** zu dieser Analytics-Liste. Sie darf für diese Vorbereitung weder geändert noch ausgeführt oder zurückgerollt werden.

## 3. Produktionshistorie, Backup und Rollback

Die produktive Migrationshistorie ist nicht bestätigt und wird bis zur read-only Prüfung als fehlend behandelt. Eine fehlende Historie ist **kein** Beleg für eine leere Datenbank.

### Vor einer späteren Produktionsfreigabe

1. Projektinhaberin und verantwortliche Datenbankperson bestätigen Zielprojekt, Wartungsfenster, Abbruchkriterien und Restore-Verantwortung.
2. Vor jeder Änderung read-only die vorhandenen Tabellen, Policies, Grants, Funktionen, Trigger, Migrationseinträge und `kontaktanfragen` erfassen. Mit beiden Analytics-Migrationen vergleichen und Abweichungen dokumentieren.
3. Die Historie mit einer zuständigen Person nachvollziehbar klären. Keine automatische Reparatur und kein `migration repair`, `db push` oder `db reset --remote`.
4. Backupumfang, Speicherort außerhalb des Repositories, Verschlüsselung, Zugriff, Aufbewahrung und Restore-Ziel festlegen. Schema und Daten, Rollen/Berechtigungen, Auth-Besonderheiten, Storage-Objekte und Projekteinstellungen getrennt berücksichtigen; ein Datenbankdump allein sichert nicht automatisch alle diese Bestandteile.
5. Backup in einer isolierten Umgebung wiederherstellen und Vollständigkeit, Auth, RLS, Analytics-Zugriff und unveränderte Kontaktfunktion prüfen. Ohne erfolgreichen Restore-Test keine Freigabe.
6. Erst nach separater ausdrücklicher Produktionsfreigabe genau die oben gelisteten Migrationen einzeln und in Reihenfolge anwenden und die Migrationshistorie sowie RLS/Zugriff danach verifizieren.

Supabase Free enthält laut aktueller Preisseite keine automatischen Backups, erlaubt zwei aktive Projekte und kann inaktive Projekte nach einer Woche pausieren. Die frühere Bestandsprüfung meldet, dass das Free-Projektkontingent bereits ausgeschöpft ist; ein freies, isoliertes Cloud-Testprojekt ist daher derzeit nicht bestätigt. Keine kostenpflichtige Option aktivieren.

### Rollback-Grundsätze

- Beide Migrationen sind transaktional. Bei einem Fehler vor Commit abbrechen und den Transaktionsfehler untersuchen; keine nachfolgende Migration starten.
- Ein Commit der ersten Migration wird durch einen Fehler der zweiten nicht automatisch zurückgenommen. In diesem Fall Zugriff geschlossen halten und erst nach Analyse eine gezielte, geprüfte Gegenmigration entwerfen.
- Nach einer späteren produktiven Anwendung nicht pauschal Tabellen löschen oder den Zustand zurücksetzen. Analytics-Objekte nur nach Abhängigkeitsprüfung und eigener Freigabe zurückbauen oder das geprüfte Backup wiederherstellen.
- `kontaktanfragen` und zugehörige Daten bleiben außerhalb des Rollbacks. Ein Rückbau nach produktiver Nutzung kann Analytics-Daten löschen und erfordert einen aktuellen Export sowie eine eigene Freigabe.

## 4. Owner-Konto und einmalige TOTP-Freigabe

Die Schritte führt eine autorisierte Projektverantwortliche im richtigen Supabase-Projekt aus. Keine Passwörter, TOTP-Seeds, QR-Codes, Recovery-Codes oder Schlüssel in Tickets, Shell-Historie oder Repository ablegen.

1. Projektinhaberin bestätigt die richtige Organisation und das dedizierte, nichtproduktive Analytics-Projekt. In Supabase Auth offene Registrierung deaktivieren; nur den benannten Owner einladen.
2. Owner nimmt die Einladung an und bestätigt die Anmeldung. Die Identität wird außerhalb der Datenbankabfrage verifiziert.
3. Die verantwortliche Person ermittelt die UUID des bestätigten Owner-Kontos in Supabase Auth. Sie fügt nur dieses Konto als Owner des bestehenden Projekts `anna-filippi-studio` hinzu. UUID-Platzhalter vor der Ausführung manuell ersetzen:

   ```sql
   insert into public.analytics_project_members (project_id, user_id, role)
   select project.id, '<OWNER_AUTH_USER_UUID>'::uuid, 'owner'
   from public.analytics_projects as project
   where project.slug = 'anna-filippi-studio'
     and project.is_active
   on conflict (project_id, user_id) do nothing;
   ```

   Anschließend Mitgliedschaft und Rolle prüfen; eine vorhandene Rolle nicht ungeprüft überschreiben.
4. Vor der ersten TOTP-Einschreibung prüft die autorisierte Person, dass für den Owner noch kein verifizierter Faktor besteht und dass keine offene Freigabe vorhanden ist. Die einmalige Berechtigung erst unmittelbar vor der Einrichtung setzen. `authorized_by` muss die UUID des tatsächlich freigebenden Auth-Benutzers sein:

   ```sql
   insert into public.analytics_totp_enrollment_permissions
     (user_id, authorized_by)
   values
     ('<OWNER_AUTH_USER_UUID>'::uuid, '<APPROVER_AUTH_USER_UUID>'::uuid);
   ```

   Diese Freigabetabelle ist für normale Rollen gesperrt. Keine bestehende Freigabe mit `upsert` erneuern. Bei Konflikt anhalten und den Zustand prüfen.
5. Owner meldet sich an, richtet TOTP im vorgesehenen Auth-Flow ein und bestätigt den Faktor. Die Migration protokolliert die bestätigte Einschreibung und verbraucht die Freigabe beim Verifizieren des Faktors.
6. Owner meldet sich erneut mit Passwort **und** TOTP an. Geschützte Admin-Seiten und APIs prüfen. Bei bestehendem Faktor keine erneute Einschreibefreigabe erteilen.
7. Den realen Faktorentzug und die Ablehnung eines zuvor ausgestellten AAL2-Tokens nur im isolierten Preview mit Testkonto verifizieren. Faktorentzug im Owner-Produktivkonto ist kein Release-Test.

## 5. Vercel-Preview: Variablen, Schutz und Kosten

Ein geschütztes Preview wurde nicht erstellt. Lokale Umgebungsdateien enthielten in der geprüften Namensliste nur `VITE_SUPABASE_URL` und `VITE_SUPABASE_PUBLISHABLE_KEY`; ihre Werte wurden nicht ausgegeben oder als Preview-Ziel bestätigt. Vercel-Environment-Variablen konnten mangels lokalem Vercel-CLI bzw. autorisiertem Dashboardzugriff nicht geprüft werden. Der Vercel-Status ist daher **unbekannt**, nicht „nicht gesetzt“.

Für das Analytics-Preview sind diese fünf Variablen erforderlich. Werte ausschließlich direkt in Vercel für **Preview** hinterlegen; niemals hier dokumentieren:

| Variable | Verwendung / Freigabebedingung |
|---|---|
| `VITE_SUPABASE_URL` | Supabase-Endpunkt des ausdrücklich isolierten Testprojekts, niemals Production |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable Key genau dieses nichtproduktiven Projekts; keine geheimen/service-role Schlüssel |
| `UPSTASH_REDIS_REST_URL` | Rate-Limit-Speicher; nur bereits verfügbarer und ausdrücklich nichtproduktiver Endpunkt |
| `UPSTASH_REDIS_REST_TOKEN` | Token für denselben Preview-Rate-Limit-Speicher; geheim halten |
| `RATE_LIMIT_SECRET` | Eigenständiger Preview-Wert mit mindestens 32 Zeichen, unabhängig von Production |

Die drei Upstash-Namen wurden in den lokalen `.env`-Dateien nicht gefunden; daraus lässt sich nichts über Vercel-Einstellungen ableiten. Vor einer Vorschau muss die Inhaberin bestätigen, dass ein getrenntes, bereits verfügbares Upstash-Konto bzw. Namespace ohne zusätzliche Kosten verwendet werden darf. Niemals Preview-Rate-Limits oder Secrets mit Production teilen. Falls es keine isolierte vorhandene Ressource ohne Zusatzkosten gibt, bleibt das Preview blockiert.

Da das Projekt vorhandene Kontakt-Endpunkte enthält, Preview-Variablen nicht unbesehen aus Production übernehmen. `CONTACT_ENABLED` darf im Preview nicht auf `true` gesetzt werden; keinen Maildienstschlüssel hinzufügen. Keine Kontaktmigration oder Kontaktkonfiguration ändern.

### Geschütztes Preview ohne Production-Datenbank

1. Vor dem Push im Vercel-Dashboard das verknüpfte Studio-Projekt prüfen: `main` bleibt Production-Branch; `fix/analytics-vercel-build` darf nur ein Preview erzeugen. Einen Push erst nach ausdrücklicher Freigabe ausführen, da er automatisch einen Build bzw. ein Preview auslösen kann.
2. Unter **Settings → Deployment Protection** Vercel Authentication für alle Preview-Deployments aktivieren. Zugriff nur den ausdrücklich benannten Projektmitgliedern geben. Keine Protection-Bypass-URL oder -Secrets an Testpersonen weitergeben. Vor dem Teilen in einem ausgeloggten Browser prüfen, dass das Preview nicht öffentlich erreichbar ist.
3. Für `fix/analytics-vercel-build` ausschließlich **Preview-scoped** Environment Variables setzen. Keine Production-Variable für Preview freigeben oder kopieren. `VITE_SUPABASE_URL` und `VITE_SUPABASE_PUBLISHABLE_KEY` müssen zu einem eigenen, nichtproduktiven Supabase-Projekt mit separaten Testkonten gehören. Die URL und Projekt-ID vor dem ersten Login gegen das Testprojekt abgleichen.
4. Keine Production-URL, keinen Production-Schlüssel, keinen `service_role`-Schlüssel und keine Produktionsdatenbank-URL im Preview hinterlegen. Preview-Migrationen dürfen niemals gegen Production laufen. Wenn kein isoliertes, autorisiertes Supabase-Testprojekt existiert, Preview nicht verbinden und den Schritt blockieren.
5. Upstash-URL und -Token nur verwenden, wenn ein bereits verfügbarer, nichtproduktiver Namespace ohne Zusatzkosten bestätigt ist; `RATE_LIMIT_SECRET` separat und nur für Preview setzen. Ohne Isolation keine gemeinsamen Production-Rate-Limits verwenden.
6. `CONTACT_ENABLED` im Preview unset oder `false` lassen und keinen Maildienstschlüssel einrichten. Dadurch kann das Preview keine Kontaktanfragen versenden; bestehende Kontaktkonfiguration und -migrationen bleiben unverändert.
7. Erst nach geprüften Schutz- und Variableneinstellungen den freigegebenen Preview-Build testen. Anmeldung, TOTP und Analytics-Zugriffe ausschließlich mit Testkonten und gegen das isolierte Projekt prüfen. Bei jeder unerwarteten Projekt-ID oder Produktionsverbindung sofort abbrechen und Preview-Variablen entfernen.
8. Preview-URL nicht öffentlich teilen. Nach der Abnahme Testzugänge und Preview-Daten nach dem freigegebenen Verfahren widerrufen bzw. entfernen; kein automatisches Promotion oder Production Deployment auslösen.

### Schutz und Kostenentscheidung

- Vercel Deployment Protection mit **Vercel Authentication** aktivieren, bevor ein Preview-Link geteilt wird. Zugriff nur für die Projektinhaberin und ausdrücklich berechtigte Vercel-Benutzer. Auf Hobby ist laut Vercel-Dokumentation ein externer Benutzer pro Account möglich.
- **Password Protection nicht aktivieren:** laut aktueller Vercel-Preisseite nicht in Hobby enthalten; auf Pro kostet sie 20 USD pro geschütztem Projekt und Monat.
- Vercel Routing Middleware/Proxy verursacht laufzeitabhängige Compute-Nutzung. Vercel nennt für Hobby u. a. monatliche Inklusivmengen von 4 CPU-Stunden, 360 GB-Stunden bereitgestelltem Speicher und 1 Mio. Aufrufen; überschießende Nutzung bzw. Pro-Nutzung ist nach aktuellem Tarif zu prüfen. Matcher eng halten und vor Freigabe die tatsächlichen Projektlimits kontrollieren.
- Supabase Free könnte nur dann ohne Zusatzkosten genutzt werden, wenn die Inhaberin einen freien Slot oder ein bereits vorhandenes, isoliertes Testprojekt bestätigt. Der aktuell gemeldete volle Slot und die Free-Plan-Pausierung verhindern eine belastbare Preview-Freigabe.
- Keine neuen kostenpflichtigen Dienste oder Pläne aktivieren. Vercel- und Supabase-Tarife vor einer späteren Freigabe im Dashboard erneut prüfen.

## 6. Manuelle Release-Reihenfolge

- [ ] Projektinhaberin bestätigt isoliertes Supabase-Testprojekt und verfügbaren kostenlosen Projekt-Slot.
- [ ] Projektinhaberin bestätigt nichtproduktiven Upstash-Endpunkt/Namespace ohne zusätzliche Kosten.
- [ ] Read-only Schema- und Historienabgleich abgeschlossen; keine Kontaktobjekte verändert.
- [ ] Backupumfang und Restore-Test festgelegt und in isolierter Umgebung erfolgreich geprüft.
- [ ] Fünf Variablen mit Preview-Scope und ausschließlich nichtproduktiven Werten eingerichtet; keine Werte in Git oder Chat.
- [ ] Vercel Authentication und Zugriff für benannte Preview-Testpersonen aktiviert; Kosten/Quota bestätigt.
- [ ] `main` bleibt Production-Branch; `fix/analytics-vercel-build` erzeugt ausschließlich ein geschütztes Preview, das mit einem isolierten Supabase-Testprojekt verbunden ist.
- [ ] Erst nach separater ausdrücklicher Freigabe Preview-Deployment erstellen.
- [ ] Im Preview Migrationen in der gelisteten Reihenfolge prüfen/anwenden, pgTAP (43 Assertions), Auth/TOTP, Faktorentzug mit altem AAL2-Token, Session API, Proxy und REST-Zugriffe erneut abnehmen.
- [ ] Nach erfolgreicher Abnahme Preview-Daten und Testkonten nach vereinbartem Verfahren bereinigen; Deployment nicht automatisch in Production übernehmen.
- [ ] Produktive SQL-Migration bleibt ein eigener späterer Change mit eigenem Backup, geklärter Migrationshistorie und ausdrücklicher Produktionsfreigabe.

**Aktuelle Entscheidung:** Preview-Erstellung blockiert, bis ein isoliertes kostenloses Supabase-Projekt, ein nichtproduktiver Rate-Limit-Endpunkt und Vercel-Dashboardzugriff bestätigt sind. Die Checklist ist die Vorbereitung; sie autorisiert weder Deployment noch Produktionsänderung.

## Offizielle Tarif- und Betriebsdokumentation

- [Vercel Deployment Protection: Nutzung und Preise](https://vercel.com/docs/deployment-protection/usage-and-pricing)
- [Vercel Authentication](https://vercel.com/docs/deployment-protection/methods-to-protect-deployments/vercel-authentication)
- [Vercel Routing Middleware](https://vercel.com/docs/routing-middleware)
- [Vercel Functions: Nutzung und Preise](https://vercel.com/docs/functions/usage-and-pricing)
- [Supabase Preise und Free-Plan-Limits](https://supabase.com/pricing)
- [Supabase Backups](https://supabase.com/docs/guides/platform/backups)
- [Supabase Backup und Restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
