# Executive Suite

Executive Daily Schedule, Programme Monitoring and Smart Journey Coordination System.

**Status: planning complete. No application code yet.** Implementation starts only after the plan is approved.

എക്സിക്യൂട്ടീവിന്റെ ദിവസ പരിപാടികൾ, യാത്രകൾ, പിക്കപ്പുകൾ എന്നിവ PA-മാർ നിയന്ത്രിക്കുന്ന ആപ്പിന്റെ ആസൂത്രണ രേഖകളാണ് ഈ റിപ്പോയിൽ ഉള്ളത്.

## Documents

| File | What it is |
| --- | --- |
| [docs/EXECUTIVE_SUITE_MASTER_PROJECT_PLAN.md](docs/EXECUTIVE_SUITE_MASTER_PROJECT_PLAN.md) | Master plan in 33 sections: requirements, workflows, UI, stack, architecture, security, costs, roadmap |
| [docs/DATABASE_ERD.md](docs/DATABASE_ERD.md) | PostgreSQL tables, enums, relations, roles |
| [docs/API_SPECIFICATION.md](docs/API_SPECIFICATION.md) | Endpoints, roles, validation and status rules |
| [docs/SECURITY_PLAN.md](docs/SECURITY_PLAN.md) | Threat model and verification checklist (OWASP ASVS 5.0) |
| [docs/IMPLEMENTATION_ROADMAP.md](docs/IMPLEMENTATION_ROADMAP.md) | Phases 0–5 with tasks and acceptance criteria |
| [docs/API_COST_ESTIMATE.md](docs/API_COST_ESTIMATE.md) | VPS and API costs in INR (Basic / Professional / Advanced) |
| [docs/EXECUTIVE_SUITE_PAGE_TRACKER.xlsx](docs/EXECUTIVE_SUITE_PAGE_TRACKER.xlsx) | Excel tracker: development phases, stage-wise tasks, every page and feature, progress |
| [docs/EXECUTIVE_SUITE_PLAN_MALAYALAM.html](docs/EXECUTIVE_SUITE_PLAN_MALAYALAM.html) | മലയാളത്തിലുള്ള പ്ലാൻ അവലോകനം (open in a browser) |

Online copies on claude.ai (private to the owner until shared):

- Master plan (Claude Doc): https://claude.ai/artifact/Qh7FYy4ZjxxHvcZgva482k
- Malayalam overview page: https://claude.ai/artifact/Uuu6DXCaZn5BCsmJ6KfqBm

## Planned stack (versions checked 10 Dec 2026)

Next.js 16.5 (App Router) · React 19.3 · TypeScript · Tailwind CSS 4 + shadcn/ui · PostgreSQL 18 · Prisma 7 · Better Auth (MFA) · pg-boss · grammY (Telegram) · Node.js 26 LTS · Ubuntu + Nginx + PM2.

Designed mobile-first for phones and tablets, and also works on desktop.
