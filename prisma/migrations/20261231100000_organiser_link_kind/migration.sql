-- The kind of programme a link for an organiser is for (owner, 25 Dec 2026): the office chooses it before
-- sending the link. Links made before this are for a function. Never "private".
-- Safe to run twice.

ALTER TABLE "organiser_links" ADD COLUMN IF NOT EXISTS "kind" VARCHAR(20) NOT NULL DEFAULT 'function';

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'organiser_links_kind_check') THEN
    ALTER TABLE "organiser_links" ADD CONSTRAINT "organiser_links_kind_check" CHECK ("kind" IN ('official', 'wedding', 'birthday', 'function'));
  END IF;
END $$;
