-- The database roles (docs/SECURITY_PLAN.md): run once as the owner, before the first migration.
--   psql -v app_password="'…'" [-v backup_password="'…'"] -f deploy/roles.sql
-- es_app: the running app; reads and writes rows, cannot change tables. es_backup: may only read.
\set ON_ERROR_STOP on
SELECT 'CREATE ROLE es_app LOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'es_app') \gexec
ALTER ROLE es_app PASSWORD :app_password;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO es_app;
ALTER DEFAULT PRIVILEGES FOR ROLE es_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO es_app;
ALTER DEFAULT PRIVILEGES FOR ROLE es_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO es_app;
\if :{?backup_password}
SELECT 'CREATE ROLE es_backup LOGIN REPLICATION' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'es_backup') \gexec
ALTER ROLE es_backup REPLICATION PASSWORD :backup_password;
GRANT pg_read_all_data TO es_backup;
\endif
