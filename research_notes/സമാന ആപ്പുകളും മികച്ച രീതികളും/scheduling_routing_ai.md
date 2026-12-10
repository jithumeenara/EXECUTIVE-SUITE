# Scheduling, travel-time and routing products: methods worth adopting for Executive Suite

Research date: 10 Dec 2026. Sources were read on that date. Most vendor pages carry no "last updated" date; where a date was visible it is given. Prices are quoted only when a primary source showed them. Several products in the brief (Superhuman Calendar, Kono, x.ai, Clara, Blockit, Skej, Amie/Notion Calendar, Calendly travel time, VROOM, OR-Tools, Valhalla) were not covered in this session's budget of about 25 tool calls. They are listed under Gaps and not described from memory.

## 1. How calendar apps compute travel time and buffers, warn about conflicts and show "leave by" alerts

### Takeaway
Consumer calendars treat travel time as a block attached to the event: a visible "travel" span before the start, which can be entered by hand or estimated from maps. The departure alert is computed from that block. None of the sources describes an app that rewrites the official event time. Reclaim deliberately does not look the address up in a maps database; it uses a fixed default duration. That is close to Executive Suite's current manual entry and supports keeping it as a valid first step.

### Cited Findings
**Apple Calendar (macOS 26 / iOS docs, current)**
- Travel Time is a per-event pop-up or toggle. On iPhone/iPad you choose a Starting Location (by default your current location) or pick one of the suggested time increments. — [Apple Support: Add locations and travel info (Mac, Calendar 16)](https://support.apple.com/en-gu/guide/calendar/icl43600/16.0/mac/26)
- Route estimates use the Maps app's Route Planner settings. Time-to-leave alerts need Location Services. Travel time "doesn't update automatically when you change locations" (it is not live). — [Apple Support](https://support.apple.com/guide/calendar/icl43600/mac)
- Users report that time-to-leave alerts were sometimes calculated for walking rather than driving. The fix offered in a community answer is to re-select the starting location and the transport mode. — [Apple Community thread](https://discussions.apple.com/thread/252178570) (user reports, not official)

**Fantastical (Flexibits help, current)**
- Automatic "time to leave" notifications fire only if the next event is less than 3 hours from your current location, and only when the event location was chosen from the suggestions (a structured place, not free text). — [Flexibits: Travel time (iOS)](https://flexibits.com/fantastical-ios/help/travel-time)
- The origin comes from the home address, the work address or the previous event's location. If another event falls within 3 hours, its location becomes the starting point. This is a chaining method: the previous venue is the origin. — [Flexibits: Travel time (Mac)](https://flexibits.com/fantastical/help/travel-time)
- Travel time can be set by hand to override the estimate. It blocks time in the Day and Week views. Alerts can be relative to the start of travel ("at start of travel time", "5 minutes before travel time"). Time-to-leave can be switched off globally or per event. — [Flexibits help](https://flexibits.com/fantastical/help/travel-time); [MacRumors forum](https://forums.macrumors.com/threads/fantastical-2-for-mac-gains-attachment-support-travel-time-and-more.2056224/page-2)

**Reclaim.ai (help centre, current)**
- Reclaim adds travel time before or after events that have a location on the primary calendar, using a default duration the user sets. It only adds the block when there is free time; a busy event in that slot means no travel block is added. It applies only to events marked busy. — [Reclaim help: buffers](https://help.reclaim.ai/en/articles/4281992); [Reclaim help: auto-schedule breaks and travel time](https://help.reclaim.ai/en/articles/12304529-auto-schedule-breaks-travel-time-with-buffers)
- Reclaim states that Travel Time "does not check the location in a maps database (for privacy reasons)". It is "rough time blocking to prevent double booking", not a commute estimate. — [Reclaim help](https://help.reclaim.ai/en/articles/4281992) (as quoted in search results)
- A third-party review says flights get a 2-hour buffer before and a 1-hour buffer after, and that the hashtags #needs_travel and #flight force a travel block. — [ZoomInfo Pipeline: Reclaim features 2026](https://pipeline.zoominfo.com/sales/reclaim-ai-features) (secondary)

**Morgen (guide dated 24 Feb 2026)**
- The "Automated Travel Time" workflow (Morgen Assist) needs a target calendar and a departure location. Time is based on the preferred travel mode and can be padded with extra buffer. Travel blocks move when the event moves and are deleted with it, "usually [with] a slight lag". Works with Google, Outlook, iCloud and Fastmail. — [Morgen guide: auto-schedule travel time](https://www.morgen.so/guides/auto-schedule-travel-time)
- Morgen's marketing says the times come from Google Maps data. — [Morgen: auto-schedule buffer & travel](https://morgen.so/auto-schedule-buffer-travel)
- A user feature request asks for a minimum travel time and rounding, and reports a bug where travel time was not re-applied to existing appointments. — [Morgen Canny](https://morgen.canny.io/feature-requests/p/much-better-travel-time)

**Motion (help centre)**
- Travel time is set per event: tick Travel time, choose a duration, then Before, After or both. The event can be Busy (blocks the time) or Free. I found no source saying Motion calculates durations from addresses. — [Motion help: meeting events](https://www.usemotion.com/help/project-management/meeting-events/meeting-events-how-to-guide)

**Microsoft Outlook (Microsoft posts, 2026)**
- Copilot conflict rescheduling (post of 27 Feb 2026, updated 5 Mar 2026) is off by default. The user turns it on per event with "If conflicts arise, let Copilot reschedule this event". It covers personal appointments and 1:1 meetings only. Only Busy or Out-of-office conflicts count; Tentative conflicts do not. The user can set acceptable days and times. Changes are reported afterwards in the notifications pane, with thumbs-up/down feedback. Delegates on shared calendars are **not supported**. It needs a Microsoft 365 Copilot Enterprise licence. — [Microsoft 365 Insider blog](https://techcommunity.microsoft.com/blog/microsoft365insiderblog/copilot-can-reschedule-conflicting-events-in-outlook/4471514)
- Comments on the same post disagree: one (March 2026) says a meeting did not move after an Out-of-office conflict; another (June 2026) says it worked. — [same post](https://techcommunity.microsoft.com/blog/microsoft365insiderblog/copilot-can-reschedule-conflicting-events-in-outlook/4471514)
- The Scheduling Assistant shows each attendee's free/busy time, and AutoPick suggests open times. — [Microsoft Q&A (2026)](https://learn.microsoft.com/en-us/answers/questions/5941753/see-meeting-conflicts-from-outlook)

**Clockwise**
- Clockwise shut down on 27 March 2026 after Salesforce acquired it. Sources disagree on the notice period (one week vs two weeks). Reclaim says Clockwise's founder recommended Reclaim as the replacement. — [Reclaim blog](https://reclaim.ai/blog/clockwise-shutdown-news); [Cal.com blog](https://cal.com/blog/clockwise-alternative)

**Add-ons and automations**
- DOFOTT, a Google Workspace add-on, adds travel blocks before and after Google Calendar events with a location, using Google Maps durations. Zapier, Relay and n8n templates do the same around bookings. This suggests Google Calendar itself has no native travel-time field, but I did not confirm that from Google's own documentation. — [Google Workspace Marketplace: DOFOTT](https://workspace.google.com/marketplace/app/dofott/843015123693); [Relay template](https://www.relay.app/templates/in-person-event-travel-time-buffer)

### Inferences
- Common model: **event** (official start/end, never changed) plus a separate **travel block** (origin = previous venue, duration, buffer), plus an **alert relative to the start of travel**. This matches Executive Suite's design: the "leave by" time = next start − travel − buffer, and the programme time is never moved.
- Fantastical's rules are worth copying: use the previous programme's venue as the origin when it is within N hours, otherwise use a base or home location; only compute when the venue is a structured place (this matches the "missing venue" warning).
- Allow a manual override that always beats the estimate (Fantastical, Motion). Show where the number came from (manual / estimate / API).
- Apple and Morgen show that cached travel times go stale when the venue or time changes. Recompute travel whenever either neighbouring programme changes, and mark old values as stale.
- Reclaim and Outlook only count conflicts against **busy** events, not tentative ones. Executive Suite should decide explicitly how tentative or hold programmes enter the conflict engine (for example a warning instead of an error).
- Outlook's Copilot reschedule moves events without asking first and does not support delegates. That is the opposite of Executive Suite's "never change official times" rule, and a useful example to point to.

### Gaps
- Google Calendar native travel time, Outlook's travel-time field and the exact wording of the pre-save conflict warning were not confirmed from primary docs.
- Amie/Notion Calendar travel behaviour and Calendly buffers (a Calendly community thread on travel time exists but was not read: [Calendly community](https://community.calendly.com/how-do-i-40/adding-travel-time-into-calendly-2102)) are unverified.
- Time-zone handling details for these apps were not researched, apart from Vimcal (section 2).

## 2. Executive-assistant calendar tools: delegation, holds, multiple calendars and approval

### Takeaway
Vimcal EA is the clearest EA-specific product. Its differentiators are automatic holds that delete themselves, a profile per executive (time zone and preferences), one view across several executives, and notifications sent to the EA instead of the executive. The pattern to adopt is **hold → confirm → auto-release**, with the PA as the operator.

### Cited Findings
- Vimcal EA advertises a "Built for multi-exec calendars" view, time zones and preferences per executive ("No exec opt-in needed"), time-zone maths handled for you, group polls, one-click Zoom, notifications received on the executive's behalf so the executive "isn't unnecessarily bothered", and a mobile app. It sits as a layer over Google Calendar or Outlook. — [Vimcal EA page](https://vimcal.com/ea)
- Holds: proposing times "used to take 77 clicks, now takes 8". Holds are created automatically when an EA sends availability ("Slots"), and the unused ones are deleted when a slot is booked or declined ("self-destructing holds"). — [Vimcal EA](https://vimcal.com/ea); [The Assist](https://www.vimcal.com/the-assist)
- Vimcal says AI tools are "built to support Executive Assistants, not replace them". — [Vimcal EA](https://vimcal.com/ea)
- The EA plan price differs between Vimcal pages ($75/month and $85/month were both seen in search snippets). — [Vimcal EA pricing](https://www.vimcal.com/ea/pricing) (confirm on the page before quoting)
- An independent review exists from an EA-training organisation. — [EA Campus review of Vimcal EA](https://theeacampus.com/blog/review-of-vimcal-ea/) (not read in full)
- Howie is an email-first assistant. You CC it; it reads the thread, checks Google Calendar, offers times and sends the invite. Uncertain cases go to human reviewers (former EAs) behind the scenes. It is Google-only (no Outlook/M365, according to a review). I found no source describing an approval step for the user before it sends. — [GeekWire 2025](https://www.geekwire.com/2025/ai-scheduling-assistant-howie-raises-6m-launches-publicly-with-1000-paying-customers/); [Carly review 2026](https://www.usecarly.com/blog/howie-ai-review/) (competitor-written)
- The same review says Lindy drafts a reply and waits for approval instead of finishing on its own. — [Carly review](https://www.usecarly.com/blog/howie-ai-review/) (secondary)

### Inferences
- Model **holds** as a programme status (`tentative/hold`) with an expiry, and release holds automatically when a sibling option is confirmed. Holds should appear in conflict checks with a different severity.
- Executive Suite already has a profile per executive and `visibleExecutiveIds` scoping; Vimcal suggests that the PA's day view across several executives is the main working screen.
- "Notify the PA, not the executive" matches Executive Suite's role model. Executive-facing alerts should be limited to final, confirmed changes.

### Gaps
- Superhuman Calendar, Kono, Clara, x.ai (history), Blockit, Skej and Cal.com delegation/approval features were not researched in this session.
- I found no primary source for a "send only after executive approves" feature in any EA tool.

## 3. AI scheduling assistants (2025–2026): automation, human-in-the-loop, failure modes

### Takeaway
Current products range from fully autonomous (Howie sends invites; Outlook Copilot moves opted-in events and tells you afterwards) to draft-then-approve (Lindy, per a secondary source). Documented failures are double bookings caused by incomplete checks, time-zone and day errors, and "confirmed but never saved". The recommended safeguard is hard validation in code before any write, plus an explicit read-back and human approval. The LLM's judgement is not the safeguard.

### Cited Findings
- Outlook Copilot moves events automatically, without asking, but only for events where the user opted in and only within acceptable days and times the user set. Changes are logged in notifications afterwards. — [Microsoft 365 Insider blog, Feb/Mar 2026](https://techcommunity.microsoft.com/blog/microsoft365insiderblog/copilot-can-reschedule-conflicting-events-in-outlook/4471514)
- Howie routes low-confidence tasks to human reviewers; it automates scheduling only. — [GeekWire 2025](https://www.geekwire.com/2025/ai-scheduling-assistant-howie-raises-6m-launches-publicly-with-1000-paying-customers/); [Carly review](https://www.usecarly.com/blog/howie-ai-review/)
- Failure modes listed in an agent-testing guide: wrong day, right time in the wrong time zone, and confirming a booking that never saved. Google Calendar's freeBusy query returns UTC unless a time zone is given, so an agent can read out slots at the wrong local time. The guide recommends reading back weekday, date, time and time zone, and getting explicit confirmation before any write. — [TestMu AI: testing appointment scheduling agents](https://www.testmuai.com/use-cases/test-appointment-scheduling-agent/) (vendor)
- Case study: an LLM agent checked only start and end times, not the event type, and booked a room that was under maintenance. The execution layer did not verify room status. The fix was a stricter tool schema and server-side validation. — [Towards AI](https://pub.towardsai.net/how-an-llm-scheduling-agent-ignored-metadata-and-ruined-executive-reviews-19eb62048781) (practitioner blog)
- Approval-flow pattern: pause the agent at a fixed checkpoint until a human approves or declines. Confidence thresholds can defer to a human. — [Zapier: human in the loop](https://zapier.com/blog/human-in-the-loop/)
- A clinical scheduling-agent paper reports a 0.49% hallucination rate (for hallucinated appointments, not double bookings). — [arXiv 2603.29893](https://arxiv.org/pdf/2603.29893)

### Inferences (for Executive Suite's later Claude phase)
- Give the AI **read tools plus "propose change" tools only**. The proposal is stored as a pending suggestion: a diff of old vs new, the reason, and the conflict-engine result. A PA applies it through the normal Server Action, which runs `authorize`, Zod validation and the conflict engine, and writes an `audit` entry that records "suggested by AI, approved by <user>".
- Run the deterministic conflict engine on every AI proposal before showing it. Never trust the model's own claim that there is no conflict.
- Always pass explicit Asia/Kolkata context and render proposals through `src/lib/time.ts`. Read back the day, date and IST time in the approval card.
- After applying, re-read the record from the database to confirm the save. This guards against "confirmed but not saved".
- Do not copy the Outlook Copilot or Howie autonomy; both act before a human sees the change.

### Gaps
- No independent benchmark of AI-scheduler error rates was found. The performance claims seen were vendor self-reports.
- Reclaim/Motion AI "agent" pages marked "Coming Soon" were not treated as evidence.

## 4. Field-service and route planning: time windows, service durations, re-planning and ETAs

### Takeaway
Route optimisers model each stop as a location with a **service duration** and **hard or soft time windows**. When something runs late, they **recalculate downstream ETAs automatically** from live events (stop started/finished, GPS) and alert the dispatcher, and sometimes the customer, before a window is missed. For one executive's day with fixed official times, the useful lessons are ETA propagation and delay alerts. Re-ordering stops does not apply.

### Cited Findings
- Google Route Optimization API: time windows can be **hard** (must be met; a shipment that cannot meet one is skipped) or **soft** (allowed outside the window for a penalty cost). They can be combined, and a visit can have several windows. — [Google: time windows](https://developers.google.com/maps/documentation/route-optimization/time-windows)
- Billing is per shipment × unit price, under two SKUs: Single Vehicle Routing (Pro, one vehicle) and Fleet Routing (Enterprise, two or more vehicles). A separate **India pricing list** exists, but prices are not shown on the page. No free cap is mentioned. Rate limit: 60 QPM for OptimizeTours and BatchOptimizeTours. — [Google: Route Optimization usage and billing](https://developers.google.com/maps/documentation/route-optimization/usage-and-billing) (no date on page)
- OptimoRoute uses driver-app events to update the ETA of each order on an active route. If an order starts or ends earlier or later than planned, the ETAs of later orders are recalculated automatically; GPS position and driving speed can also be used. — [OptimoRoute help: Track live routes and view driver ETAs](https://help.optimoroute.com/hc/en-us/articles/27488671682580-Track-live-routes-and-view-driver-ETAs) (page returned 403 to the fetcher; content from the search snippet)
- Onfleet recalculates delivery windows continuously, can send delay alerts to customers automatically, and shows delay alerts to dispatchers so they can act before a window is missed. — [Onfleet: last-mile customer experience](https://onfleet.com/last-mile-customer-experience) (marketing)
- HERE Tour Planning documents dynamic re-planning of routes. — [HERE docs: dynamic replanning](https://docs.here.com/tour-planning/docs/dynamic-replanning) (not read in full)

### Inferences
- Map the concepts: programme = stop with a **hard window** (the official start, fixed) and a **service duration** (expected end − start). Travel = the leg between venues. Pickup = a vehicle stop with a soft window.
- Adopt **ETA propagation**: when the PA marks "programme started late / ended at HH:MM", recompute each downstream "leave by" and the projected arrival. Flag the legs where projected arrival > official start (new status: "at risk"). Do not touch the official times.
- Copy the dispatcher-style delay alert: an "at risk" banner for the PA, with an optional message to the host or driver that the PA writes and sends.
- A full VRP solver (Google Route Optimization, VROOM, OR-Tools) is overkill for one executive with fixed-time programmes. It only becomes useful if Executive Suite later plans pickups across several vehicles or drivers.

### Gaps
- Routific features, Onfleet's exact re-optimisation triggers, and VROOM/OR-Tools time-window docs were not read in this session.
- The India per-shipment price for Route Optimization was not visible.

## 5. Free or open travel-time estimation for Kerala (OSRM, ORS, GraphHopper, Valhalla, heuristics)

### Takeaway
Free hosted options exist, but they have small quotas (ORS: 2,000 directions and 500 matrix requests per day; GraphHopper: 500 credits per day, hard block) or no guarantees (the OSRM demo server). OSM-based engines in India can be badly wrong because speed tags are nearly missing: on one Indian national highway ORS gave 8 h 47 m where Google gave about 14 h. Any free estimate should be shown as a **suggestion the PA confirms**, cached per venue pair, and calibrated against real trips.

### Cited Findings
- **openrouteservice** free Standard plan: Directions 2,000/day and 40/min; Matrix 500/day and 40/min; Isochrones 500/day and 20/min. — [ORS plans](https://openrouteservice.org/plans/)
- The ORS daily counter resets 24 h after your first request (a rolling window, not midnight). — [ORS FAQ](https://giscience.github.io/openrouteservice/frequently-asked-questions)
- A third-party listing and a forum post cite ">8,000 requests/day" in total. This conflicts with the per-endpoint plan figures; treat the plans page as authoritative. — [ask.openrouteservice.org: updated quotas](https://ask.openrouteservice.org/t/updated-api-quotas/500)
- **GraphHopper** Free plan: 500 credits/day, "strictly blocks" after the credits are used up. The API docs list Free (non-commercial) with 1 optimisation vehicle and 5 max routing locations. — [GraphHopper pricing](https://www.graphhopper.com/pricing/); [GraphHopper docs: plans and rate limits](https://docs.graphhopper.com/openapi/section/plans-and-rate-limits)
- **OSRM demo server**: no guarantees, access can be withdrawn without reason, heavy use is forbidden, commercial use must be public and attributed, and the policy may change. — [OSRM API Usage Policy](https://github.com/Project-OSRM/osrm-backend/wiki/API%20Usage%20Policy); [OSM community forum](https://community.openstreetmap.org/t/osrm-route-api-rate-limit/114082)
- OSRM has no real-time traffic in its routing (as stated in search-result commentary; not verified on an OSRM primary page). A self-hosted OSRM or GraphHopper on a Geofabrik India/Kerala extract is the usual way around quotas. — [Geofabrik: routing with OSRM and GraphHopper](https://geofabrik.de/data/routing.html)
- **Accuracy in India** (HeiGIT, 9 Apr 2026): on Hyderabad→Mumbai (711 km, a paved two-lane national highway), ORS gave about 8 h 47 m, Google about 14 h, Apple and Bing 11–12 h, and GraphHopper over 14 h. The cause is maxspeed tag completeness of about 1.9% on that corridor (vs about 43% for Germany), so engines fall back to default speeds (GraphHopper about 65 km/h). — [HeiGIT blog](https://heigit.org/openstreetmap-data-as-a-basis-for-routing-how-well-does-it-really-work/)
- A US benchmark by a vendor puts OSRM at 1,452 s RMSE (+192%) against Google's predicted times, worse than Valhalla. — [TravelTime accuracy benchmarks](https://traveltime.com/accuracy/benchmarks) (vendor-published, US routes)
- An OSM forum thread reports Valhalla consistently slower than Google on a UK route. Default speed assumptions are blamed. — [OSM community](https://community.openstreetmap.org/t/estimated-time-significantly-different-in-valhalla-and-google-maps/143459)
- **Google Routes API** (paid; for the later phase): Essentials, Pro and Enterprise SKUs. Traffic-aware routing (`TRAFFIC_AWARE`, `TRAFFIC_AWARE_OPTIMAL`) bills as **Pro**; two-wheeler routing bills as Enterprise. Free monthly caps (global pay-as-you-go): Essentials 10,000, Pro 5,000, Enterprise 1,000 events. Accounts eligible for India pricing get **higher** caps (figures not shown). Matrix limits: 625 elements per request (100 with TRAFFIC_AWARE_OPTIMAL); 3,000 QPM / EPM. — [Google: Routes API usage and billing](https://developers.google.com/maps/documentation/routes/usage-and-billing)

### Inferences
- Kerala roads (narrow state highways, town congestion, ghat sections) are likely to be **underestimated** by OSM engines that use default speeds, the same way as the HeiGIT Indian corridor. Any OSM figure needs a correction factor and should be labelled "estimate".
- A practical free method with no API: travel minutes = haversine km × road factor ÷ assumed average speed, with a minimum, rounded up to 5 minutes. The road factor and speeds below are my assumptions, not sourced; calibrate them on about 20 real PA-recorded trips:
  - assumed road factor about 1.3–1.5;
  - assumed average speed: urban about 20–25 km/h, highway about 40 km/h.
- Cache rule: key the cache on (origin venue id, destination venue id, time-of-day band, mode). Prefer the PA's last confirmed actual time over any engine figure. Invalidate the entry when a venue's coordinates change. Google's terms on caching Routes results were **not checked**; verify them before caching Google output.
- Use the free engine only behind a "Suggest travel time" button, never on every keystroke, to stay within the 2,000/day ORS or 500/day GraphHopper quotas and the OSRM demo policy. Self-hosting OSRM on a Kerala extract avoids quotas but has the same speed-tag problem.
- If Google Routes API is added, traffic-aware ETAs bill as Pro (5,000 free/month globally, more for India-eligible accounts). That is probably enough for one executive's daily legs; this is not verified against actual India caps.

### Gaps
- The Valhalla hosted options and limits, the OSRM default car speeds, and Kerala-specific accuracy studies were not found. I found no Kerala benchmark.
- The exact India free caps and per-1,000 prices for the Routes API were not visible on the page read.
- Google Maps Platform caching terms (what may be stored and for how long) were not checked.

## 6. Pre-save conflict-check UX (warnings while creating an event, suggested alternative slots)

### Takeaway
The evidence found is thin. Outlook's Scheduling Assistant shows free/busy for each attendee and AutoPick suggests open slots. An older Outlook panel named the conflicting attendee and suggested alternatives. Copilot offers an opt-in "reschedule if conflicts arise" toggle on the event form. Vimcal's model of holds plus slots is the EA-oriented alternative. I found no primary documentation of an inline pre-save conflict banner in Google Calendar or Apple Calendar.

### Cited Findings
- Outlook Scheduling Assistant: free/busy grid per attendee; AutoPick suggests open times (new Outlook / M365). — [Microsoft Q&A 2026](https://learn.microsoft.com/en-us/answers/questions/5941753/see-meeting-conflicts-from-outlook)
- A 2023 user post says an earlier Outlook panel listed which attendee caused the conflict and suggested other times, and that the panel disappeared after an update. — [Microsoft Tech Community 2023](https://techcommunity.microsoft.com/t5/outlook/outlook-meeting-conflicts-box/m-p/3783338)
- The Copilot conflict toggle sits on the event-creation form, with optional acceptable days and times. — [Microsoft 365 Insider blog 2026](https://techcommunity.microsoft.com/blog/microsoft365insiderblog/copilot-can-reschedule-conflicting-events-in-outlook/4471514)
- Reclaim silently skips the travel block when the slot is busy. This is a failure-to-warn example. — [Reclaim help](https://help.reclaim.ai/en/articles/4281992)

### Inferences
- For Executive Suite: run the conflict engine on the draft (a debounced Server Action, or on submit before the transaction) and show an inline panel above the Save button that lists each issue with its severity, for example:
  - "Overlaps with X 10:00–11:00";
  - "Needs 45 min travel from Y; leave by 09:10, but Y ends 09:30".

  Allow "Save anyway" with a required reason, and audit that reason. Do not silently adjust anything.
- Offer suggestions, not actions:
  - the earliest feasible start;
  - "leave Y by HH:MM";
  - "add travel plan";
  - "set venue".
- Reclaim's silent skip shows the risk of hiding a problem: always surface why a travel block or "leave by" time could not be computed (missing venue, no travel plan).

### Gaps
- Google Calendar's and Apple Calendar's pre-save conflict UI, and Fantastical's conflict indicators, were not documented from primary sources in this session.
