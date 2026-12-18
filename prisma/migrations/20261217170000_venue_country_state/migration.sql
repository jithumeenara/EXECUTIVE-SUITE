-- A venue's country and state (or region), next to its district (or city). Additive only: two empty
-- columns; existing venues keep everything and show no country (read as India).
ALTER TABLE "venues" ADD COLUMN IF NOT EXISTS "country" VARCHAR(80);
ALTER TABLE "venues" ADD COLUMN IF NOT EXISTS "state" VARCHAR(80);
