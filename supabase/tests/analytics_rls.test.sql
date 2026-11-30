begin;

select plan(43);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
)
values
  (
    'a1000000-0000-4000-8000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'analytics-owner@example.invalid',
    '', now(), now(), now()
  ),
  (
    'a1000000-0000-4000-8000-000000000002',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'analytics-viewer@example.invalid',
    '', now(), now(), now()
  )
on conflict (id) do nothing;

insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at)
values
  ('d1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', 'totp', 'verified', now(), now()),
  ('d1000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000002', 'totp', 'verified', now(), now()),
  ('d1000000-0000-4000-8000-000000000003', 'a1000000-0000-4000-8000-000000000001', 'totp', 'verified', now(), now());

insert into auth.sessions (id, user_id, factor_id, aal)
values
  ('e1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001', 'aal2'),
  ('e1000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000002', 'd1000000-0000-4000-8000-000000000002', 'aal2');

insert into auth.mfa_amr_claims (id, session_id, authentication_method, created_at, updated_at)
values
  ('f1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', 'totp', to_timestamp(1700000000), to_timestamp(1700000000)),
  ('f1000000-0000-4000-8000-000000000002', 'e1000000-0000-4000-8000-000000000002', 'totp', to_timestamp(1700000000), to_timestamp(1700000000));

insert into public.analytics_projects (id, slug, name, primary_domain, timezone)
values
  (
    'b1000000-0000-4000-8000-000000000001',
    'rls-test-project-a', 'RLS-Testprojekt A', 'project-a.example', 'Europe/Berlin'
  ),
  (
    'b1000000-0000-4000-8000-000000000002',
    'rls-test-project-b', 'RLS-Testprojekt B', 'project-b.example', 'Europe/Berlin'
  )
on conflict (id) do nothing;

insert into public.analytics_project_members (project_id, user_id, role)
values
  (
    'b1000000-0000-4000-8000-000000000001',
    'a1000000-0000-4000-8000-000000000001',
    'owner'
  ),
  (
    'b1000000-0000-4000-8000-000000000002',
    'a1000000-0000-4000-8000-000000000002',
    'viewer'
  )
on conflict (project_id, user_id) do nothing;

insert into public.analytics_integrations (
  id, project_id, provider, external_property_id, status
)
values
  (
    'c1000000-0000-4000-8000-000000000001',
    'b1000000-0000-4000-8000-000000000001',
    'google_search_console', 'test-property-a', 'connected'
  ),
  (
    'c1000000-0000-4000-8000-000000000002',
    'b1000000-0000-4000-8000-000000000002',
    'google_search_console', 'test-property-b', 'connected'
  )
on conflict (id) do nothing;

insert into public.analytics_daily_metrics (
  project_id, integration_id, source, metric_key, metric_date, value, unit, dimensions
)
values
  (
    'b1000000-0000-4000-8000-000000000001',
    'c1000000-0000-4000-8000-000000000001',
    'google_search_console', 'clicks', date '2026-01-01', 1, 'count', '{}'::jsonb
  ),
  (
    'b1000000-0000-4000-8000-000000000002',
    'c1000000-0000-4000-8000-000000000002',
    'google_search_console', 'clicks', date '2026-01-01', 2, 'count', '{}'::jsonb
  )
on conflict do nothing;

insert into public.analytics_daily_metrics (
  project_id, integration_id, source, metric_key, metric_date, value, unit, dimensions
)
values (
  'b1000000-0000-4000-8000-000000000001',
  'c1000000-0000-4000-8000-000000000001',
  'google_search_console', 'clicks', date '2026-01-01', 1, 'count', '{}'::jsonb
)
on conflict do nothing;

insert into public.analytics_search_queries (
  project_id, integration_id, source, metric_date, query, page_url, clicks, impressions
)
values
  (
    'b1000000-0000-4000-8000-000000000001',
    'c1000000-0000-4000-8000-000000000001',
    'google_search_console', date '2026-01-01', null, null, 1, 2
  ),
  (
    'b1000000-0000-4000-8000-000000000002',
    'c1000000-0000-4000-8000-000000000002',
    'google_search_console', date '2026-01-01', null, null, 2, 4
  )
on conflict do nothing;

insert into public.analytics_search_queries (
  project_id, integration_id, source, metric_date, query, page_url, clicks, impressions
)
values (
  'b1000000-0000-4000-8000-000000000001',
  'c1000000-0000-4000-8000-000000000001',
  'google_search_console', date '2026-01-01', null, null, 1, 2
)
on conflict do nothing;

insert into public.analytics_sync_logs (
  project_id, integration_id, source, status, rows_received, rows_upserted
)
values
  (
    'b1000000-0000-4000-8000-000000000001',
    'c1000000-0000-4000-8000-000000000001',
    'google_search_console', 'succeeded', 1, 1
  ),
  (
    'b1000000-0000-4000-8000-000000000002',
    'c1000000-0000-4000-8000-000000000002',
    'google_search_console', 'succeeded', 1, 1
  );

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2","session_id":"e1000000-0000-4000-8000-000000000001","iat":1700000001,"amr":[{"method":"totp","timestamp":1700000000}]}',
  true
);

select is(
  (select count(*) from public.analytics_projects where id = 'b1000000-0000-4000-8000-000000000001'),
  1::bigint, 'Projektmitglied kann sein Projekt lesen'
);
select is(
  (select count(*) from public.analytics_projects where id = 'b1000000-0000-4000-8000-000000000002'),
  0::bigint, 'Projektmitglied kann fremdes Projekt nicht lesen'
);
select is(
  (select count(*) from public.analytics_project_members where user_id = 'a1000000-0000-4000-8000-000000000001'),
  1::bigint, 'Mitglied kann nur die eigene Mitgliedschaft lesen'
);
select is(
  (select count(*) from public.analytics_project_members where user_id = 'a1000000-0000-4000-8000-000000000002'),
  0::bigint, 'Mitglied kann fremde Mitgliedschaften nicht lesen'
);
select is(
  (select count(*) from public.analytics_integrations where project_id = 'b1000000-0000-4000-8000-000000000001'),
  1::bigint, 'Mitglied kann Integration des eigenen Projekts lesen'
);
select is(
  (select count(*) from public.analytics_integrations where project_id = 'b1000000-0000-4000-8000-000000000002'),
  0::bigint, 'Mitglied kann fremde Integration nicht lesen'
);
select is(
  (select count(*) from public.analytics_daily_metrics where project_id = 'b1000000-0000-4000-8000-000000000001'),
  1::bigint, 'Mitglied kann Kennzahlen des eigenen Projekts lesen'
);
select is(
  (select count(*) from public.analytics_daily_metrics where project_id = 'b1000000-0000-4000-8000-000000000002'),
  0::bigint, 'Mitglied kann fremde Kennzahlen nicht lesen'
);
select is(
  (select count(*) from public.analytics_search_queries where project_id = 'b1000000-0000-4000-8000-000000000001'),
  1::bigint, 'Mitglied kann Suchanfragen des eigenen Projekts lesen'
);
select is(
  (select count(*) from public.analytics_search_queries where project_id = 'b1000000-0000-4000-8000-000000000002'),
  0::bigint, 'Mitglied kann fremde Suchanfragen nicht lesen'
);
select is(
  (select count(*) from public.analytics_sync_logs where project_id = 'b1000000-0000-4000-8000-000000000001'),
  1::bigint, 'Mitglied kann Sync-Protokolle des eigenen Projekts lesen'
);
select is(
  (select count(*) from public.analytics_sync_logs where project_id = 'b1000000-0000-4000-8000-000000000002'),
  0::bigint, 'Mitglied kann fremde Sync-Protokolle nicht lesen'
);
select is(
  (select count(*) from public.analytics_daily_metrics where project_id = 'b1000000-0000-4000-8000-000000000001'),
  1::bigint, 'Idempotenzschlüssel verhindert doppelte Tageskennzahlen'
);
select is(
  (select count(*) from public.analytics_search_queries where project_id = 'b1000000-0000-4000-8000-000000000001'),
  1::bigint, 'NULL-Dimensionen werden im Suchschlüssel als gleich behandelt'
);
select throws_ok(
  $$insert into public.analytics_project_members (project_id, user_id, role)
    values ('b1000000-0000-4000-8000-000000000001',
      'a1000000-0000-4000-8000-000000000002', 'owner')$$,
  '42501', null, 'Mitglied kann keine Rolle oder Mitgliedschaft vergeben'
);
select throws_ok(
  $$update public.analytics_project_members set role = 'owner'
    where project_id = 'b1000000-0000-4000-8000-000000000001'
      and user_id = 'a1000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'Mitglied kann eigene Rolle nicht erhöhen'
);

reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}',
  true
);
set local role authenticated;
select is((select count(*) from public.analytics_projects), 0::bigint, 'AAL1 kann keine Analytics-Projekte lesen');
select is((select count(*) from public.analytics_project_members), 0::bigint, 'AAL1 kann keine Mitgliedschaften lesen');
select is((select count(*) from public.analytics_integrations), 0::bigint, 'AAL1 kann keine Integrationen lesen');
select is((select count(*) from public.analytics_daily_metrics), 0::bigint, 'AAL1 kann keine Tageskennzahlen lesen');
select is((select count(*) from public.analytics_search_queries), 0::bigint, 'AAL1 kann keine Suchanfragen lesen');
select is((select count(*) from public.analytics_sync_logs), 0::bigint, 'AAL1 kann keine Sync-Protokolle lesen');

reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"e1000000-0000-4000-8000-000000000001","iat":1700000001,"amr":[{"method":"totp","timestamp":1700000000}]}',
  true
);
set local role authenticated;
select is(
  (select count(*) from public.analytics_projects),
  0::bigint, 'fehlender AAL-Claim verweigert Analytics-Zugriff'
);
select is((select count(*) from public.analytics_project_members), 0::bigint, 'fehlender AAL-Claim verweigert Mitgliedschaften');
select is((select count(*) from public.analytics_integrations), 0::bigint, 'fehlender AAL-Claim verweigert Integrationen');
select is((select count(*) from public.analytics_daily_metrics), 0::bigint, 'fehlender AAL-Claim verweigert Tageskennzahlen');
select is((select count(*) from public.analytics_search_queries), 0::bigint, 'fehlender AAL-Claim verweigert Suchanfragen');
select is((select count(*) from public.analytics_sync_logs), 0::bigint, 'fehlender AAL-Claim verweigert Sync-Protokolle');

reset role;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000001","aal":"aal2","iat":1700000001,"amr":[{"method":"totp","timestamp":1700000000}]}', true);
set local role authenticated;
select is((select count(*) from public.analytics_projects), 0::bigint, 'Fehlende Session-ID wird verweigert');

reset role;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000001","aal":"aal2","session_id":"ungueltig","iat":1700000001}', true);
set local role authenticated;
select is((select count(*) from public.analytics_projects), 0::bigint, 'Ungültige Session-ID wird verweigert');

reset role;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000001","aal":"aal2","session_id":"e1000000-0000-4000-8000-000000000001","amr":[{"method":"totp","timestamp":1700000000}]}', true);
set local role authenticated;
select is((select count(*) from public.analytics_projects), 0::bigint, 'Fehlender Ausstellungszeitpunkt wird verweigert');

reset role;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000001","aal":"aal2","session_id":"e1000000-0000-4000-8000-000000000002","iat":1700000001,"amr":[{"method":"totp","timestamp":1700000000}]}', true);
set local role authenticated;
select is((select count(*) from public.analytics_projects), 0::bigint, 'Fremde Session wird verweigert');

reset role;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000001","aal":"aal2","session_id":"e1000000-0000-4000-8000-000000000001","iat":1700000001,"amr":[{"method":"totp","timestamp":1700000000}]}', true);
delete from auth.mfa_factors where id = 'd1000000-0000-4000-8000-000000000001';
set local role authenticated;
select is((select count(*) from public.analytics_projects), 0::bigint, 'Entfernter Faktor sperrt Projekte');
select is((select count(*) from public.analytics_project_members), 0::bigint, 'Entfernter Faktor sperrt Mitgliedschaften');
select is((select count(*) from public.analytics_integrations), 0::bigint, 'Entfernter Faktor sperrt Integrationen');
select is((select count(*) from public.analytics_daily_metrics), 0::bigint, 'Entfernter Faktor sperrt Kennzahlen');
select is((select count(*) from public.analytics_search_queries), 0::bigint, 'Entfernter Faktor sperrt Suchanfragen');
select is((select count(*) from public.analytics_sync_logs), 0::bigint, 'Entfernter Faktor sperrt Sync-Protokolle');

reset role;
update auth.sessions set factor_id = 'd1000000-0000-4000-8000-000000000003' where id = 'e1000000-0000-4000-8000-000000000001';
update auth.mfa_amr_claims set updated_at = to_timestamp(1700000001) where id = 'f1000000-0000-4000-8000-000000000001';
set local role authenticated;
select is((select count(*) from public.analytics_projects), 0::bigint, 'Faktorwechsel reaktiviert altes Token bei gleicher Sekunde nicht');

reset role;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000001","aal":"aal2","session_id":"e1000000-0000-4000-8000-000000000001","iat":1700000002,"amr":[{"method":"totp","timestamp":1700000001}]}', true);
update auth.sessions set not_after = now() - interval '1 second' where id = 'e1000000-0000-4000-8000-000000000001';
set local role authenticated;
select is((select count(*) from public.analytics_projects), 0::bigint, 'Abgelaufene Session wird verweigert');

reset role;
delete from auth.sessions where id = 'e1000000-0000-4000-8000-000000000001';
set local role authenticated;
select is((select count(*) from public.analytics_projects), 0::bigint, 'Widerrufene Session wird verweigert');

reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"a1000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2","session_id":"e1000000-0000-4000-8000-000000000002","iat":1700000001,"amr":[{"method":"totp","timestamp":1700000000}],"user_metadata":{"role":"owner"}}',
  true
);
set local role authenticated;
select is(
  (select count(*) from public.analytics_projects where id = 'b1000000-0000-4000-8000-000000000001'),
  0::bigint, 'manipulierte User-Metadaten verleihen keine Projektrolle'
);

reset role;
set local role anon;
select throws_ok(
  $$select * from public.analytics_projects$$,
  '42501', null, 'Anonyme Rolle kann Analytics-Projekte nicht lesen'
);

reset role;
select * from finish();
rollback;
