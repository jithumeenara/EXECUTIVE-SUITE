-- What the mascot says with a name, a title or a time in it (owner, 31 Dec 2026): the app writes the line down, the
-- voice maker (voice-maker/, on a computer of the office) fetches it and sends back the recording. Nothing of a
-- private programme is ever written here. Rows nobody asked for in two weeks go (src/server/voice-lines.ts).

CREATE TABLE IF NOT EXISTS "voice_lines" (
  "id" UUID NOT NULL,
  "key" CHAR(64) NOT NULL,
  "locale" VARCHAR(5) NOT NULL,
  "feel" VARCHAR(10) NOT NULL,
  "text" VARCHAR(300) NOT NULL,
  "needAt" TIMESTAMP(3) NOT NULL,
  "askedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "claimedAt" TIMESTAMP(3),
  "tries" INTEGER NOT NULL DEFAULT 0,
  "madeAt" TIMESTAMP(3),
  "audio" BYTEA,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "voice_lines_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "voice_lines_key_key" ON "voice_lines" ("key");
CREATE INDEX IF NOT EXISTS "voice_lines_madeAt_needAt_idx" ON "voice_lines" ("madeAt", "needAt");
CREATE INDEX IF NOT EXISTS "voice_lines_askedAt_idx" ON "voice_lines" ("askedAt");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'voice_lines_check') THEN
    ALTER TABLE "voice_lines" ADD CONSTRAINT "voice_lines_check"
      CHECK ("locale" IN ('en', 'ml') AND "feel" IN ('happy', 'fear', 'clear') AND ("madeAt" IS NULL) = ("audio" IS NULL) AND ("audio" IS NULL OR octet_length("audio") BETWEEN 500 AND 600000));
  END IF;
END $$;
-- Safe to run twice.
