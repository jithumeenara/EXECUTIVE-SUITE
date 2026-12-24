-- Phase 3 of the MP / MLA rebuild: logins (Better Auth with user names), the audit log, the
-- MP / MLA and the term, and who receives each alert.
-- One office role for every login and one Global Admin (index one_global_admin). Accounts are
-- switched off, never deleted. The audit log is append-only for the app's role es_app.
-- Safe to run twice.

CREATE TABLE IF NOT EXISTS "user" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "username" TEXT,
    "displayUsername" TEXT,
    "role" TEXT NOT NULL DEFAULT 'office',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "switchedOffAt" TIMESTAMP(3),
    "locale" VARCHAR(5) NOT NULL DEFAULT 'en',
    "failedSignIns" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "user_email_key" ON "user"("email");
CREATE UNIQUE INDEX IF NOT EXISTS "user_username_key" ON "user"("username");
-- Only one Global Admin, ever (switched off or not).
CREATE UNIQUE INDEX IF NOT EXISTS "one_global_admin" ON "user"("role") WHERE "role" = 'superadmin';

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_role_check') THEN
    ALTER TABLE "user" ADD CONSTRAINT "user_role_check" CHECK ("role" IN ('superadmin', 'office'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_locale_check') THEN
    ALTER TABLE "user" ADD CONSTRAINT "user_locale_check" CHECK ("locale" IN ('en', 'ml'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_failed_check') THEN
    ALTER TABLE "user" ADD CONSTRAINT "user_failed_check" CHECK ("failedSignIns" >= 0);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "session" (
    "id" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "userId" TEXT NOT NULL,
    CONSTRAINT "session_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "session_token_key" ON "session"("token");
CREATE INDEX IF NOT EXISTS "session_userId_idx" ON "session"("userId");

CREATE TABLE IF NOT EXISTS "account" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3),
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "scope" TEXT,
    "password" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "account_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "account_userId_idx" ON "account"("userId");

CREATE TABLE IF NOT EXISTS "verification" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "verification_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "verification_identifier_idx" ON "verification"("identifier");

CREATE TABLE IF NOT EXISTS "rateLimit" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "lastRequest" BIGINT NOT NULL,
    CONSTRAINT "rateLimit_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "rateLimit_key_key" ON "rateLimit"("key");

CREATE TABLE IF NOT EXISTS "audit_logs" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorKind" TEXT NOT NULL,
    "actorId" TEXT,
    "actorStaffId" TEXT,
    "actorName" TEXT,
    "channel" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "summary" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "audit_logs_entityType_entityId_createdAt_idx" ON "audit_logs"("entityType", "entityId", "createdAt");
CREATE INDEX IF NOT EXISTS "audit_logs_actorId_createdAt_idx" ON "audit_logs"("actorId", "createdAt");
CREATE INDEX IF NOT EXISTS "audit_logs_createdAt_idx" ON "audit_logs"("createdAt");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'audit_logs_actor_check') THEN
    -- A login has its account, a staff row its row; what the app did has neither.
    ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_check" CHECK (
      ("actorKind" = 'user' AND "actorStaffId" IS NULL)
      OR ("actorKind" = 'staff' AND "actorId" IS NULL)
      OR ("actorKind" = 'app' AND "actorId" IS NULL AND "actorStaffId" IS NULL)
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'audit_logs_channel_check') THEN
    ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_channel_check" CHECK ("channel" IN ('app', 'telegram', 'system'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "member" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "name" TEXT NOT NULL,
    "post" TEXT NOT NULL,
    "designation" TEXT,
    "seat" TEXT NOT NULL,
    "termFrom" DATE NOT NULL,
    "termTo" DATE NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,
    CONSTRAINT "member_pkey" PRIMARY KEY ("id")
);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'member_one_row') THEN
    ALTER TABLE "member" ADD CONSTRAINT "member_one_row" CHECK ("id" = 1);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'member_post_check') THEN
    ALTER TABLE "member" ADD CONSTRAINT "member_post_check" CHECK ("post" IN ('MLA', 'LS', 'RS'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'member_term_check') THEN
    ALTER TABLE "member" ADD CONSTRAINT "member_term_check" CHECK ("termTo" > "termFrom");
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "alert_recipients" (
    "alert" TEXT NOT NULL,
    "executive" BOOLEAN NOT NULL,
    "pa" BOOLEAN NOT NULL,
    "along" BOOLEAN NOT NULL,
    "driver" BOOLEAN NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,
    CONSTRAINT "alert_recipients_pkey" PRIMARY KEY ("alert")
);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'alert_recipients_alert_check') THEN
    ALTER TABLE "alert_recipients" ADD CONSTRAINT "alert_recipients_alert_check"
      CHECK ("alert" IN ('fileStuck', 'fileStill', 'lastDate', 'fundUsed', 'yearEnd', 'workDone', 'weekly', 'onTheWay', 'leftYet'));
  END IF;
END $$;

-- Foreign keys. Sign-in data goes with its account; business records only lose the link.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'session_userId_fkey') THEN
    ALTER TABLE "session" ADD CONSTRAINT "session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'account_userId_fkey') THEN
    ALTER TABLE "account" ADD CONSTRAINT "account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'audit_logs_actorId_fkey') THEN
    ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'member_updatedById_fkey') THEN
    ALTER TABLE "member" ADD CONSTRAINT "member_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'alert_recipients_updatedById_fkey') THEN
    ALTER TABLE "alert_recipients" ADD CONSTRAINT "alert_recipients_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Append-only: nobody may change or remove an audit entry, the Global Admin included.
-- (REVOKE is safe to repeat; the role exists in every database made by scripts/dev-db.mjs.)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'es_app') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON "audit_logs" FROM es_app;
  END IF;
END $$;
