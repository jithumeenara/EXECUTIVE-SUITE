---
name: create-migration
description: Write a new database migration for Executive Suite the safe way. Next free Prisma folder name, SQL that is safe to run twice, the matching schema.prisma change, a dry run inside BEGIN … ROLLBACK on a copy, and no destructive statements. Use whenever a change needs a new table, column, index or constraint.
---

# Create a migration

Migrations live in `prisma/migrations/<YYYYMMDDHHMMSS>_<short_name>/migration.sql` and are applied
with `prisma migrate deploy`, in name order, once each.

## 1. Pick the name

`ls prisma/migrations | tail -5`. Use today's date and a time **later than the last folder**. Never
rename, reuse or change a migration that has been applied or pushed: write a new one.

## 2. Change `prisma/schema.prisma`, then write the SQL

Follow the neighbouring models for `@@map`, `@map` and types. Prisma can draft the SQL; then edit it:

- `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `CREATE [UNIQUE] INDEX IF NOT EXISTS`.
  Constraints, enum types and foreign keys inside a guarded
  `DO $$ BEGIN IF NOT EXISTS (…) THEN … END IF; END $$;`. New enum values with
  `ALTER TYPE … ADD VALUE IF NOT EXISTS` in a migration of their own (a new value cannot be used in
  the same transaction).
- `CHECK` constraints for values that must stay in a range, and unique indexes for "only one".
- A new column on a table with rows: nullable or with a default. Fill old rows with an `UPDATE` that
  has a `WHERE`.
- Links to `user`: business records use `RESTRICT` or `SET NULL`, never `CASCADE`. Cascade is only
  for the person's own sign-in data and settings. Deleting a user never deletes business data.
- The app signs in as the limited role `es_app`; new tables made by `es_owner` get read and write
  rights on their own (`scripts/dev-db.mjs`). A table that must stay append-only needs a `REVOKE`
  like the one for `audit_logs` in the init migration.
- Times are UTC (`timestamp(3)`), money is integer paise, secrets and phone numbers are sealed text.
- Start the file with a comment: what it is for and why, ending with "Safe to run twice."

## 3. Never

No `DROP TABLE`, `DROP COLUMN`, `TRUNCATE`, `DELETE`, `UPDATE` without `WHERE`,
`prisma migrate reset` or `db push`, not even to fix an error. If a change needs one, explain it and
wait for the user. If a migration fails, show the error and wait.

## 4. Dry run

Run the file **twice inside one `BEGIN … ROLLBACK`** on a copy:

    node .claude/skills/create-migration/dry-run.mjs prisma/migrations/<folder>/migration.sql

There is no production server yet, so the copy is the local test database `executive_suite_e2e`
(made from the development data). Once there is a production server, use a copy restored from its
backup, never production itself. Say plainly if the dry run could not be done.

## 5. Apply and check

`npm run db:e2e:migrate`, then `npx prisma generate`, then typecheck and tests. The development
database holds data the user typed in: apply there with `npx prisma migrate deploy` only after the
dry run passed, never with `migrate dev` when it offers a reset.

## 6. Report

The folder name, what it adds, both dry runs passing, and that a deploy needs `migrate deploy`.
