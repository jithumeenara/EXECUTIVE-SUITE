-- Database, roles and rights for Executive Suite (MP / MLA edition).
-- Run as the PostgreSQL superuser (postgres), connected to the maintenance database "postgres".
-- deploy/setup-server.sh does this; the passwords are given with \set lines before this file:
--     \set owner_password '...'     \set app_password '...'
-- Without them no password is changed, so running this again is safe.
--
--   es_owner : owns the database and the tables; used only by `prisma migrate deploy`
--   es_app   : used by the running web app and worker; reads and writes rows, cannot change tables,
--              cannot change or delete an audit entry (the migrations also REVOKE it; the release
--              checks it again before switching over)
\set ON_ERROR_STOP on

SELECT 'CREATE ROLE es_owner LOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'es_owner') \gexec
SELECT 'CREATE ROLE es_app LOGIN'   WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'es_app') \gexec
\if :{?owner_password}
ALTER ROLE es_owner PASSWORD :'owner_password';
\endif
\if :{?app_password}
ALTER ROLE es_app PASSWORD :'app_password';
\endif
-- Neither role may be a superuser, create roles or databases.
ALTER ROLE es_owner NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
ALTER ROLE es_app NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;

SELECT 'CREATE DATABASE executive_suite_mp OWNER es_owner ENCODING ''UTF8'' TEMPLATE template0'
  WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'executive_suite_mp') \gexec
-- Times written by a column default (CURRENT_TIMESTAMP into "timestamp without time zone") are UTC.
ALTER DATABASE executive_suite_mp SET timezone TO 'UTC';
REVOKE CONNECT ON DATABASE executive_suite_mp FROM PUBLIC;
GRANT CONNECT ON DATABASE executive_suite_mp TO es_owner, es_app;

\connect executive_suite_mp
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT ALL ON SCHEMA public TO es_owner;
GRANT USAGE ON SCHEMA public TO es_app;
-- Tables and sequences made later by es_owner (the migrations) are open to es_app for rows only.
ALTER DEFAULT PRIVILEGES FOR ROLE es_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO es_app;
ALTER DEFAULT PRIVILEGES FOR ROLE es_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO es_app;
-- Tables that already exist (a repeat run after the migrations): same rights, then the audit log closed.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO es_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO es_app;
DO $$ BEGIN
  IF to_regclass('public.audit_logs') IS NOT NULL THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON public.audit_logs FROM es_app;
  END IF;
END $$;
