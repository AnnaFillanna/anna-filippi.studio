begin;

create schema if not exists analytics_private;
revoke all on schema analytics_private from public, anon, authenticated, service_role;

create table public.analytics_totp_enrollment_history (
  user_id uuid primary key references auth.users(id) on delete cascade,
  verified_at timestamptz not null default now()
);

create table public.analytics_totp_enrollment_permissions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  authorized_by uuid not null references auth.users(id),
  authorized_at timestamptz not null default now()
);

alter table public.analytics_totp_enrollment_history enable row level security;
alter table public.analytics_totp_enrollment_history force row level security;
revoke all on table public.analytics_totp_enrollment_history
  from public, anon, authenticated, service_role;

alter table public.analytics_totp_enrollment_permissions enable row level security;
alter table public.analytics_totp_enrollment_permissions force row level security;
revoke all on table public.analytics_totp_enrollment_permissions
  from public, anon, authenticated, service_role;

insert into public.analytics_totp_enrollment_history (user_id, verified_at)
select history.user_id, min(history.verified_at)
from (
  select factor.user_id, factor.updated_at as verified_at
  from auth.mfa_factors as factor
  where factor.factor_type = 'totp'
    and factor.status = 'verified'
  union all
  select session.user_id, method.updated_at
  from auth.mfa_amr_claims as method
  join auth.sessions as session on session.id = method.session_id
  where method.authentication_method = 'totp'
) as history
group by history.user_id
on conflict (user_id) do nothing;

create or replace function analytics_private.record_analytics_totp_enrollment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.factor_type = 'totp' and new.status = 'verified' then
    insert into public.analytics_totp_enrollment_history as existing (user_id, verified_at)
    values (new.user_id, statement_timestamp())
    on conflict (user_id) do update
      set verified_at = greatest(
        existing.verified_at,
        excluded.verified_at
      );
    delete from public.analytics_totp_enrollment_permissions
    where user_id = new.user_id;
  end if;
  return new;
end;
$$;

revoke all on function analytics_private.record_analytics_totp_enrollment()
  from public, anon, authenticated, service_role;

create trigger analytics_totp_enrollment_history_record
  after insert or update of status on auth.mfa_factors
  for each row
  when (new.factor_type = 'totp' and new.status = 'verified')
  execute function analytics_private.record_analytics_totp_enrollment();

create function public.analytics_totp_enrollment_allowed()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.analytics_project_members as member
      join public.analytics_projects as project
        on project.id = member.project_id
      where member.user_id = (select auth.uid())
        and project.slug = 'anna-filippi-studio'
        and project.is_active
    )
    and exists (
      select 1
      from public.analytics_totp_enrollment_permissions as permission
      left join public.analytics_totp_enrollment_history as history
        on history.user_id = permission.user_id
      where permission.user_id = (select auth.uid())
        and (history.user_id is null or permission.authorized_at > history.verified_at)
    );
$$;

revoke all on function public.analytics_totp_enrollment_allowed()
  from public, anon, service_role;
grant execute on function public.analytics_totp_enrollment_allowed() to authenticated;

create or replace function public.analytics_session_is_valid()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select auth.jwt() ->> 'aal') is distinct from 'aal2'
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

commit;
