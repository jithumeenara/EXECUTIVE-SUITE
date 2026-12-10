# Security, privacy and OPSEC for software holding a VIP's schedule and movements (Executive Suite)

Research date: 10 Dec 2026. Sources were fetched or searched on that date unless noted. Items marked **[unverified]** come from background knowledge and were NOT confirmed against a primary source in this session; verify before relying on them. Nothing below makes any system "100% secure"; each control only reduces risk.

Research limits: PIB (pib.gov.in), NPSA (npsa.gov.uk) and one Ontic page returned HTTP 403/404 to the fetch tool. The official DPDP Rules PDF was downloaded but could not be text-extracted, so DPDP Rule details below rely on secondary legal/news summaries.

## 1. Movement OPSEC: limiting who sees future movements

### Takeaway
No vendor-neutral standard for itinerary access controls was found; the consistent practice in protective-security guidance and EP vendors is need-to-know, role-based visibility of itineraries, a small circle of people who see the full plan, and varied routes/timings. Time-limited and redacted views (e.g. a driver sees only their own trip, only shortly before) are a sound design inference rather than a published rule.

### Cited Findings
- Ontic (EP / protective-intelligence platform) states not everyone should have access to sensitive executive information and that teams should collaborate without exposing sensitive profiles, investigations or protective intelligence unnecessarily — [Ontic, "How leading corporate security teams evaluate EP software"](https://ontic.co/resources/article/how-leading-corporate-security-teams-evaluate-executive-protection-software/) (accessed via search snippet, 10 Dec 2026)
- ZeroFox describes an itinerary-driven shared view for security operations, advance teams and executive assistants, with role-based access so each team sees what is relevant to them — [ZeroFox travel risk management](https://www.zerofox.com/solutions/executive-protection/travel-risk-management/) (search snippet, 10 Dec 2026)
- A travel-security operator checklist recommends sharing only what is operationally necessary and limiting itinerary access to a small number of principals — [DEV Community, travel security ops checklist](https://dev.to/xguardsecurity/how-travel-security-ops-actually-break-down-a-systems-level-pre-trip-checklist-for-operators-bl7) (search snippet; low-authority source)
- Ontic's trust page describes "least-privileged and role-based access models" and client-admin fine-grained permissions controlling who can access specific information — [Ontic Trust](https://ontic.co/trust/) (fetched 10 Dec 2026)
- UK NPSA travel advice for high-risk individuals: understand your journey, limit waiting time, use reputable carriers, vary route and departure/arrival times, and change plans if the risk is too high — [NPSA, Protect yourself away from home](https://www.npsa.gov.uk/protect-yourself-away-home) (search snippet only; page returned 403 to fetcher)
- NPSA notes a considerable amount of personal information is held by government and private organisations and is searchable by anyone — [NPSA, Protect information about you](https://www.npsa.gov.uk/protect-information-about-you) (search snippet)
- UK NCSC defines high-risk individuals to include political figures and their staff, and focuses guidance on accounts/devices (two-step verification, updates) and its Account Registration alert service — [NCSC, Cyber security for high-risk individuals (PDF)](https://ncsc.gov.uk/files/Cyber-security-high-risk-individuals.pdf); [NCSC, Defending democracy / MP guide](https://www.ncsc.gov.uk/guidance/mpguide) (search snippets)

### Inferences
- Adopt (high value, fits existing `visibleExecutiveIds` model): **need-to-know scoping per executive and per trip**. Extend the PA→executive assignment model to drivers: a driver account (or a driver link) sees only trips assigned to that driver.
- Adopt: **time-boxed visibility for drivers/external parties** — e.g. pickup details visible only from N hours before the pickup until shortly after completion; afterwards collapse to a "completed" record. Implement server-side (query filter on time), not by hiding in UI.
- Adopt: **two classification levels on each programme item**: "public" (can appear on shareable/printed public schedule: event name, venue city) vs "private/restricted" (exact pickup point, route, residence, accompanying persons). Exports, printouts, notifications and AI tools default to the public view.
- Adopt: **redacted views by role**: Executive and Lead PA see everything; PA sees assigned executives; driver sees pickup point, time, contact person, vehicle only; no other programme items.
- Adopt: **"future movements" read events in the audit log** (who viewed/exported a future itinerary), not only mutations — leak investigations need read trails. Consider rate limits/alerts on bulk export.
- Consider: varying routes is a protection-team decision; the app should not suggest or store "usual routes" for the executive as reusable templates visible to many users.

### Gaps
- No public SOP from Indian protection agencies (e.g. Kerala Police VIP security / SPG / state protocol departments) on digital itinerary handling was found; such documents are generally not public.
- No published EP-vendor documentation describing time-limited driver visibility specifically was found; this is a design recommendation, not an observed industry standard.

## 2. What comparable vendors state about security

### Takeaway
Serious EP vendors advertise third-party attestations (SOC 2 Type II, ISO 27001/27701), encryption in transit and at rest, least-privilege RBAC, comprehensive audit trails, dedicated tenancy and defined deletion after contract end. SSO, MFA, session limits, data residency, device management/remote wipe and watermarking were NOT visible on the pages reached.

### Cited Findings
- Ontic: "We successfully pass a SOC 2 audit every year and make that report available to clients"; ISO 27001 and ISO 27701 certified; CSA STAR Level One; FedRAMP Moderate authorization; CyberVadis Gold — [Ontic Trust](https://ontic.co/trust/) (fetched 10 Dec 2026)
- Ontic: "All data accessed or stored in the Ontic Platform is encrypted both in transit and at rest" (algorithms not stated on that page) — [Ontic Trust](https://ontic.co/trust/)
- Ontic: "Each client has a dedicated database in the cloud accessible only to its designated users"; "Comprehensive audit trails document user and system actions"; "All client data is securely and permanently deleted 30 days after contract termination"; employees background-checked with annual privacy training — [Ontic Trust](https://ontic.co/trust/)
- Ontic SOC 2 history: Type 1 in 2019, Type 2 + HIPAA security assessment announced 2021 — [PRWeb 2019](https://www.prweb.com/releases/ontic_successfully_achieves_soc_2_type_1_and_hipaa_compliance/prweb16451485.htm); [Ontic press release](https://ontic.co/press-release/ontic-completes-soc-2-type-2-examination-and-hipaa-security-compliance-assessment/)
- SOC 2 Type II assesses control operation over a period (typically 3–12 months) vs Type I point-in-time; buyers are advised to ask whether infrastructure is audited under SOC 2 Type II, ISO 27001 or equivalent — [vendor blog, EP AI agent](https://ep-ai-agent.vercel.app/blog/data-security-ai-executive-protection) (low-authority vendor source)
- Other EP products positioned in this market (not security-reviewed here): [Envoy executive protection software](https://envoy.com/solutions/executive-protection-software), [AlertMedia executive protection](https://www.alertmedia.com/solutions/executive-protection/), [Everbridge](https://www.everbridge.com/blog/how-tech-supports-executive-protection/), [Verkada](https://www.verkada.com/au/blog/why-were-launching-verkadas-executive-protection-solutions/), [CrossTrax EP](https://www.crosstrax.co/ep)

### Inferences
- Executive Suite is self-hosted and small; formal SOC 2/ISO 27001 certification is not realistic for the basic version, but the **controls behind them** are adoptable: written access-control policy, annual access review, backup/restore tests, vulnerability management, incident runbook, audit trail (already planned).
- Adopt now (cheap, matches buyer expectations): encryption in transit (TLS), **disk/volume encryption on the VPS plus encrypted backups**, field-level encryption only for the most sensitive fields (e.g. residence addresses, personal phone numbers, secrets already via `sealSecret`), MFA (already TOTP), RBAC (already), append-only audit (already), defined deletion/retention schedule.
- Adopt: **session limits** — idle timeout and absolute session lifetime shorter for admin roles; list and revoke active sessions per user (Better Auth supports session listing/revocation **[unverified for 1.7 specifics]**).
- Consider later: SSO (not needed for a small PA team), print watermarking with user name + timestamp on PDF/print views of itineraries (deterrent only), MDM/remote wipe for staff phones (organisational, outside the app).
- Data residency: hosting on an Indian VPS keeps primary data in India; note that Telegram, Web Push services (Google FCM / Apple / Mozilla) and the AI provider are outside India.

### Gaps
- Could not reach Ontic's "Security Details" page (encryption algorithms, SSO, MFA, pen testing, session controls).
- Did not reach security pages of EA/scheduling tools or Indian government CRM vendors; no data on watermarking/print-control claims from comparable vendors.

## 3. Messaging channels: Telegram, Web Push, WhatsApp

### Takeaway
Telegram bot chats are Telegram "cloud chats": encrypted client–server and stored on Telegram servers, not end-to-end encrypted; Telegram can technically access them, and anyone holding the bot token controls the bot. Notifications should therefore carry minimal content ("New pickup assigned — open app") and never exact locations/times/addresses. WhatsApp Business API is also a third-party channel with per-message cost in India (about ₹0.115 + GST per utility message after 1 Oct 2026, per secondary reports).

### Cited Findings
- Telegram FAQ: Cloud Chats "use client-server/server-client encryption and are stored encrypted in the Telegram Cloud"; "All messages in secret chats use end-to-end encryption"; decryption keys "are split into parts and are never kept in the same place as the data they protect" — [Telegram FAQ](https://telegram.org/faq) (fetched 10 Dec 2026)
- Telegram E2EE FAQ: Cloud Chats are accessible from any device; Secret Chats are device-bound and end-to-end encrypted — [Telegram E2EE FAQ](https://tsf.telegram.org/manuals/e2ee-simple)
- Telegram Bots page: bots run on their owner's server, "Telegram's intermediary server handles all encryption and communication with the Telegram API"; "Everyone who has your token will have full control over your bot"; bots in groups by default "only see relevant messages" (Privacy Mode); bots cannot start conversations, a user must message them first — [Telegram Bots](https://core.telegram.org/bots) (fetched 10 Dec 2026)
- Independent analyses: Telegram is "not really an encrypted messaging app" by default; secret chats are opt-in, one-to-one only, group chats cannot be E2EE; metadata remains visible — [Matthew Green, Cryptography Engineering, Aug 2024](https://blog.cryptographyengineering.com/2024/08/25/telegram-is-not-really-an-encrypted-messaging-app/); [Kaspersky](https://www.kaspersky.com/blog/telegram-why-nobody-uses-secret-chats/46889/); [IEEE Spectrum](https://spectrum.ieee.org/telegram-security); [ESET](https://eset.com/blog/en/home-topics/privacy-and-identity-protection/telegram-privacy-explained)
- Telegram bot conversations being cloud chats (no secret-chat support for bots) is an inference from the above; no Telegram page reached states it in one sentence — see Gaps.
- WhatsApp Business Platform India rates (secondary reports): utility and authentication ₹0.115 per delivered message, marketing ₹0.8631; from 1 Oct 2026 utility templates are charged even inside an open 24-hour service window; ~₹0.136 with 18% GST — [Free Press Journal](https://www.freepressjournal.in/tech/how-much-does-india-have-to-pay-for-whatsapp-messages-from-october-1); [AiSensy, Oct 2026 update](https://m.aisensy.com/blog/whatsapp-pricing-update-october-2026/); [Meta pricing docs](https://developers.facebook.com/docs/whatsapp/pricing) (official page not read in full). Conflicting reseller figures: ₹0.145 ([AiSensy Jan 2026](https://m.aisensy.com/blog/whatsapp-per-message-pricing-update-effective-january-1-2026/)) and ₹0.15–0.25 ([DEV Community](https://dev.to/chatlivo/whatsapp-business-api-pricing-2026-india-rates-free-tier-21ed)) likely include BSP markup.
- **[unverified]** Web Push payloads are encrypted end-to-end between the app server and the browser (RFC 8291, Message Encryption for Web Push), so the push service (FCM/APNs/Mozilla) cannot read the payload, but the OS displays the text on screen/lock screen.
- **[unverified]** Android supports `VISIBILITY_PRIVATE`/`VISIBILITY_SECRET` notification visibility to hide content on a secure lock screen; iOS users can set "Show Previews: When Unlocked". The app cannot fully control lock-screen previews of Telegram/WhatsApp messages.

### Inferences
- Adopt: **content-minimal notifications on every channel**: "You have a new pickup at 14:30 — open Executive Suite" or even no time at all; never venue address, residence, route, flight/train number, or the executive's name for driver notifications. Full details only after authenticated open in the app.
- Adopt: Telegram bot only as a **doorbell** (link to the app), never as a data channel; bot token stored with `sealSecret`; webhook with secret token header; bind Telegram chat IDs to user accounts via one-time codes; disable the bot in groups.
- Adopt: Web Push preferred over Telegram for alerts (payload encrypted in transit, no third-party chat history), still with minimal text; set Android notification visibility to private in the Android app.
- WhatsApp: same confidentiality caveat (Meta processes template content; templates are pre-approved and visible to Meta); cost is small (~₹0.14/message incl. GST) but adds Meta onboarding. Not needed for basic version.

### Gaps
- No single official Telegram sentence confirming "bots cannot use secret chats" was retrieved (the FAQ bot section was in the unread part of the page).
- Meta's official India rate card was not read directly; figures are from news/reseller sources.

## 4. India legal: DPDP Act 2023, DPDP Rules 2025, CERT-In directions

### Takeaway
The DPDP Rules, 2025 were notified 13/14 Nov 2025 with phased commencement: Board provisions immediately, consent-manager provisions after 12 months, and most Data Fiduciary obligations (notice, security safeguards, breach intimation, retention) after 18 months (≈ May 2027). Separately, CERT-In's 2022 directions (6-hour incident reporting, 180-day logs in India) already apply to body corporates. Exact rule wording should be checked in the Gazette text.

### Cited Findings
- Notification date: PIB says 14 Nov 2025; other sources give Gazette dated 13 Nov 2025; Rules 1, 2 and 17–21 (Data Protection Board) took effect at once — [PIB backgrounder](https://pib.gov.in/PressReleasePage.aspx?PRID=2190655) (search snippet; page 403 to fetcher); [Mondaq](https://www.mondaq.com/india/data-protection/1708164/digital-personal-data-protection-rules-2025-notified); [India Briefing](https://www.india-briefing.com/news/dpdp-rules-2025-india-data-protection-law-compliance-40769.html/) (fetched)
- Phasing: immediate (Board); 12 months (Consent Managers); 18 months (core Data Fiduciary compliance) — [India Briefing](https://www.india-briefing.com/news/dpdp-rules-2025-india-data-protection-law-compliance-40769.html/); [Deccan Herald](https://www.deccanherald.com/india/centre-notifies-dpdp-rules-implementation-planned-in-phases-spread-over-12-18-months-3798465); [YourStory](https://yourstory.com/2025/11/digital-personal-data-protection-dpdp-rules-2025-rollout-over-18-months)
- Reasonable security safeguards listed: "Encryption, masking, obfuscation, or tokenization"; "Strict access controls"; "Continuous logging and monitoring"; "One-year log retention"; "Verified backup and continuity systems" — [India Briefing](https://www.india-briefing.com/news/dpdp-rules-2025-india-data-protection-law-compliance-40769.html/)
- Breach: affected Data Principals informed without delay; Board gets an initial intimation without delay, then a detailed report within 72 hours (or longer if permitted), covering nature, extent, timing, location, likely impact — [India Briefing](https://www.india-briefing.com/news/dpdp-rules-2025-india-data-protection-law-compliance-40769.html/); [EY](https://www.ey.com/en_in/insights/cybersecurity/transforming-data-privacy-digital-personal-data-protection-rules-2025); [Legal500](https://www.legal500.com/intelligence/india/privacy/a-closer-look-at-the-dpdp-rules-2025)
- Notices must be clear and plain-language, explaining what data is collected and why — [India Briefing](https://www.india-briefing.com/news/dpdp-rules-2025-india-data-protection-law-compliance-40769.html/)
- Penalties up to INR 250 crore (₹2.5 bn) per breach (for failing reasonable security safeguards) — [India Briefing](https://www.india-briefing.com/news/dpdp-rules-2025-india-data-protection-law-compliance-40769.html/)
- Appeals against Board decisions go to TDSAT — [search summary of multiple sources incl. Bar & Bench](https://www.barandbench.com/view-point/meity-notifies-final-digital-personal-data-protection-rules-2025)
- CERT-In Directions of 28 Apr 2022 (s.70B(6) IT Act), in force 27 Jun 2022: report listed incidents (Annexure I) to CERT-In within 6 hours of noticing; keep logs of all ICT systems for a rolling 180 days within India; apply to service providers, intermediaries, data centres, body corporates and government organisations — [Linklaters](https://www.linklaters.com/en/insights/blogs/digilinks/2022/may/india-new-and-onerous-cyber-security-framework-and-breach-reporting-obligations); [Internet Society brief (PDF)](https://www.internetsociety.org/wp-content/uploads/2022/06/IIB-India-CERT-In-Directions-2022.pdf); [Khaitan & Co (PDF)](https://khaitanco.com/sites/default/files/2022-04/Ergo_30042022.pdf); [Nishith Desai on CERT-In FAQs](https://nishithdesai.com/research-and-articles/hotline/technology-law-analysis/cert-in-releases-faqs-explaining-the-direction-on-cybersecurity-6139)
- **[unverified]** DPDP Act 2023 s.7 lists "certain legitimate uses" including processing for employment purposes (s.7(i)), which may cover some staff data without consent; location tracking beyond what employment strictly requires would still be safer on explicit consent with a withdrawal option. Source to check: [DPDP Act 2023, MeitY](https://www.meity.gov.in/data-protection-framework).
- **[unverified]** DPDP Rules Third Schedule: for certain large classes (e-commerce, gaming, social media) erasure after 3 years of inactivity with 48-hour prior notice; the 48-hour notice and one-year minimum log retention are reported by India Briefing above, but the class thresholds should be checked in the Gazette.

### Inferences
- Treat Executive Suite's deployer (the executive's office/company) as **Data Fiduciary** and the developer/host as **Data Processor**; a written processing agreement is advisable.
- Adopt now even before the May-2027-ish deadline: privacy notice screen for staff/drivers; **explicit opt-in consent for live location**, revocable in-app, with location shared only during an active trip window; record consent in audit log.
- Adopt: **retention schedule** — keep audit/access logs ≥ 1 year (DPDP) and ≥ 180 days in India (CERT-In); delete raw live-location points after a short period (e.g. days), keep only trip summaries.
- Adopt: **incident runbook** with two clocks: CERT-In 6 hours (if the deploying entity is a body corporate) and DPDP Board initial intimation "without delay" + 72-hour detailed report; contact list and template prepared in advance.
- Staff photos are personal data (biometric-adjacent); collect only with notice, use for identification within the app only, allow deletion on exit.

### Gaps
- Official Gazette text of the DPDP Rules 2025 was not read directly (PDF not extractable; PIB blocked). Exact rule numbers, the precise 18-month commencement date, and Third Schedule thresholds are unconfirmed.
- Whether CERT-In directions were amended after 2022 was not checked.
- Whether a political office / MLA office counts as a "body corporate" or "government organisation" for CERT-In purposes is a legal question not answered here.

## 5. Image upload security (staff photos)

### Takeaway
OWASP's File Upload Cheat Sheet requires an extension allowlist, not trusting Content-Type, signature checks only as one layer, application-generated filenames, size limits, storage outside the webroot, re-encoding images with metadata removed, and authorized-only upload/access.

### Cited Findings
- "List allowed extensions. Only allow safe and critical extensions for business functionality" — [OWASP File Upload Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) (fetched 10 Dec 2026)
- "Validate the file type, don't trust the Content-Type header as it can be spoofed"; file-signature validation "should not be used on its own" — same source
- "Change the filename to something generated by the application"; set filename length/character limits — same source
- "Set a file size limit" — same source
- "Store the files on a different server. If that's not possible, store them outside of the webroot" — same source
- Images: "decode and re-encode to an allowed image format, explicitly removing unnecessary metadata"; "Rewriting does not guarantee that all malicious content is removed" — same source
- "Only allow authorized users to upload files"; verify the user may access/modify the files — same source
- **[unverified]** OWASP ASVS 5.0 (released May 2025) has a File Handling chapter with equivalent requirements — [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/)

### Inferences
- Adopt: accept only JPEG/PNG/WebP up to e.g. 5 MB and a max pixel count (decompression-bomb guard); sniff magic bytes; **re-encode server-side** (e.g. with `sharp`) to WebP/JPEG at a fixed max size, which strips EXIF including GPS; store under a random UUID outside `public/`, ideally in DB or a private directory; serve via an authorized Route Handler that calls `authorize()` + visibility checks, with `Content-Type` fixed, `X-Content-Type-Options: nosniff`, `Content-Disposition: inline`, `Cache-Control: private, no-store` (or short private max-age).
- Audit photo upload/replace/delete.

### Gaps
- ASVS 5.0 chapter text was not fetched this session.

## 6. Offline access security on phones

### Takeaway
No primary source was retrieved in this session; recommendations below are design inferences and must be treated as unverified.

### Cited Findings
- No sources retrieved for offline cache encryption guidance (see Gaps).
- **[unverified]** Browser storage (IndexedDB, Cache API) is not encrypted by the web app itself; protection depends on device encryption and screen lock. Android Keystore / iOS Keychain can hold keys for a native app's encrypted local database.

### Inferences
- Adopt for basic version: **no offline copy of future movements in the browser** (PWA cache only static assets); if offline is needed later, cache only today's items for the logged-in user, in a redacted form, with a hard expiry (e.g. end of day) and wipe on logout/role change.
- Android app (future): store cache encrypted with a key in Android Keystore, require device screen lock, wipe on sign-out or server-side session revocation; set `FLAG_SECURE` on itinerary screens to block screenshots/recents thumbnails (deterrent only).

### Gaps
- No OWASP MASVS / NCSC device guidance was fetched; OWASP MASVS (MASVS-STORAGE) is the obvious source to verify: https://mas.owasp.org/MASVS/ **[unverified this session]**.

## 7. AI assistant safeguards for schedule data

### Takeaway
OWASP's LLM Top 10 ranks prompt injection #1 and excessive agency high (rising to #3 in the 2026 list per CSA); mitigations are least-privilege tools, keeping state-changing capability and credentials in application code, separating untrusted content (emails, PDFs) from instructions, and logging/monitoring. Anthropic does not train on commercial API data without permission; default commercial retention is reported as 30 days, ZDR is by approval only.

### Cited Findings
- OWASP LLM Top 10 2026 revision: prompt injection stays #1; excessive agency rose from #6 to #3 — [Cloud Security Alliance](https://cloudsecurityalliance.org/articles/the-owasp-top-10-for-llm-applications-2026-what-changed-and-why-it-matters); [Check Point](https://blog.checkpoint.com/ai-security/reading-the-signals-in-the-owasp-llm-top-10-2026/)
- Indirect prompt injection: attacker plants instructions in content the model later processes (e.g. a webpage it summarises); mitigation includes segregating external content from user prompts — [HackerOne on OWASP LLM 2025](https://www.hackerone.com/blog/owasp-top-10-llms-2025-how-genai-risks-are-evolving); [CSO Online](https://www.csoonline.com/article/3698533/owasp-lists-10-most-critical-large-language-model-vulnerabilities.html)
- Excessive agency is caused by excessive functionality, permissions and/or autonomy; mitigate by limiting tools/permissions to the minimum, logging and monitoring LLM actions, fail-safes for unauthorized actions; keep credentials and state-change capability in application code with least privilege per operation — [Barracuda](https://blog.barracuda.com/2024/11/20/owasp-top-10-risks-large-language-models-2025-updates); [Trend Micro](https://trendmicro.com/en_us/what-is/ai/owasp-top-10.html)
- Anthropic: commercial/API data not used for training without express permission; ZDR is approved per organisation on request; default commercial retention reported as 30 days; some models (Mythos-class, Fable) require 30-day retention and are not ZDR-eligible unless authorised (policy effective 9 Jun 2026) — [Anthropic API and data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention); [Claude privacy: business customer training](https://privacy.claude.com/en/articles/8956058-i-m-a-business-customer-do-you-train-on-my-data); [Claude support, Mythos-class retention](https://support.claude.com/articles/15425996-data-retention-practices-for-mythos-class-models) (search summaries; pages partly inconsistent — verify against current contract)

### Inferences
- Adopt: AI assistant gets **read-only tools** scoped by the same `visibleExecutiveIds`; any write (create/move programme item) is returned as a **draft suggestion that a human confirms** in the normal UI/Server Action (also consistent with the rule "never change official times automatically").
- Adopt: treat invitation emails, PDFs and documents as **untrusted data**: pass them in clearly delimited data blocks, never give the model tools to send messages/emails or fetch URLs in the same turn; extract to structured fields and show the PA a diff before saving.
- Adopt: **data minimisation to the provider**: send only fields needed (redact residence addresses, phone numbers, staff photos); per-deployment switch to disable AI; record in audit log which user invoked AI, which tool calls ran, but do not log full prompts containing sensitive schedule content beyond a short retention.
- Disclose in the privacy notice that AI processing happens outside India (cross-border transfer under DPDP s.16 is permitted except to notified restricted countries **[unverified]**).

### Gaps
- OWASP GenAI project primary pages (genai.owasp.org) were not fetched; rankings come from secondary articles.
- Anthropic data-residency/regional processing options for India were not researched.
