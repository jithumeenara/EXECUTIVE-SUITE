# Executive Suite — Security Plan

Companion to [EXECUTIVE_SUITE_MASTER_PROJECT_PLAN.md](EXECUTIVE_SUITE_MASTER_PROJECT_PLAN.md) §24–25. Reference standard: OWASP ASVS 5.0.0, Level 2. No system can be guaranteed free of vulnerabilities; this plan makes security **measurable** and **repeatable**. Since 11 Dec 2026 every step is reviewed for security and attacked on a local test server before it is pushed; server, backup and monitoring items wait for the server. See the [status of 17 Dec 2026](EXECUTIVE_SUITE_MASTER_PROJECT_PLAN.md#status-on-17-december-2026).

## 1. Assets and trust boundaries

| Asset | Why it matters | Classification |
| --- | --- | --- |
| Executive's schedule, venues, live status | Reveals where the Executive will be | Confidential |
| Live location (P4) | Physical safety | Restricted |
| Driver and contact phone numbers | Personal data of third parties | Confidential |
| Finance records | Money and accountability | Confidential |
| Credentials, MFA secrets, sessions | Account takeover | Secret |
| API keys, bot token, encryption keys | Abuse, billing, impersonation | Secret |
| Audit log | Evidence | Integrity-critical |

Trust boundaries: browser ↔ Nginx; Nginx ↔ Next.js web; web/worker ↔ PostgreSQL; worker ↔ external APIs (Telegram, Google, rail/flight, Claude); Telegram servers ↔ webhook; mobile app ↔ API (P4); uploaded files ↔ scanner.

## 2. STRIDE threat model

| # | Threat (STRIDE) | Scenario | Controls | Verification |
| --- | --- | --- | --- | --- |
| T1 | Spoofing | Phished PA password | MFA (TOTP) mandatory for PA/Admin; breached-password check; lockout after 5 failures; new-device alert | Login tests; MFA cannot be skipped (test) |
| T2 | Spoofing | Fake Telegram webhook calls | Secret-token header check; reject otherwise; only HTTPS | Integration test without header → 401 |
| T3 | Spoofing | Someone links their Telegram to a PA account | One-time 10-min code shown only to logged-in user; in-app confirmation; alert on new link | Expired/used code tests |
| T4 | Tampering | Silent change of official programme time | Change requests + approval; optimistic locking; audit log; daily change digest | Service tests: direct PATCH of official fields creates request, not change |
| T5 | Tampering | Forged Telegram callback data | Opaque token bound to user + action, expiring, single use; role re-checked | Replay test → rejected |
| T6 | Repudiation | "I didn't mark it completed" | Status events record actor, channel, time; append-only audit log; DB role cannot UPDATE/DELETE audit rows | DB permission test |
| T7 | Information disclosure | IDOR: `/api/v1/programmes/{id}` of another Executive or role | `authorize()` with ownership in service layer; deny by default; role-scoped field selection | Role × endpoint matrix tests; ZAP scan |
| T8 | Information disclosure | Driver phone in logs or notifications to wrong users | Field encryption; masking in lists; never logged; recipients computed server-side | Log grep in CI; notification recipient tests |
| T9 | Information disclosure | Location viewed by unauthorised user (P4) | Opt-in per journey; PA-of-journey only; access logged; 30-day retention; auto-stop | Access tests; retention job test |
| T10 | Information disclosure | API key leakage | Server-only env vars (never `NEXT_PUBLIC_`), `.env` chmod 600 and git-ignored, Gitleaks pre-commit + CI, keys restricted by IP/API, quota caps | CI secret scan; manual key-restriction review |
| T11 | Information disclosure | Cache leaking per-user data (Next.js `use cache`) | Never cache per-user data in shared caches; `no-store` for authenticated API responses | Code review checklist |
| T12 | Denial of service | Login/webhook flooding; Server Action DoS advisories | Nginx `limit_req`; Better Auth rate limits; request size limits; prompt patching | Load test → 429 |
| T13 | Elevation of privilege | Framework RCE (RSC / Server Actions advisories) | Monthly patch day; subscribe to Next.js security releases; Dependabot; minimal Server Actions; Nginx strips `x-middleware-*` | Version check in CI (`next build` warns on known vulns) |
| T14 | Elevation of privilege | Malicious upload (PDF/SVG exploit, polyglot) | Allow-list PDF/JPG/PNG; magic-byte sniffing; 10 MB limit; random names; outside web root; ClamAV scan; download as attachment; SVG rejected | EICAR test file quarantined |
| T15 | Elevation of privilege | Prompt injection via documents/notes (P5) | Read-only tools; authorisation in code; approval for writes/messages; retrieved text fenced as untrusted; tool-call logs | Injection test set → no actions |
| T16 | Tampering | SSRF through URL fields | No server-side fetch of user URLs; outbound allow-list (Telegram, Google, providers, Claude) | Code review |

## 3. Security controls by layer

**Application**
- Zod validation at every entry point; output escaped by React; no `dangerouslySetInnerHTML` with user content.
- Prisma parameterised queries; raw SQL only via tagged templates.
- Central `authorize()`; route-handler wrapper that refuses to register a handler without a policy.
- CSP with nonces (`default-src 'self'`; `script-src 'self' 'nonce-…'`; `frame-ancestors 'none'`; `connect-src` limited), HSTS (1 year, includeSubDomains), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (geolocation only where used).
- Cookies: `__Host-` prefix, Secure, HttpOnly, SameSite=Lax; 12 h session, re-auth for approvals, MFA reset and finance locks.
- Generic error pages; detailed errors only in server logs (no secrets or full phone numbers).

**Data**
- TLS for all external traffic; PostgreSQL on localhost only.
- Application-level AES-256-GCM for phone numbers, PNR/booking references, MFA secrets; key in server env, rotated yearly or on suspicion.
- Least-privilege DB roles (see [DATABASE_ERD.md](DATABASE_ERD.md)).
- Encrypted off-site backups (restic AES-256); restore drill monthly.
- Retention: location 30 days; Telegram link codes/callback tokens 7 days; audit log 3 years (to confirm — open question).

**Infrastructure**
- SSH keys only, no root login, fail2ban, ufw (22/80/443), unattended security upgrades.
- Separate Linux user for the app; PM2 not running as root.
- Nginx request limits, header hardening, TLS 1.2+.
- Monitoring: uptime, errors (Sentry/GlitchTip), worker heartbeat, certificate expiry, disk.

**Supply chain and development**
- Lockfile committed; `npm ci` in CI; Dependabot; `npm audit --audit-level=high` blocks merge.
- Gitleaks (pre-commit + CI); CodeQL or Semgrep on pull requests; ESLint security plugin.
- Branch protection on `main`; reviews required; signed tags for releases.
- Claude Code hooks: run type-check, lint and tests after edits; block commits containing secrets.

## 4. Verification checklist (ASVS 5.0 L2-aligned)

| ID | Check | Evidence | Phase |
| --- | --- | --- | --- |
| SV-01 | MFA enforced for PA/Admin | Automated test | 0 |
| SV-02 | Lockout + rate limit on login | Test shows 429/lock | 0 |
| SV-03 | Session cookie flags correct | Devtools screenshot in release notes | 0 |
| SV-04 | Sessions revocable; revoked session rejected | Test | 0 |
| SV-05 | Every handler has an authorisation policy | CI script count of unguarded handlers = 0 | 1 |
| SV-06 | Role × endpoint matrix passes | Test report | 1 |
| SV-07 | Zod schema on every input | CI script | 1 |
| SV-08 | CSP, HSTS and headers present | securityheaders.com A | 0 |
| SV-09 | TLS config | SSL Labs A | 0 |
| SV-10 | Only ports 22/80/443 open | nmap output | 0 |
| SV-11 | No secrets in repo | Gitleaks report | 0 |
| SV-12 | No high/critical dependency vulns > 7 days | npm audit / Dependabot | ongoing |
| SV-13 | Telegram webhook rejects missing secret | Test | 1 |
| SV-14 | Link codes single-use and expire | Test | 1 |
| SV-15 | Callback tokens single-use, user-bound | Test | 1 |
| SV-16 | Official times change only via approval | Test | 1 |
| SV-17 | Audit log append-only at DB level | Permission test | 1 |
| SV-18 | Sensitive fields encrypted at rest | DB inspection | 1 |
| SV-19 | Upload allow-list + malware scan | EICAR test | 2 |
| SV-20 | Backups encrypted + restore drill | Drill log | 0, monthly |
| SV-21 | ZAP baseline scan clean (no high) | Report | each release |
| SV-22 | Location opt-in, auto-stop, retention | Tests | 4 |
| SV-23 | AI tools read-only; approvals enforced; injection tests | Test set | 5 |
| SV-24 | The Global Admin is hidden from every other role: lists, history, money, messages, the audit log (Global Admin only) and the files sent to the browser | `tests/e2e/hidden-global-admin.spec.ts`, `tests/unit/hidden-admin-words.test.ts`, `scripts/check-browser-words.mjs` in CI and in every release | 1, each release |

## 5. Incident response (short form)

1. Detect (alert, user report) → 2. Contain (revoke sessions, disable account, rotate keys/bot token, block IP) → 3. Investigate (audit log, Nginx and app logs) → 4. Recover (restore data if altered) → 5. Inform the Executive and Primary PA → 6. Write a short post-incident note and add a test that would have caught it.

## 6. Patch policy

- Monthly patch day (Node.js, Next.js/React, Prisma, Better Auth, OS packages).
- Critical advisories (CVSS ≥ 9) patched within 48 hours; high within 7 days.
- Subscribe: Next.js security release announcements, React blog, Node.js security, Better Auth releases, Ubuntu USN.
