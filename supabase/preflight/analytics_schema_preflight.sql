-- Ausschließlich lesende Vorabprüfung; dieses Skript verändert kein Schema
-- und keine Daten. Vor einer später freigegebenen Migration vollständig ausführen.

select
  current_database() as datenbank,
  current_setting('server_version') as postgresql_version,
  current_setting('server_version_num')::integer >= 150000 as unterstuetzt_nulls_not_distinct,
  to_regclass('auth.users') is not null as supabase_auth_users_vorhanden,
  to_regprocedure('auth.uid()') is not null as supabase_auth_uid_vorhanden,
  to_regprocedure('auth.jwt()') is not null as supabase_auth_jwt_vorhanden,
  to_regclass('supabase_migrations.schema_migrations') is not null as migrationshistorie_vorhanden;

-- Für die Sitzungsprüfung muss dieselbe Rolle verwendet werden wie bei der Migration.
with expected(tabellenname, spaltenname) as (
  values
    ('sessions', 'id'), ('sessions', 'user_id'), ('sessions', 'factor_id'),
    ('sessions', 'aal'), ('sessions', 'not_after'),
    ('mfa_factors', 'id'), ('mfa_factors', 'user_id'),
    ('mfa_factors', 'factor_type'), ('mfa_factors', 'status'),
    ('mfa_amr_claims', 'session_id'), ('mfa_amr_claims', 'authentication_method'),
    ('mfa_amr_claims', 'updated_at')
)
select expected.tabellenname, expected.spaltenname,
  format_type(attribute.atttypid, attribute.atttypmod) as datentyp,
  attribute.attname is not null as vorhanden,
  case when relation.oid is not null then has_table_privilege(current_user, relation.oid, 'SELECT') end as leserecht,
  case when relation.oid is not null then row_security_active(relation.oid) end as rls_fuer_aktuelle_rolle_aktiv
from expected
left join pg_namespace as namespace on namespace.nspname = 'auth'
left join pg_class as relation on relation.relnamespace = namespace.oid and relation.relname = expected.tabellenname
left join pg_attribute as attribute on attribute.attrelid = relation.oid
  and attribute.attname = expected.spaltenname and attribute.attnum > 0 and not attribute.attisdropped
order by expected.tabellenname, expected.spaltenname;

with expected(name) as (
  values
    ('analytics_projects'),
    ('analytics_project_members'),
    ('analytics_integrations'),
    ('analytics_daily_metrics'),
    ('analytics_search_queries'),
    ('analytics_sync_logs')
)
select
  expected.name as erwarteter_tabellenname,
  namespace.nspname as vorhandenes_schema,
  relation.relkind as relationstyp,
  coalesce(relation.relrowsecurity, false) as rls_aktiv,
  coalesce(relation.relforcerowsecurity, false) as rls_erzwungen
from expected
left join pg_class as relation
  on relation.relname = expected.name
left join pg_namespace as namespace
  on namespace.oid = relation.relnamespace
order by expected.name, namespace.nspname;

select
  namespace.nspname as schema_name,
  relation.relname as tabellenname,
  attribute.attname as spaltenname,
  format_type(attribute.atttypid, attribute.atttypmod) as datentyp,
  attribute.attnotnull as not_null,
  pg_get_expr(default_value.adbin, default_value.adrelid) as standardwert
from pg_class as relation
join pg_namespace as namespace on namespace.oid = relation.relnamespace
join pg_attribute as attribute on attribute.attrelid = relation.oid
left join pg_attrdef as default_value
  on default_value.adrelid = relation.oid
  and default_value.adnum = attribute.attnum
where namespace.nspname = 'public'
  and relation.relname in (
    'analytics_projects',
    'analytics_project_members',
    'analytics_integrations',
    'analytics_daily_metrics',
    'analytics_search_queries',
    'analytics_sync_logs'
  )
  and attribute.attnum > 0
  and not attribute.attisdropped
order by relation.relname, attribute.attnum;

select
  constraint_table.table_schema,
  constraint_table.table_name,
  constraint_table.constraint_name,
  constraint_table.constraint_type,
  constraint_definition.constraint_def
from information_schema.table_constraints as constraint_table
left join (
  select
    namespace.nspname as schema_name,
    relation.relname as table_name,
    constraint_record.conname as constraint_name,
    pg_get_constraintdef(constraint_record.oid, true) as constraint_def
  from pg_constraint as constraint_record
  join pg_class as relation on relation.oid = constraint_record.conrelid
  join pg_namespace as namespace on namespace.oid = relation.relnamespace
) as constraint_definition
  on constraint_definition.schema_name = constraint_table.table_schema
  and constraint_definition.table_name = constraint_table.table_name
  and constraint_definition.constraint_name = constraint_table.constraint_name
where constraint_table.table_schema = 'public'
  and constraint_table.table_name like 'analytics_%'
order by constraint_table.table_name, constraint_table.constraint_name;

select
  schemaname as schema_name,
  tablename as tabellenname,
  indexname as index_name,
  indexdef as index_definition
from pg_indexes
where schemaname = 'public'
  and tablename like 'analytics_%'
order by tablename, indexname;

select
  schemaname as schema_name,
  tablename as tabellenname,
  policyname as policy_name,
  permissive,
  roles,
  cmd as operation,
  qual as using_bedingung,
  with_check as with_check_bedingung
from pg_policies
where schemaname = 'public'
  and tablename like 'analytics_%'
order by tablename, policyname;

select
  table_schema,
  table_name,
  grantee,
  privilege_type,
  is_grantable
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name like 'analytics_%'
  and grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role')
order by table_name, grantee, privilege_type;

select
  namespace.nspname as schema_name,
  procedure.proname as funktionsname,
  pg_get_function_identity_arguments(procedure.oid) as argumente,
  pg_get_userbyid(procedure.proowner) as eigentuemer,
  procedure.prosecdef as security_definer,
  procedure.proconfig as funktionskonfiguration
from pg_proc as procedure
join pg_namespace as namespace on namespace.oid = procedure.pronamespace
where procedure.proname like 'analytics_%'
order by namespace.nspname, procedure.proname;

select
  role_name.rolname as rollenname,
  role_name.rolsuper as superuser,
  role_name.rolbypassrls as bypasses_rls,
  has_schema_privilege(role_name.rolname, 'public', 'USAGE') as public_schema_usage
from pg_roles as role_name
where role_name.rolname in ('anon', 'authenticated', 'service_role')
order by role_name.rolname;
