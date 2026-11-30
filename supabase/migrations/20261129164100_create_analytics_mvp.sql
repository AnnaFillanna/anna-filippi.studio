begin;

do $$
begin
  if current_setting('server_version_num')::integer < 150000 then
    raise exception 'Analytics erfordert PostgreSQL 15 oder neuer (NULLS NOT DISTINCT).';
  end if;
  if to_regclass('auth.users') is null or to_regprocedure('auth.uid()') is null
    or to_regprocedure('auth.jwt()') is null
    or to_regclass('auth.sessions') is null
    or to_regclass('auth.mfa_factors') is null
    or to_regclass('auth.mfa_amr_claims') is null then
    raise exception 'Supabase Auth ist nicht verfügbar; Migration abgebrochen.';
  end if;
  if not has_table_privilege(current_user, 'auth.sessions', 'SELECT')
    or not has_table_privilege(current_user, 'auth.mfa_factors', 'SELECT')
    or not has_table_privilege(current_user, 'auth.mfa_amr_claims', 'SELECT')
    or row_security_active('auth.sessions'::regclass)
    or row_security_active('auth.mfa_factors'::regclass)
    or row_security_active('auth.mfa_amr_claims'::regclass) then
    raise exception 'Migration benötigt lesenden Auth-Zugriff ohne RLS-Filter für den Funktionsbesitzer.';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'anon')
    or not exists (select 1 from pg_roles where rolname = 'authenticated')
    or not exists (select 1 from pg_roles where rolname = 'service_role') then
    raise exception 'Erforderliche Supabase-Datenbankrollen fehlen; Migration abgebrochen.';
  end if;
end;
$$;

create table public.analytics_projects (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique
    constraint analytics_projects_slug_check
    check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  name text not null
    constraint analytics_projects_name_check
    check (char_length(name) between 1 and 120),
  primary_domain text not null
    constraint analytics_projects_domain_check
    check (primary_domain ~ '^[a-z0-9.-]+$'),
  timezone text not null default 'Europe/Berlin'
    constraint analytics_projects_timezone_check
    check (char_length(timezone) between 1 and 64),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.analytics_project_members (
  project_id uuid not null
    references public.analytics_projects(id) on delete cascade,
  user_id uuid not null
    references auth.users(id) on delete cascade,
  role text not null
    constraint analytics_project_members_role_check
    check (role in ('owner', 'admin', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create index analytics_project_members_user_project_idx
  on public.analytics_project_members (user_id, project_id);

create table public.analytics_integrations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null
    references public.analytics_projects(id) on delete cascade,
  provider text not null
    constraint analytics_integrations_provider_check
    check (provider in (
      'google_search_console',
      'google_analytics',
      'bing_webmaster',
      'pagespeed_insights',
      'open_seo',
      'manual'
    )),
  external_property_id text not null
    constraint analytics_integrations_property_check
    check (char_length(external_property_id) between 1 and 512),
  status text not null default 'pending'
    constraint analytics_integrations_status_check
    check (status in ('pending', 'connected', 'paused', 'error', 'revoked')),
  granted_scopes text[] not null default '{}',
  last_attempt_at timestamptz,
  last_success_at timestamptz,
  last_error_code text
    constraint analytics_integrations_error_code_check
    check (last_error_code is null or last_error_code ~ '^[a-z0-9_-]{1,80}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint analytics_integrations_project_provider_property_key
    unique (project_id, provider, external_property_id),
  constraint analytics_integrations_id_project_provider_key
    unique (id, project_id, provider)
);

create index analytics_integrations_project_status_idx
  on public.analytics_integrations (project_id, status);

create table public.analytics_daily_metrics (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null
    references public.analytics_projects(id) on delete cascade,
  integration_id uuid,
  source text not null
    constraint analytics_daily_metrics_source_check
    check (source in (
      'google_search_console',
      'google_analytics',
      'bing_webmaster',
      'pagespeed_insights',
      'open_seo',
      'manual'
    )),
  metric_key text not null
    constraint analytics_daily_metrics_metric_key_check
    check (metric_key ~ '^[a-z][a-z0-9_]{0,63}$'),
  metric_date date not null,
  value numeric,
  unit text not null
    constraint analytics_daily_metrics_unit_check
    check (unit in ('count', 'ratio', 'position', 'milliseconds', 'score')),
  dimensions jsonb not null default '{}'::jsonb
    constraint analytics_daily_metrics_dimensions_check
    check (jsonb_typeof(dimensions) = 'object'
      and octet_length(dimensions::text) <= 2048),
  dimensions_key text generated always as (dimensions::text) stored,
  data_status text not null default 'available'
    constraint analytics_daily_metrics_status_check
    check (data_status in ('available', 'partial', 'no_data', 'stale', 'unavailable')),
  source_updated_at timestamptz,
  synced_at timestamptz not null default now(),
  constraint analytics_daily_metrics_value_check
    check (value is null or value >= 0),
  constraint analytics_daily_metrics_missing_value_check
    check (data_status not in ('no_data', 'unavailable') or value is null),
  constraint analytics_daily_metrics_integration_project_fk
    foreign key (integration_id, project_id, source)
    references public.analytics_integrations (id, project_id, provider)
    on delete cascade,
  constraint analytics_daily_metrics_idempotency_key
    unique nulls not distinct
      (project_id, integration_id, source, metric_key, metric_date, dimensions_key)
);

create index analytics_daily_metrics_project_date_idx
  on public.analytics_daily_metrics (project_id, metric_date desc);
create index analytics_daily_metrics_project_source_date_idx
  on public.analytics_daily_metrics (project_id, source, metric_date desc);

create table public.analytics_search_queries (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null
    references public.analytics_projects(id) on delete cascade,
  integration_id uuid,
  source text not null
    constraint analytics_search_queries_source_check
    check (source in ('google_search_console', 'bing_webmaster')),
  metric_date date not null,
  query text
    constraint analytics_search_queries_query_length_check
    check (query is null or char_length(query) <= 512),
  page_url text
    constraint analytics_search_queries_page_url_length_check
    check (page_url is null or char_length(page_url) <= 2048),
  country text
    constraint analytics_search_queries_country_length_check
    check (country is null or char_length(country) between 2 and 3),
  device text
    constraint analytics_search_queries_device_check
    check (device is null or device in ('desktop', 'mobile', 'tablet', 'unknown')),
  clicks bigint,
  impressions bigint,
  ctr numeric,
  avg_position numeric,
  data_status text not null default 'available'
    constraint analytics_search_queries_status_check
    check (data_status in ('available', 'partial', 'no_data', 'stale', 'unavailable')),
  source_updated_at timestamptz,
  synced_at timestamptz not null default now(),
  constraint analytics_search_queries_clicks_check
    check (clicks is null or clicks >= 0),
  constraint analytics_search_queries_impressions_check
    check (impressions is null or impressions >= 0),
  constraint analytics_search_queries_ctr_check
    check (ctr is null or ctr between 0 and 1),
  constraint analytics_search_queries_position_check
    check (avg_position is null or avg_position >= 0),
  constraint analytics_search_queries_missing_values_check
    check (data_status not in ('no_data', 'unavailable')
      or (clicks is null and impressions is null and ctr is null and avg_position is null)),
  constraint analytics_search_queries_integration_project_fk
    foreign key (integration_id, project_id, source)
    references public.analytics_integrations (id, project_id, provider)
    on delete cascade,
  constraint analytics_search_queries_idempotency_key
    unique nulls not distinct
      (project_id, integration_id, source, metric_date, query, page_url, country, device)
);

create index analytics_search_queries_project_date_idx
  on public.analytics_search_queries (project_id, metric_date desc);
create index analytics_search_queries_project_query_date_idx
  on public.analytics_search_queries (project_id, query, metric_date desc);
create index analytics_search_queries_project_page_date_idx
  on public.analytics_search_queries (project_id, page_url, metric_date desc);

create table public.analytics_sync_logs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  integration_id uuid not null,
  source text not null
    constraint analytics_sync_logs_source_check
    check (source in (
      'google_search_console',
      'google_analytics',
      'bing_webmaster',
      'pagespeed_insights',
      'open_seo',
      'manual'
    )),
  period_start date,
  period_end date,
  status text not null
    constraint analytics_sync_logs_status_check
    check (status in ('running', 'succeeded', 'partial', 'failed', 'cancelled')),
  rows_received integer not null default 0
    constraint analytics_sync_logs_rows_received_check
    check (rows_received >= 0),
  rows_upserted integer not null default 0
    constraint analytics_sync_logs_rows_upserted_check
    check (rows_upserted >= 0),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  error_code text
    constraint analytics_sync_logs_error_code_check
    check (error_code is null or error_code ~ '^[a-z0-9_-]{1,80}$'),
  constraint analytics_sync_logs_period_check
    check ((period_start is null and period_end is null)
      or (period_start is not null and period_end is not null and period_start <= period_end)),
  constraint analytics_sync_logs_finished_check
    check (finished_at is null or finished_at >= started_at),
  constraint analytics_sync_logs_integration_project_fk
    foreign key (integration_id, project_id, source)
    references public.analytics_integrations (id, project_id, provider)
    on delete cascade
);

create index analytics_sync_logs_project_started_idx
  on public.analytics_sync_logs (project_id, started_at desc);
create index analytics_sync_logs_integration_started_idx
  on public.analytics_sync_logs (integration_id, started_at desc);

insert into public.analytics_projects (slug, name, primary_domain, timezone)
values ('anna-filippi-studio', 'Anna Filippi Studio', 'annafilippi.studio', 'Europe/Berlin')
on conflict (slug) do nothing;

alter table public.analytics_projects enable row level security;
alter table public.analytics_project_members enable row level security;
alter table public.analytics_integrations enable row level security;
alter table public.analytics_daily_metrics enable row level security;
alter table public.analytics_search_queries enable row level security;
alter table public.analytics_sync_logs enable row level security;

alter table public.analytics_projects force row level security;
alter table public.analytics_project_members force row level security;
alter table public.analytics_integrations force row level security;
alter table public.analytics_daily_metrics force row level security;
alter table public.analytics_search_queries force row level security;
alter table public.analytics_sync_logs force row level security;

revoke all privileges on table
  public.analytics_projects,
  public.analytics_project_members,
  public.analytics_integrations,
  public.analytics_daily_metrics,
  public.analytics_search_queries,
  public.analytics_sync_logs
  from public, anon, authenticated, service_role;

grant select on table
  public.analytics_projects,
  public.analytics_project_members,
  public.analytics_integrations,
  public.analytics_daily_metrics,
  public.analytics_search_queries,
  public.analytics_sync_logs
  to authenticated;

create function public.analytics_session_is_valid()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select auth.jwt() ->> 'aal') <> 'aal2'
      or (select auth.jwt() ->> 'session_id') !~* '^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$'
      or (select auth.jwt() ->> 'iat') !~ '^[0-9]{1,12}$'
      then false
    else exists (
      select 1
      from auth.sessions as session
      join auth.mfa_factors as factor
        on factor.id = session.factor_id
        and factor.user_id = session.user_id
        and factor.factor_type = 'totp'
        and factor.status = 'verified'
      join auth.mfa_amr_claims as method
        on method.session_id = session.id
        and method.authentication_method = 'totp'
      where session.id = ((select auth.jwt() ->> 'session_id')::uuid)
        and session.user_id = (select auth.uid())
        and session.aal = 'aal2'
        and (session.not_after is null or session.not_after > now())
        -- Eine neue MFA-Bestätigung darf ältere Tokens derselben Sitzung nicht reaktivieren.
        and (select auth.jwt() ->> 'iat')::numeric > floor(extract(epoch from method.updated_at))
        and exists (
          select 1
          from jsonb_array_elements(
            case when jsonb_typeof((select auth.jwt() -> 'amr')) = 'array'
              then (select auth.jwt() -> 'amr')
              else '[]'::jsonb
            end
          ) as claim
          where claim ->> 'method' = 'totp'
            and claim ->> 'timestamp' = floor(extract(epoch from method.updated_at))::bigint::text
        )
    )
  end;
$$;

revoke all on function public.analytics_session_is_valid() from public, anon, authenticated, service_role;
grant execute on function public.analytics_session_is_valid() to authenticated;

create policy analytics_projects_member_select
  on public.analytics_projects for select to authenticated
  using (
    exists (
      select 1
      from public.analytics_project_members as member
      where member.project_id = analytics_projects.id
        and member.user_id = (select auth.uid())
    )
  );

-- Diese Mitgliedschaftsrichtlinie fragt keine Projekte/Mitgliedschaften ab und
-- verhindert dadurch eine rekursive Policy-Auswertung.
create policy analytics_project_members_self_select
  on public.analytics_project_members for select to authenticated
  using (user_id = (select auth.uid()));

create policy analytics_integrations_member_select
  on public.analytics_integrations for select to authenticated
  using (
    exists (
      select 1
      from public.analytics_project_members as member
      where member.project_id = analytics_integrations.project_id
        and member.user_id = (select auth.uid())
    )
  );

create policy analytics_daily_metrics_member_select
  on public.analytics_daily_metrics for select to authenticated
  using (
    exists (
      select 1
      from public.analytics_project_members as member
      where member.project_id = analytics_daily_metrics.project_id
        and member.user_id = (select auth.uid())
    )
  );

create policy analytics_search_queries_member_select
  on public.analytics_search_queries for select to authenticated
  using (
    exists (
      select 1
      from public.analytics_project_members as member
      where member.project_id = analytics_search_queries.project_id
        and member.user_id = (select auth.uid())
    )
  );

create policy analytics_sync_logs_member_select
  on public.analytics_sync_logs for select to authenticated
  using (
    exists (
      select 1
      from public.analytics_project_members as member
      where member.project_id = analytics_sync_logs.project_id
        and member.user_id = (select auth.uid())
    )
  );

create policy analytics_projects_aal2_required
  on public.analytics_projects as restrictive to authenticated
  using ((select public.analytics_session_is_valid()))
  with check ((select public.analytics_session_is_valid()));

create policy analytics_project_members_aal2_required
  on public.analytics_project_members as restrictive to authenticated
  using ((select public.analytics_session_is_valid()))
  with check ((select public.analytics_session_is_valid()));

create policy analytics_integrations_aal2_required
  on public.analytics_integrations as restrictive to authenticated
  using ((select public.analytics_session_is_valid()))
  with check ((select public.analytics_session_is_valid()));

create policy analytics_daily_metrics_aal2_required
  on public.analytics_daily_metrics as restrictive to authenticated
  using ((select public.analytics_session_is_valid()))
  with check ((select public.analytics_session_is_valid()));

create policy analytics_search_queries_aal2_required
  on public.analytics_search_queries as restrictive to authenticated
  using ((select public.analytics_session_is_valid()))
  with check ((select public.analytics_session_is_valid()));

create policy analytics_sync_logs_aal2_required
  on public.analytics_sync_logs as restrictive to authenticated
  using ((select public.analytics_session_is_valid()))
  with check ((select public.analytics_session_is_valid()));

comment on table public.analytics_projects is
  'Analytics-Projekte; jedes Messdatum wird projektbezogen gespeichert.';
comment on table public.analytics_project_members is
  'Explizite Projektmitgliedschaften; Rollen stammen nicht aus User-Metadaten.';
comment on table public.analytics_integrations is
  'Provider-Metadaten ohne API-Secrets oder OAuth-Tokens.';
comment on table public.analytics_daily_metrics is
  'Tagesaggregate; NULL und Datenstatus unterscheiden fehlende Werte von Null.';
comment on table public.analytics_search_queries is
  'Quellgetrennte Suchdimensionen mit nullsicherem Idempotenzschlüssel.';
comment on table public.analytics_sync_logs is
  'Sanitisierte Synchronisationsmetadaten ohne Secrets oder Kontaktinhalte.';

do $$
declare
  table_name text;
  operation text;
  role_name text;
begin
  foreach table_name in array array[
    'analytics_projects',
    'analytics_project_members',
    'analytics_integrations',
    'analytics_daily_metrics',
    'analytics_search_queries',
    'analytics_sync_logs'
  ] loop
    if not has_table_privilege('authenticated', 'public.' || table_name, 'SELECT') then
      raise exception 'authenticated benötigt SELECT auf %', table_name;
    end if;
    foreach operation in array array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] loop
      if has_table_privilege('authenticated', 'public.' || table_name, operation) then
        raise exception 'Unerwartetes authenticated-Recht % auf %', operation, table_name;
      end if;
    end loop;
    foreach role_name in array array['anon', 'service_role'] loop
      foreach operation in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] loop
        if has_table_privilege(role_name, 'public.' || table_name, operation) then
          raise exception 'Unerwartetes Recht % für % auf %', operation, role_name, table_name;
        end if;
      end loop;
    end loop;
  end loop;
end;
$$;

commit;
