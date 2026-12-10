# Executive Suite — API and Hosting Cost Estimate

Companion to [EXECUTIVE_SUITE_MASTER_PROJECT_PLAN.md](EXECUTIVE_SUITE_MASTER_PROJECT_PLAN.md) §29–30. Prices checked on **10 Dec 2026** from vendor pages (linked). Anything marked *unverified* could not be confirmed on an official page.

## Assumptions

| Assumption | Value |
| --- | --- |
| Exchange rate | 1 USD = ₹92.41 (RBI/FBIL reference rate, 9 Dec 2026, via [MSEI archive](https://www.msei.in/markets/Currency/Historical-Data/RBIReferenceRateArchives.aspx)) |
| GST | 18% IGST on foreign online services for buyers without a GSTIN; a GST-registered business pays under reverse charge and may claim input credit ([DigitalOcean India tax](https://docs.digitalocean.com/platform/billing/taxes/ind/)) |
| Users | 1 Executive, 2–4 PAs |
| Volume | ~10 programmes/day; ~10 road journeys/day; 20 train/flight journeys/month |
| Routes API calls | ~900/month (1 planning + 2 refreshes per journey) |
| Train/flight lookups | ~480/month polling (every 15 min × 6 h × 20 journeys) + up to ~900 ad hoc |
| AI (P5) | 1 summary/day (~3k in / 800 out tokens) + 30 questions/day (~4k in / 400 out) |

## Unit prices

| Service | Plan | Price | Free allowance | Source |
| --- | --- | --- | --- | --- |
| DigitalOcean (Bangalore) | 2 vCPU / 4 GB / 80 GB | $24/mo; weekly backups +20% | 4 TB transfer | [pricing](https://www.digitalocean.com/pricing/droplets) |
| DigitalOcean (Bangalore) | 4 vCPU / 8 GB / 160 GB | $48/mo | 5 TB | same |
| Vultr (Bangalore/Mumbai) | 2 vCPU / 4 GB / 80 GB | $20/mo | 3 TB | Vultr public plans API; backups ~20% *unverified* |
| Akamai/Linode (Mumbai/Chennai) | 2 vCPU / 4 GB | $24/mo; backups $5 | 4 TB | [pricing](https://www.akamai.com/cloud/pricing) |
| Hostinger (India) | KVM 2: 2 vCPU / 8 GB | ₹779/mo (24-month prepay), renews ₹1,199 | — | [vps](https://www.hostinger.com/in/vps-hosting); GST inclusion *unverified* |
| Backblaze B2 | Storage | $6.95/TB-month | First 10 GB free | [pricing](https://www.backblaze.com/cloud-storage/pricing) |
| Cloudflare R2 | Storage | $0.0185/GB-month | 10 GB free; no egress fee | [pricing](https://developers.cloudflare.com/r2/pricing/) |
| Domain | .in / .com | $7.83 / $11.81 per year | — | [Porkbun](https://porkbun.com/products/domains) |
| Let's Encrypt | TLS | Free | — | [about](https://letsencrypt.org/about/) |
| Telegram Bot API | — | Free | — | [bots](https://core.telegram.org/bots) |
| Google Maps URLs | — | Free, no key | — | [Maps URLs](https://developers.google.com/maps/documentation/urls/get-started) |
| Google Routes (India pricing) | Essentials / Pro | $1.50 / $3.00 per 1,000 | 70,000 / 35,000 per month | [India pricing](https://developers.google.com/maps/billing-and-pricing/pricing-india) |
| Google Routes (global) | Essentials / Pro | $5 / $10 per 1,000 | 10,000 / 5,000 per month | [pricing](https://developers.google.com/maps/billing-and-pricing/pricing) |
| RailRadar | Developer / Growth | ₹999 / ₹2,999 + GST per month | Free tier non-commercial (100 or 500 — pages disagree) | [pricing](https://railradar.in/pricing) |
| AeroDataBox | Pro | $7.50 (API.market) – $8 (RapidAPI) per month, 5,000 units | Basic 400 units, non-commercial | [pricing](https://aerodatabox.com/pricing/) |
| AviationStack | Basic | $49.99/mo | 100 req/mo, non-commercial | [pricing](https://aviationstack.com/pricing) |
| FlightAware AeroAPI | Standard | $100/mo minimum | — | [AeroAPI](https://www.flightaware.com/commercial/aeroapi/) |
| Claude API | Haiku 5.5 / Sonnet 5.5 | $0.10/$0.50 · $2/$10 per million tokens (in/out) | — | [pricing](https://platform.claude.com/docs/en/about-claude/pricing) |
| Sentry | Developer / Team | Free (1 user, 5k errors) / $26 per month annual | — | [pricing](https://sentry.io/pricing/) |
| UptimeRobot | Free | Free (50 monitors, 5-min checks) | — | [pricing](https://uptimerobot.com/pricing/) |

## Monthly cost by tier (INR, incl. 18% GST on foreign services)

| Item | Basic (MVP) | Professional | Advanced |
| --- | --- | --- | --- |
| VPS + backups | DO 2/4 + weekly backups: $28.80 → **₹3,141** | ₹3,141 | DO 4/8 + backups: $57.60 → **₹6,281** |
| Domain (.in, monthly share) | ₹71 | ₹71 | ₹71 |
| Off-site backups | ₹0 (< 10 GB) | ₹0 | ₹0–100 |
| Telegram, Maps URLs, uptime | ₹0 | ₹0 | ₹0 |
| Google Routes / Places | ₹0 (not used) | ₹0 (inside free caps) | ₹0–500 (usage-dependent) |
| Train status | ₹0 (manual) | RailRadar Developer ₹1,179 | RailRadar Growth ₹3,539 |
| Flight status | ₹0 (manual) | AeroDataBox Pro ($8) ₹872 | AeroAPI Standard ($100 min) ₹10,904 |
| AI (Phase 5) | ₹0 | Haiku ~$0.80 → ₹87 | Sonnet ~$15 → ₹1,636 |
| Error tracking | ₹0 | ₹0 | Sentry Team $26 → ₹2,835 |
| **Total / month** | **≈ ₹3,210** | **≈ ₹5,350** | **≈ ₹25,270** (+ usage) |

**Budget variant:** Vultr 2/4 at $20 (₹2,181 incl. GST) → Basic ≈ ₹2,250/month.

## Calculation notes

- INR = USD × 92.41 × 1.18 for foreign services; Indian-billed services (RailRadar) = list price × 1.18.
- Routes API at ~900 calls/month is ~1.3% of the India Essentials free cap and ~9% of the global Essentials cap.
- AeroDataBox: a status call is reportedly 2 units (*unverified*, from an API.market tutorial) → ~2,800 units at the worst-case 1,400 calls, inside the 5,000-unit Pro plan. Webhooks (1 credit per notification) reduce this further.
- AI estimate: 3.69 M input + 0.38 M output tokens/month; allow 1.5–2× output for model thinking.

## Unknowns and usage-dependent costs

- Eligibility for Google's India pricing (billed in India + mostly Indian usage).
- RailRadar free-tier size; AeroDataBox units per call; FlightAware per-alert cost.
- Malayalam token usage in AI (likely higher than English).
- Google Play developer registration and Apple developer membership fees for Phase 4 (*not verified in this research*).
- Speech-to-text for Malayalam voice (Google `ml-IN` ~ $0.016/min, *partly unverified*).

## Cost controls

- No paid API is enabled until a month of manual use shows the need (gate before Phase 3).
- Google Cloud: daily quota caps per API (budgets only alert), keys restricted by IP and API.
- Provider plans with hard caps (RailRadar returns 429 at the cap; no overage).
- AI: per-user daily token budget; Haiku by default.
