# Ground transport dispatch, chauffeur apps, executive protection and travel/itinerary tools: methods for pickups, drivers, vehicles, delays and live status

Research date: 10 Dec 2026. All sources were accessed on 10 Dec 2026 unless a publication date is given. Most findings come from search-engine summaries of the pages plus one full-page fetch (Blacklane partner guide). Items marked **[unverified]** were not confirmed on a primary page.

Context: Executive Suite (PA-operated, Kerala). Leg modes are own car, arranged car, train and flight. Pickup states are Pending → Confirmed → Driver arrived → Picked up.

---

## 1. Chauffeur / limo dispatch software: driver app, trip states, master data, assignment, ETA sharing, no-show, flight-based pickup adjustment

### Takeaway
Professional chauffeur platforms all use a short, linear set of driver-pressed statuses: en route / on the way → on location / arrived → passenger on board → dropped off / done. No-show is a separate terminal state, and the operator confirms it after a fixed wait. For airport pickups the common rule is to track the flight and wait a set time (Blacklane: 60 min) after **actual** arrival. Blacklane says plainly that the booked pickup time is **not** changed automatically when the flight changes: the driver recalculates it and keeps the buffer the guest booked. This matches the Executive Suite rule of "never change official times automatically".

### Cited Findings
**Blacklane (chauffeur network; partner/driver rules)**
- Driver app statuses: "On the way" (press 60–90 minutes before pickup) → "Arrived at pickup" (press at the meet-and-greet location pin) → "Passenger on board" → "Finish ride" (press immediately after the guest leaves). — [Blacklane Partner Help: Airport pickup guide](https://partner-help.blacklane.com/en/articles/9669459-airport-pickup-guide)
- "The pickup time is not automatically updated in the app if the flight arrival time changes." Chauffeurs must recalculate it. For an early flight they "must adjust the pickup time according to how many minutes early the flight will be", and they "must always respect the requested buffer time between landing and pickup time." — [Blacklane Partner Help: Airport pickup guide](https://partner-help.blacklane.com/en/articles/9669459-airport-pickup-guide)
- Landing time means the time the aircraft arrives at the **gate**. If flight data conflicts, check FlightAware and defer to updates from the arrival airport. — [Blacklane Partner Help](https://partner-help.blacklane.com/en/articles/9669459-airport-pickup-guide)
- Airport **and train-station** pickups include 60 minutes of wait time, and an adjusted pickup time also includes 60 minutes. Waiting beyond that is reimbursed to the partner. — [Blacklane Partner Help](https://partner-help.blacklane.com/en/articles/9669459-airport-pickup-guide)
- If a flight is more than one hour early or late and the chauffeur cannot adjust, the partner may hand the booking back without penalty. — [Blacklane Partner Help](https://partner-help.blacklane.com/en/articles/9669459-airport-pickup-guide)
- No-show: "Only contact the guest once the included wait time has elapsed". If the guest cannot be reached, the chauffeur contacts Partner Care to confirm the no-show. The proof required is not stated on this page. — [Blacklane Partner Help](https://partner-help.blacklane.com/en/articles/9669459-airport-pickup-guide)
- Customer side: one hour of complimentary waiting, counted from actual (not scheduled) arrival, plus flight tracking. Customers are advised to book a buffer (e.g., a 10:00 arrival with an 11:00 pickup, so the driver waits until at least 12:00). — [Blacklane customer care FAQ part 2](https://www.blacklane.com/en/blog/news/common-customer-care-questions-part-2); [Blacklane Help: choosing airport pickup time](https://help.blacklane.com/en/articles/2689440-how-should-i-choose-the-pickup-time-at-airports); [Blacklane airport transfer page](https://blacklane.com/en/airport-transfer)

**Limo Anywhere / DriverAnywhere (US dispatch SaaS)**
- Default status workflow includes "Driver Is Waiting At Pickup" (driver on location), "Driving Passenger" (passenger picked up) and an optional "No Show". In the operator flow, No Show is grouped with Cancelled and Late Cancelled as a terminal state. — [Limo Anywhere KB: Understanding Status Mapping and Workflow (2020-05-06)](https://kb.limoanywhere.com/docs/Understanding-Status-Mapping-And-Workflow)
- DriverAnywhere in-trip sequence: On The Way/En Route → On Location/Arrived → (optional) Circling → Customer in Car → Passenger Dropped Off → Done/Close-out. — [Limo Anywhere KB (2020/2021)](https://kb.limoanywhere.com/docs/how-to-setup-driveranywhere-in-limo-anywhere/)
- Operators can rename statuses or add custom ones (e.g., "Stage @ Airport" instead of "On Location"; "Passenger On Board"). — [Limo Anywhere: Utilizing Custom Statuses](https://www.limoanywhere.com/?p=10320); [Setting up custom statuses](https://www.limoanywhere.com/?p=5318)
- Geofencing: when the driver enters a radius around the pickup, the app prompts them to set "On Location". The prompt is a suggestion the driver confirms, not an automatic change. — [Limo Anywhere: Geofencing in DriverAnywhere](https://www.limoanywhere.com/?p=12156)

**Moovs (US chauffeur SaaS)**
- Drivers accept or decline assigned trips; unanswered trips show as "Needs Action". Drivers tap "Start Trip" when leaving the garage, which notifies the passenger and dispatch, and "End Trip" afterwards. **[from search summaries of the Moovs help centre; individual article not opened]** — [Moovs help: About driver platform app](https://intercom.help/moovs-05c940f1970e/en/articles/6411777-about-driver-platform-app); [Moovs Software help collection](https://intercom.help/moovs-05c940f1970e/en/collections/3513392-moovs-software)
- A driver notification setting: "Send driver a text if flight time is updated". Shuttle manifests let the driver mark each passenger boarded / no-show / disembarked. Missing flight details must be fixed by the operator in the booking. **[search summary]** — [Moovs help centre](https://intercom.help/moovs-05c940f1970e/en/collections/3513392-moovs-software); [Moovs Driver app listing](https://apps.apple.com/us/app/moovs-driver/id1613250751)
- Moovs marketing says flight tracking means airport pickups are "never late". This is a vendor claim, not documentation. — [Capterra: Moovs](https://www.capterra.com/p/209139/moovs/)

**Uber for Business: Central (arranging rides for guests)**
- Coordinators schedule rides up to 30 days ahead. The guest gets an SMS with pickup location, driver name and vehicle details, plus a link to track the trip live in a browser (webview map). No app is needed. — [Uber Central (India page)](https://www.uber.com/in/en/business/products/central/); [Uber Central (US)](https://www.uber.com/us/en/business/central/)
- Coordinators can watch a ride's progress, message the driver and see upcoming bookings on a dashboard. — [Uber Central](https://www.uber.com/us/en/business/central/)

**Savaari (India, intercity/corporate car rental)**
- Vendor rule: vendors "MUST assign car/driver for each upcoming booking on vendor interface at least 24 hrs before the pick-up time." — [Savaari Vendor Interface Training Slides (PDF, undated)](https://vendor.savaari.com/vendor/assets/uploads/Vendor_Interface_Training_Slides.pdf)
- A Savaari reply to a customer included driver name, mobile number, car number and pickup time. That suggests the confirmation message carries these four fields, but no official policy page confirms it. — [Trustpilot: Savaari](https://uk.trustpilot.com/review/www.savaari.com)
- A user review on the app store complains that an advance booking is "not confirmed" and the customer learns of a missing driver only by calling 90 minutes before. This is one complaint, not a policy, but it shows the failure mode of an unassigned booking. — [Savaari App Store listing](https://apps.apple.com/app/id1620327175)

**Indian vehicle compliance (for driver/vehicle master data)**
- A MoRTH committee report says taxis must carry a valid permit, insurance, fitness certificate and PUC at all times, and must have GPS. — [MoRTH Committee Report (PDF, date not stated)](https://morth.gov.in/sites/default/files/circulars_document/Report_of_the_Committee_of_Ministry_of_Road_Transport.pdf)
- The usual commercial vehicle document set is RC, insurance, PUC, fitness certificate, permit and driver's licence. — [Royal Sundaram: commercial vehicle documents list](https://www.royalsundaram.in/motor-101/commercial-vehicles/commercial-vehicle-documents-list)
- Fitness certificate intervals (one source: every 2 years for new vehicles, then annually; PUC every 6 months) are **[unverified; sources conflict]**. One renewal guide suggests gathering permit, fitness and insurance expiry dates 90 days ahead. — [VahanBazaar: yellow-plate permit renewal](https://vahanbazaar.in/tips/yellow-plate-permit-renewal-india-vahanbazaar)

### Inferences
- **Map Executive Suite states onto the industry pattern:** Pending → Confirmed (driver and vehicle assigned) → *On the way* (optional, recommended) → Driver arrived → Picked up → *Dropped / Completed*, with terminal states *No-show* and *Cancelled*. Adding "On the way" and "Completed" makes the pickup state useful for the next leg's conflict check. If the basic version keeps four states, at least add No-show and Cancelled as terminal states.
- **Delay handling method to copy (Blacklane-style):** store `scheduled_arrival`, `estimated_arrival` and `actual_arrival` (gate) separately; store a `buffer_minutes` per pickup; compute a *suggested* pickup = estimated arrival + buffer. Show it to the PA as a suggestion with "Accept / Keep"; never overwrite automatically. This fits `src/lib/conflicts.ts` (report and suggest only).
- **Waiting/no-show rule:** a configurable "included wait" (e.g., 60 min for airport/train) counted from actual arrival. Mark no-show only after that, by a PA action that is audited and carries a reason.
- **Assignment deadline:** Savaari's 24-hour vendor rule suggests a "driver not assigned by T-24h / T-2h" warning in the conflict engine. This needs no external API.
- **Driver/vehicle master data:** driver (name, phone, licence no., licence expiry); vehicle (registration no., type, seats, owner/vendor, insurance expiry, permit expiry, fitness expiry, PUC expiry). Show warnings for expiry within 30/90 days and block or warn on assigning an expired vehicle. For "own car" legs only RC and insurance may be needed.
- **Guest/ETA sharing:** Uber Central's "SMS + tracking web link, no app needed" pattern fits a later phase. In the basic version, PAs can copy a pre-filled message (driver name, phone, vehicle no., pickup point and time) into WhatsApp/SMS manually, at no API cost.
- **Geofence suggestion (later Android phase):** use Limo Anywhere's pattern. A geofence prompts the driver or PA to mark "Arrived"; it never auto-sets the status.

### Gaps
- Easy Limo, Santa Barbara Limo software, Meru corporate and Ola Corporate: not researched within the tool budget.
- Moovs articles were only seen via search summaries. It is unknown whether Moovs moves the pickup time automatically when a tracked flight changes.
- Blacklane no-show evidence requirements (photo, GPS log) are in a separate article that was not fetched.
- I found no official Parivahan/VAHAN API for checking a vehicle's fitness, insurance or PUC validity that third parties may use. The Parivahan site supports manual lookup, but programmatic access terms are unverified.

---

## 2. Executive protection / travel risk: itinerary-based alerts, check-in, route reconnaissance, safe havens, emergency contacts, need-to-know sharing

### Takeaway
Travel-risk products (International SOS, Crisis24) work from an itinerary entered or forwarded by email. They push destination alerts for the travel dates and offer a one-tap "Check In" that shares a location with the security team. Executive-protection practice centres on advance work: route planning, nearby hospitals or safe havens, and a journey plan listing contacts and vehicles that the whole team can use. I found no vendor documentation for Ontic or Silvertrac.

### Cited Findings
- International SOS: travellers add trips by forwarding booking confirmations (recommended) or entering them manually in the app or MyTrips web. Alerts are sent for destinations during the entered travel dates. — [Ohio University: MyTrips (International SOS)](https://www.ohio.edu/goglobal/health-safety/mytrips); [International SOS Assistance app listing](https://apps.apple.com/us/app/id465662561)
- International SOS "Check In" can be used in an emergency or to update arrival at a new location. Checking in does **not** update the itinerary, but the security team can see the check-in location. Check-in and itinerary features need the organisation's TravelTracker subscription. Some features (location-based alerts, Auto Emergency Check-In) depend on the membership package and region. — [MIT: International SOS app user guide (2022)](https://globalsupport.mit.edu/wp-content/uploads/2022/05/Resource-International-SOS-Mobile-Assistance-App-User-Guide.pdf); [Harvard: Assistance App](https://globalsupport.harvard.edu/travel/emergency-support/assistance-app)
- Crisis24 (GardaWorld; WorldAware merged in) Worldcue Mobile requires a client licence. With a Communicator subscription it offers Safety Check-In and Survey Response (reply to an alert with status/comments via push) and a Communication History of alerts, check-ins and surveys. — [CSU Chico: Worldcue Mobile user guide](https://www.csuchico.edu/risk/_assets/documents/worldcuemobileuserguide.pdf); [Worldcue Mobile app listing](https://apps.apple.com/us/app/worldcue-mobile/id845657271)
- Crisis24 writes about "proactive journey management" for executive movements. — [Crisis24: The Imperative of Proactive Journey Management](https://crisis24.garda.com/private-strategic-group/articles/the-imperative-of-proactive-journey-management)
- In EP advance work, teams locate healthcare facilities near offices, homes and travel locations in case the client needs care. — [ASIS Security Management, "Tech Advance" (April 2023)](https://www.asisonline.org/security-management-magazine/monthly-issues/security-technology/archive/2023/april/tech-advance-how-executive-protection-leverages-technology/)
- Journey plans list contacts, vehicles and security protocols. — [Solace Global Risk](https://www.solaceglobal.com/risk)
- Advance planning must be easy to hand over, so several people can add to it and use it. — [AUS: Why advance work takes more than checklists](https://www.aus.com/why-advance-work-executive-protection-takes-more-checklists)
- ZeroFox travel-risk tooling takes an uploaded itinerary, maps the route and shows threats per stop (vendor claim). — [ZeroFox Travel Risk Management](https://www.zerofox.com/solutions/executive-protection/travel-risk-management/)
- Esri positions GIS for EP teams to plan secure routes and consolidate itineraries (vendor claim). — [Esri: Executive Protection](https://www.esri.com/en-us/industries/security-operations/strategies/executive-protection)
- ASIS (April 2025) argues for proactive executive travel security programmes. — [ASIS Security Management (April 2025)](https://www.asisonline.org/security-management-magazine/monthly-issues/security-technology/archive/2025/april/dont-wait-for-a-tragedy-to-implement-proactive-executive-travel-security/)

### Inferences
- Lightweight methods for Executive Suite's basic version, with no paid API:
  - A per-programme **"Venue notes / advance notes"** field: entry gate, parking, contact at venue, nearest hospital, alternate route.
  - **Emergency contacts** on the executive profile, visible to assigned PAs only.
  - A manual **"Arrived safely / check-in"** button for the PA or executive on each leg, written to the audit log. It mirrors ISOS Check In without any tracking.
- Need-to-know: copy the ISOS split where check-in location goes to the security team, not to everyone. Show executive movement details (pickup points, vehicle no., driver phone) only to users in `visibleExecutiveIds`. Never put them in Telegram group messages or public links. Any share link (later phase) should be expiring and per-leg.
- Risk feeds (weather, hartals/strikes, road closures) are a later phase. Commercial travel-risk feeds are subscription-only. A free option would be the PA manually flagging a "hartal/strike day" on the calendar. **[inference]**

### Gaps
- Ontic, Silvertrac and Agent Assist: no product documentation found in this pass. Their features (protective intelligence, incident reports) remain unverified.
- Everbridge travel-risk features were not researched.
- Whether ISOS/Crisis24 restrict who sees traveller location (role-based) was not documented in the sources found.

---

## 3. Corporate travel / itinerary tools: email parsing, flight alerts, delay notifications, connection risk, multi-leg modelling

### Takeaway
TripIt is the reference model. Booking emails forwarded to a fixed address become a "master itinerary" per trip. Pro adds graded flight statuses (possible delay vs delayed, possible pull-in vs pulled-in), a "connection at risk" warning with a time-to-connection summary, and risk alerts for disruption sources (weather, strikes, protests) before the airline confirms a delay. The trip is a container, and each reservation (flight, car, hotel) is a segment with its own times.

### Cited Findings
- Users forward confirmation emails to plans@tripit.com, and TripIt "will instantly create a master itinerary for each of your trips". — [TripIt blog: 20 ways TripIt can help](https://www.tripit.com/web/blog/travel-tips/travel-disruptions-TripIt-can-help)
- TripIt Pro alert glossary lists **Possible delay** (check with airline), **Delayed**, **Possible pull-in** / **Pulled-in** (earlier departure), **Connection at risk** ("may not be enough time to catch your connecting flight") and **Connection summary** (time available to make the connection). Delay alerts link to alternative flight search. — [TripIt Help: Glossary of TripIt Pro flight alerts](https://help.tripit.com/en/support/solutions/articles/103000063329-glossary-of-tripit-pro-flight-alerts); [TripIt Help: Flight alerts](https://help.tripit.com/en/support/solutions/articles/103000063296-flight-alerts)
- TripIt Pro Risk Alerts (with Riskline data) monitor incidents affecting airports and airlines on the itinerary over the flight dates, "even before they result in a flight delay or cancellation". — [TripIt Help: Risk Alerts](https://help.tripit.com/en/support/solutions/articles/103000280834-risk-alerts); [TripIt blog: Risk Alerts](https://www.tripit.com/web/blog/news-culture/tripit-pro-risk-alerts); [Riskline newsroom](https://riskline.com/newsroom-tripit-launches-riskline-alerts/)
- A TripIt page gives the Pro price as US$49/year (free for some Concur users). The page is old and the current price is **[unverified]**. — [TripIt blog: Tales from the sky](https://tripit.com/web/blog/travel-tips/tales-from-the-sky-business-travelers-on-tripit-pro)
- Flighty Pro is reviewed as a premium flight-tracking app. — [Thrifty Traveler: Flighty Pro review](https://thriftytraveler.com/reviews/flighty-pro-app)

### Inferences
- **Adopt the graded status vocabulary** for flight/train legs: Scheduled · Possible delay · Delayed (+mins) · Early · Departed · Arrived · Cancelled · Diverted. Store the source and `last_checked_at` with each value, because delay data is provisional.
- **Connection-risk rule for Executive Suite (no API needed):** for each pair of consecutive items (leg arrival → next programme start, or leg arrival → next leg departure), compute slack = next_start − (arrival + transfer/exit buffer + estimated road time). Classify it as OK, Tight (e.g., slack < 15 min) or At risk (slack < 0), configurable. When a PA enters a delay manually, re-run the check and show the knock-on effect on the day's later programmes. This is the "connection summary" concept applied to ground programmes.
- **Multi-leg model:** a Trip/Day contains ordered Legs (mode, from, to, scheduled/estimated/actual dep/arr, reference: PNR/flight no./train no./vehicle no.). A Pickup is attached to a Leg. This matches TripIt's trip → segments model.
- Email parsing (forward-to-address) is a significant build: inbound mail, parsers per airline and IRCTC. It is a candidate for a later phase. Basic version: PA enters PNR, train or flight number manually. **[inference]**

### Gaps
- Navan, TravelPerk and Google Travel feature pages were not fetched in this pass, so their alert and connection features are not cited here.
- TripIt's parsing internals and its coverage of Indian airlines or IRCTC e-ticket emails are unknown.

---

## 4. India data sources: live train status and PNR, Indian domestic flight status, free routing on OpenStreetMap for Kerala

### Takeaway
I found **no official, publicly documented API** for NTES live running status or IRCTC PNR status. Official access is through the NTES website/app and SMS/IVRS. Third-party APIs (RailRadar, indianrailapi.com, scrapers) exist, but their licensing and data rights are unverified, and PNR scraping meets CAPTCHA. For flights, freemium APIs (AviationStack, AeroDataBox) have small free quotas and possible non-commercial restrictions; Indian domestic coverage is untested. For road time, OpenRouteService has a free hosted tier (about 2,000 directions/day) and OSRM/ORS/GraphHopper can be self-hosted on OSM data, but none has live traffic, so estimates are free-flow and need a buffer factor.

### Cited Findings
**Trains**
- NTES is run by CRIS (Ministry of Railways). Official channels are the website, Android/iOS apps and SMS/IVRS (limited information). The article mentions no official API, data licensing or developer access. The claim that RailRadar uses NTES data is tagged [citation needed]. — [Wikipedia: National Train Enquiry System (citations retrieved Aug 2025)](https://en.wikipedia.org/wiki/National_Train_Enquiry_System); [NTES iOS app](https://apps.apple.com/in/app/ntes/id1033073796)
- Third-party options **[licence and terms unverified]**:
  - RailRadar publishes API docs (Train Details, Journey Overlay). — [context7 index of railradar.in docs](https://context7.com/websites/railradar_in/llms.txt?tokens=10000)
  - indianrailapi.com has a key-based live-status call taking train number + yyyymmdd date, used by an npm wrapper. — [GitHub: api-railway-api](https://github.com/rachitgupta98/api-railway-api)
  - An Apify scraper offers `live_status`, but its author states the IRCTC PNR flow needs a CAPTCHA solver and an India residential proxy, so PNR is not supported. — [Apify: Indian Railways timetable scraper](https://apify.com/jungle_synthesizer/indian-railways-timetable-scraper.md)
- Consumer apps (Where is my Train, ixigo running-status pages) show live running status publicly. Their data source is not stated in the sources found. — [Where is my Train app](https://apps.apple.com/us/app/id1316355277); [ixigo running status example](https://www.ixigo.com/trains/11451/running-status)

**Flights**
- AviationStack's official pricing page lists 100 requests on the free plan. A third-party guide says 500/month and personal, non-commercial use. **[conflict; check before use]** — [AviationStack pricing](https://aviationstack.com/pricing); [Geekflare: Best Flight Data APIs 2026](https://geekflare.com/dev/flight-data-api/)
- AeroDataBox is sold through API marketplaces with a free unit allowance (sources say 400 or 600 units/month **[conflict]**). Units are not requests: cost varies per endpoint. — [api.market AeroDataBox tutorial](https://api.market/blog/aedbx/aerodatabox/aerodatabox-flight-data-api-tutorial); [Thunderbit: best flight APIs with free tiers](https://thunderbit.com/id/blog/best-flight-api-with-free-tiers)
- FlightAware (AeroAPI) is the paid reference source; Blacklane tells partners to use FlightAware when data conflicts. — [FlightAware API](https://flightaware.com/api); [Blacklane Partner Help](https://partner-help.blacklane.com/en/articles/9669459-airport-pickup-guide)
- No source found tests Indian domestic coverage (IndiGo/Air India/Air India Express at COK/TRV/CCJ/CNN) for any of these APIs.

**Road travel time (OSM-based)**
- OpenRouteService says it "is free and will stay free". The Standard plan lists Directions 2,000/day (40/min), Matrix 500/day (40/min) and Isochrones 500/day (20/min). Over the daily quota it returns 403. A collaborative plan (10,000 directions/day) exists for humanitarian, academic, government or non-profit users. Self-hosted instances have no such limits. Older figures (">8,000 requests/day") conflict. — [openrouteservice plans](https://openrouteservice.org/plans/); [ORS API restrictions](https://openrouteservice.org/restrictions/); [ORS forum: updated quotas](https://ask.openrouteservice.org/t/updated-api-quotas/500)
- OSRM has only experimental traffic integration. ORS research integrated *modelled* (not live) traffic speeds, one value per OSM road segment, and used Google's routing API as the accuracy reference. Comprehensive global traffic speeds are available only from commercial providers such as Google and HERE. — [ISPRS Archives XLVIII-4-W7-2023 (2023)](https://isprs-archives.copernicus.org/articles/XLVIII-4-W7-2023/109/2023/)
- A US benchmark by a commercial vendor scores OSRM as much less accurate than Google on 100,000+ routes. This is a vendor benchmark, and it covers the US, not India. — [TravelTime accuracy benchmarks](https://traveltime.com/accuracy/benchmarks)
- An eco-routing study on five Indian cities used 3 AM as the zero-traffic baseline and compared against Google Maps. Kerala-specific accuracy studies were not found. — [arXiv 2011.13556](https://arxiv.org/pdf/2011.13556)

### Inferences
- **Basic version:** PAs enter train/flight delays manually (from NTES, the airline app or SMS). Store a `status_source` ("Manual – PA, from NTES") and timestamp. This is legal, free and fits "no train/flight API in basic".
- **Later phase, trains:** do not depend on scraping NTES/IRCTC. Use a third-party provider only after reading its terms. Design a `TrainStatusProvider` interface so the source can be swapped and "manual" stays the fallback. Treat PNR status as manual-entry only.
- **Later phase, flights:** prototype with AeroDataBox or AviationStack free tiers, but check commercial-use terms first. Poll only for legs that are today and within ±6 h of departure to stay within tiny quotas. **[inference]**
- **Road time:** use ORS hosted free tier (or self-hosted OSRM/GraphHopper with a Kerala/India OSM extract) for a *baseline* time, then apply a configurable multiplier or time-of-day buffer (e.g., ×1.3–1.5 in city peak hours; values to be calibrated by PAs). Label results as "estimate, no live traffic". The PA's manual override always wins. **[the multiplier values are an assumption, not sourced]**

### Gaps
- No official CRIS/IRCTC statement on third-party reuse of NTES data, or on any licensed data-sharing programme, was found. Licensing status is **unverified**.
- RTIS (ISRO-satellite-based locomotive tracking) as an NTES data source was not confirmed in the sources fetched.
- I found no free or official flight-status feed from AAI or the Indian airport operators (CIAL/Kochi, TRV, CCJ, Kannur). Their public arrival/departure web pages exist, but API availability is unverified.
- Accuracy of OSM routing in Kerala (narrow roads, ghat sections, ferry crossings, OSM completeness) was not measured.

---

## 5. Live location sharing: opt-in, only during a trip, auto-stop, retention, Android foreground-service rules

### Takeaway
Consumer norms are explicit, time-boxed sharing: WhatsApp offers 15 min, 1 h or 8 h, and Google Maps from 15 min up to a day or "until turned off", stoppable any time. Google Play requires location foreground services to start from a user action and stop as soon as that use case ends. It also requires a Play Console declaration (with a video) for the location foreground-service type and for precise location. If foreground use effectively becomes background location, the stricter background-location review applies.

### Cited Findings
- WhatsApp Live Location: share for 15 minutes, 1 hour or 8 hours, and stop early at any time. — [WhatsApp blog: Share your live location (2017)](https://blog.whatsapp.com/share-your-live-location)
- Google Maps location sharing ranges from 15 minutes to 1 day, or until manually turned off **[menu presets may have changed]**. — [nextpit: share real-time location via Google Maps](https://nextpit.com/how-to-share-your-real-time-location-via-google-maps); [Business Today (3 Jan 2024)](https://www.businesstoday.in/amp/technology/news/story/google-maps-gets-whatsapp-like-feature-to-share-live-location-on-android-and-ios-411716-2024-01-03)
- Google Play: foreground-service use must be "initiated as a continuation of an in-app, user-initiated action" and "terminated immediately after the application completes the intended use case". — [Play Console Help: Foreground service and full-screen intent requirements](https://support.google.com/googleplay/android-developer/answer/13392821)
- Apps targeting Android 14+ must declare each foreground-service type in the manifest. The location type needs `FOREGROUND_SERVICE_LOCATION`, plus a Play Console declaration describing the feature and a video demonstration. — [Play Console Help 13392821](https://support.google.com/googleplay/android-developer/answer/13392821)
- If foreground-service location access amounts to background location, the app is subject to the background-location requirements. These include a permissions declaration form, a video and a prominent in-app disclosure. — [Play Console Help: Location permissions (9799150)](https://support.google.com/googleplay/android-developer/answer/9799150?hl=en); [Android Developers: background location](https://developer.android.com/training/location/background)
- All apps requesting precise location (ACCESS_FINE_LOCATION) must complete a Play Console declaration justifying why coarse location or the location button is insufficient. Location may not be requested solely for ads or analytics, and device location data may never be sold. **[these come from a policy page on newer/upcoming requirements; effective dates were not confirmed]** — [Play Console Help 16965181](https://support.google.com/googleplay/android-developer/answer/16965181); [Play Console Help 17033915](https://support.google.com/googleplay/android-developer/answer/17033915?hl=en)
- The search summary mentioned a "Location Button" requirement for apps targeting Android 17+. **[unverified]** — [Play Console Help 16965181](https://support.google.com/googleplay/android-developer/answer/16965181)
- Chauffeur practice: Blacklane drivers press "On the way" 60–90 minutes before pickup, which naturally bounds the tracking window per ride. — [Blacklane Partner Help](https://partner-help.blacklane.com/en/articles/9669459-airport-pickup-guide)

### Inferences
- **Design for the Android phase:**
  - Location sharing starts only when the driver or executive taps "Start sharing for this leg" (user-initiated, which satisfies the FGS rule).
  - Show a persistent notification and a visible "Stop" control.
  - Auto-stop on "Picked up"/"Completed", at leg end time + grace (e.g., 30 min), or after a hard cap (e.g., 8 h, as WhatsApp does), whichever comes first.
  - Never run in the background outside a leg; this avoids the background-location review.
- **Precision:** declare fine location only if needed for "arrived at pickup" geofence prompts; otherwise coarse location may be enough for ETA. Fine location triggers its own declaration.
- **Retention:** keep only the latest point per active leg for live view. Delete the track trail after the leg ends, or within a short window (e.g., 24–72 h), and keep only audited status events ("Arrived 10:42"). No source mandated a specific retention period; this is a privacy-by-design recommendation. India's DPDP Act obligations were **not researched here**.
- **Visibility:** live points visible only to PAs assigned to that executive. Never in the audit log (store "sharing started/stopped" events only), consistent with the rule not to log sensitive data.

### Gaps
- Exact current text and effective dates of the 2025–2026 Play location policy updates (precise-location declaration, Android 17 Location Button) were not fully verified.
- Retention practices of Uber/Ola for trip location data, and any DPDP Act 2023/Rules requirements on location data retention, were not researched in this pass.
- Telegram notification practices were out of scope here.
