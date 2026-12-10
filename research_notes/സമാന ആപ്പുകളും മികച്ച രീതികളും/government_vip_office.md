# Software and practices for running the schedules and movements of politicians, ministers, officials and VIPs

Research date: 10 Dec 2026. Method: web search plus page fetches. Two Indian protocol training decks were downloaded as PDFs and read with pdftotext. "Snippet only" means the claim comes from a search-result summary; the page itself was not fetched or read. Treat those claims as lower confidence. No product price below was confirmed unless one is stated.

## Q1. Which products exist for politician / MP / MLA office management and for intake and approval of scheduling requests (invitations)?

### Takeaway
Western legislative office software (IQ, Fireside, Indigov, Leadership Connect) is built for constituent CRM, casework and correspondence. I found no public documentation of an invitation accept/decline workflow in any of them. In practice, invitation intake runs through public web forms on each office's website, with published lead times and "not guaranteed" wording, while the office decides behind the scenes. Indian MLA apps focus on grievances, with a calendar or appointments added on. None that I found offers a documented invitation-to-programme workflow, so Executive Suite would fill a real gap.

### Cited Findings
**US Congress office tools**
- IQ (Intranet/Internet Quorum, Leidos) is described as Leidos's CRM for Congress that "helps manage all your public interactions in one centralized database". The listed integrations include Microsoft Outlook and Eventbrite. No scheduling-module details are public. Snippet only. — [Medium: Capitol Hill TSD, Leidos](https://medium.com/capitol-hill-tsd/leidos-7ec35f359c00)
- IQ FedCloud received FedRAMP authorisation in 2019. Leidos claimed IQ was "trusted by 65% of the U.S. Congress", a 2019 vendor claim that may be out of date. — [PR Newswire, 2019](https://www.prnewswire.com/news-releases/leidos-crm-iq-fedcloud-authorized-by-fedramp-300891386.html)
- Fireside Federal (FiscalNote) is a constituent management platform for Capitol Hill. Its scheduling-related feature is an integration with TourTrackr that logs Capitol/White House tour requests in the CRM. I found no general event-request workflow. Snippet only. — [FiscalNote: Fireside Federal](https://fiscalnote.com/products/fireside-federal)
- Indigov is "now part of the Granicus family". It positions itself on constituent engagement and communications for congressional offices. I found no public description of a scheduling-request feature. Snippet only. — [Indigov](https://indigov.com/info/nmo-2024); [Indigov blog](https://indigov.com/town-hall/blog/understanding-constituent-engagement-at-the-congressional-level)
- Leadership Connect is a government relationship and data platform: directory, org charts, relationship maps, stakeholder mapping, legislation tracking. Listed integrations are Outlook and Salesforce, plus "Activity Tracking". It is not a scheduling or invitation tool. — [Software Advice profile](https://www.softwareadvice.com/government/leadership-connect-profile); [Carahsoft](https://carahsoft.com/leadership-connect)
- Quorum (quorum.us, a different company from IQ) is public-affairs software. Its congressional features track committee hearings, markups, schedules, witness lists and transcripts, not the member's own diary. — [Quorum case study](https://quorum.us/case-studies/organize-congressional-legislative-tracking)
- The US House Clerk issued a "source sought" for committee-scheduling tools to help staff coordinate scheduling, "including any changes". This shows a procurement-level need for change-tracked scheduling. — [House.gov, Committee Scheduling Source Sought (2022)](https://www.house.gov/sites/default/files/2022-01/Committee-Scheduling-Source-Sought.pdf)
- CRS lists "scheduling and reception" as one of seven standard functions of a Member's office, alongside office management, legislation, projects, casework, mail, and press. — [CRS RL30807, Congressional Member Office Operations](https://www.everycrsreport.com/reports/RL30807.html)

**How invitation intake actually works (public request forms)**
- Offices publish separate "Meeting Request" and "Event Request" forms; Rep. Gooden is one example. — [gooden.house.gov](https://gooden.house.gov/scheduling-requests)
- Sen. Blumenthal's office splits request forms by location (Connecticut vs Washington DC) and gives a phone number for urgent requests. — [blumenthal.senate.gov (fetched)](https://www.blumenthal.senate.gov/services/meeting-and-event-requests)
- Rep. Takano's form: "please submit your inquiries 2-3 weeks in advance"; "Constituents of the 39th Congressional District will receive priority"; "Not all scheduling requests are guaranteed." — [takano.house.gov (fetched)](https://takano.house.gov/contact/scheduling-requests)
- One Senate office says a substantive reply on availability usually comes within 2–3 weeks, depending on how many requests are queued. A California legislative caucus asks requesters to wait 10 business days before following up. Snippet only. — [armstrong.senate.gov](https://www.armstrong.senate.gov/services/scheduling/); [CA LGBTQ Caucus](https://lgbtqcaucus.legislature.ca.gov/meeting-request)
- An advocacy guide says the typical House office gets an average of 23 meeting requests a week, and most offices process requests in two weeks or less. Snippet only; this is a secondary source. — [NAA: Scheduling Meetings with Policymakers](https://naahq.org/node/5937)
- Forms typically ask for participant names and titles, whether the member must attend, and the event date, time and location. Snippet only. — [kiley.house.gov](https://kiley.house.gov/meeting-request); [frostforms.house.gov](https://frostforms.house.gov/services/meeting-and-event-requests.htm)

**India: MLA/MP office apps (all from search snippets and press or app-store listings; not verified)**
- "Mana MLA" (Piler, Andhra Pradesh): an Android app with grievances, **appointments, schedules** and digitised letters, built so the MLA does not have to carry files. — [inkl: "An app to ensure zero contact administration"](https://www.inkl.com/news/an-app-to-ensure-zero-contact-administration)
- "My MLA" (Himachal Pradesh, 2017) complements e-Vidhan. Citizens submit problems to their MLA and can see the action taken. — [NIC Informatics](https://informatics.nic.in/news/977)
- "Namma Egmore" (Chennai) publishes an MLA calendar and constituency events. — [App Store](https://apps.apple.com/mt/app/namma-egmore/id6443603251)
- "My Leaders App India Office" covers announcements, event details, complaints and help requests. — [App Store](https://apps.apple.com/in/app/my-leaders-app-india-office/id6476655104)
- CitizenPulse (Kerala): a private app that routes citizens' messages to their MLA's office and says it is not affiliated with the government. — [Google Play](https://play.google.com/store/apps/details?id=com.citizenpulse)
- Delhi (Timarpur) AAP MLA office uses grievance software with SMS/WhatsApp status updates. — [Millennium Post](https://www.millenniumpost.in/delhi/aap-mla-office-to-soon-go-online-for-plaints-447804)

### Inferences
- The public request form is the dominant intake channel for scheduling requests. Its common features: separate meeting and event forms, required lead time (2–3 weeks), a priority rule (own constituents first), and an explicit "not guaranteed" disclaimer. Executive Suite can model this internally, with the PA as data-entry point, because Indian invitations mostly arrive by letter, phone or WhatsApp.
- None of the products found documents a status machine like *received → under consideration → accepted / declined / delegated → scheduled*. This is an opportunity, not something to copy.
- Indian MLA apps are citizen-facing grievance tools. Executive Suite is PA-facing and internal, a different category, which supports keeping grievances out of the basic version.

### Gaps
- Could not verify whether IQ, Fireside or Indigov have a scheduling/invitation module. The vendors do not document one publicly, and no screenshots or manuals were found.
- NationBuilder and CiviCRM were not researched in this pass. They are known as campaign/CRM and event tools, but I did not confirm their features here.
- No pricing found for IQ, Fireside, Indigov or Leadership Connect. Pricing is not public.
- No Kerala or Indian government software found for minister diaries or CM dashboards: NIC e-Office (file movement) and state CM dashboards are known to exist, but I found no sources describing diary/programme features.
- UK and Australian parliamentary office systems (for example the Australian PDMS) were not found in sources that describe scheduling features.

## Q2. How do protocol offices and VIP movement planners work (advance, minute-to-minute programme, convoy, contacts, briefing, contingency)? Is there protocol software?

### Takeaway
Indian state protocol practice is documented in training decks. In this practice, the VIP's PS sends a tour programme (arrival mode and time, stay, programme, departure, party composition) about 5 days ahead. District officers then prepare reception, convoy, venue, medical and contingency arrangements, and the programme copy goes to all local elected representatives. US presidential advance work uses site surveys, a pre-advance, separate site/press/overnight advance roles, and a schedule document detailed enough that the trip "can stand and proceed by itself". Dedicated protocol software is rare. Only event-accreditation vendors (for example InEvent) market to embassies.

### Cited Findings
**India: state protocol training material**
- Uttarakhand Academy of Administration deck "Protocol" (Naresh Durgapal, PCS; file uploaded Aug 2025): for a VIP visit, the "Information Of Arrival" comes from the concerned P.S. and covers "Mode of Travel/Time Of Arrival", "Place Of Stay", "Mention Of Programme", "Time Of Departure", "Party Composition", plus the "category of visit". "Five Days Time Is Sufficient Except In Emergencies." MPs and MLAs are informed directly or through the DM. — [uaoa.gov.in Protocol.pdf](https://uaoa.gov.in/sites/default/files/2025-08/Protocol.pdf)
- The same deck lists convoy order: anti-demo, warning car, pilot car, VIP car, escorts, "VIP Spare Car", ambulance, DM/SP car, tail car. Other items: "In every Convoy there must be one ambulance"; "The convoy has to conduct rehearsal one day in advance"; standby PA system, generator, food samples, blood group and donor, safe house, route magistrate. — [uaoa.gov.in Protocol.pdf](https://uaoa.gov.in/sites/default/files/2025-08/Protocol.pdf)
- The same deck lists "Mistakes in Protocol Duty": "Leakage In VVIP Programme", "Wrong Coordinates", "No Information To Local REP", "Over Crowd In Rostrum", "Protocol In During M.C.C" (Model Code of Conduct). — [uaoa.gov.in Protocol.pdf](https://uaoa.gov.in/sites/default/files/2025-08/Protocol.pdf)
- Name order on invitation cards and plaques: Chief Guest, Guest of Honour, President of Function, then others. — [uaoa.gov.in Protocol.pdf](https://uaoa.gov.in/sites/default/files/2025-08/Protocol.pdf)
- Andhra Pradesh protocol deck (Dr MCR HRD Institute, undated): State Guests are handled by the GAD Protocol Branch. The district officer should "Be in contact with the PA/PS of the Ministers". "The visit of the CM shall be informed to all the elected representatives of the district along with the copy of programme." Plaque names are carved in order of precedence and must be spelt correctly. Helipad GPS coordinates are recorded. "Advance Security Liaison" (ASL) means the Collector, SP and others visit and finalise the helipad and route in advance and report on the route's safety. — [mcrhrdi.gov.in Protocol.pdf](https://www.mcrhrdi.gov.in/fcg/week6/Protocol.pdf)
- The same deck: "When minister visits his own district at frequent intervals the district officer concerned need not receive him after his first visit unless specifically asked". It also cites AP memos (1991, 2001) on courtesies to MPs and MLAs: acknowledge requests in writing, log phone calls and call back. — [mcrhrdi.gov.in Protocol.pdf](https://www.mcrhrdi.gov.in/fcg/week6/Protocol.pdf)
- Kerala: the Political Section of the (General/Public) Administration Department was renamed "Protocol" by Chief Secretary's order in about Aug 2024. It also handles foreign consulates. — [Kerala Kaumudi](https://keralakaumudi.com/en/kerala/general/change-of-name-in-public-administration-department-political-section-renamed-to-protocol-1365964)
- Kerala GAD sanction orders for the CM's foreign trips are signed by the State Protocol Officer, according to documents filed in the Niyamasabha. Snippet only. — [niyamasabha.org](https://www.niyamasabha.org/codes/15kla/Session_11/ans/u00011-100624-11-15.pdf)
- Kerala doctors' association: VIP-duty guidelines require informing specialist doctors at least 5 days ahead. Police reportedly bypass GAD with last-minute instructions. This is evidence of real-world last-minute changes. Snippet only. — [inkl](https://inkl.com/news/government-doctors-in-kerala-call-for-overhaul-of-vip-duty-system)
- MEA Protocol Division "Protocol Handbook" (Dec 2018 edition), available only as a third-party Scribd upload. It covers organisation, distribution of work, contacts, and arrival/departure arrangements. Unverified copy. — [Scribd](https://www.scribd.com/document/479763085/Protocol-Handbook-2018)
- District collectors in Odisha publish fortnightly "Tour Programme & Headquarters Engagement" documents with time-slotted engagements (Balangir, Nov 2023). — [balangir.odisha.gov.in](https://balangir.odisha.gov.in/sites/default/files/2023-12/2023111346.pdf)
- LBSNAA published a "Minute to Minute Programme of the Inauguration Ceremony" (2025 workshop for DMs and Collectors). This is the standard Indian name for the format. — [LBSNAA PDF](https://www.lbsnaa.gov.in/storage/uploads/pdf_data/1762408396_Minute%20to%20Minute%20Programme%20of%20the%20Inauguration%20Ceremony.pdf)
- AP collectors inspect helipad sites and programme venues ahead of CM visits (Kuppam, Darsi, Dec 2022). — [prakasam.ap.gov.in](https://prakasam.ap.gov.in/collector-and-district-magistrate-sri-a-s-dinesh-kumar-i-a-s-and-sp-smt-malika-garg-i-p-s-inspected-darsi-and-reviewed-the-arrangements-of-state-chief-ministers-visit-on-19-12-2022/)

**US presidential advance (archival sources)**
- The "Presidential Advance Manual" (Office of Presidential Advance, Oct 2002) has contents that include press advance, backstage logistics, and "the President's Schedule, Scenarios, and Diagrams". The PDF is a scan, so I could not read the body text. — [ACLU-hosted PDF](https://assets.aclu.org/live/uploads/document/presidential_advance_manual.pdf)
- "We do what is called a site survey of all the potential venues". The survey results feed the schedule presented to senior staff. — [NPR transcript](https://www.npr.org/transcripts/174542931)
- Ford Library: the schedule is "the document that allows the trip to stand and proceed by itself", and the advance person prepares it. Snippet only. — [Ford Library PDF](https://www.fordlibrarymuseum.gov/library/document/0201/21970258.pdf)
- Phases: site survey, pre-advance, then the actual trip. — [Reagan Library finding aid](https://www.reaganlibrary.gov/sites/default/files/finding_aids_pdfs/219545.pdf)
- Advance roles: Site Advance, Press Advance, RON (remain-overnight) Advance. — [Clinton Library: Advance Manuals](https://www.clintonlibrary.gov/research/archives/finding-aids/advance-manuals)

**Protocol and diplomatic software**
- InEvent markets "Embassy Event Management" with tiered guest categories, per-attendee approval, closed guest lists and rank-based seating. This is vendor marketing and unverified. — [InEvent](https://inevent.com/es/products/embassy-event-management.php)
- Government protocol offices (Sweden, Canada, Luxembourg) describe state-visit planning, accreditation, diplomatic lists and order of precedence as their functions. None names its software. — [Government of Sweden](https://www.government.se/government-of-sweden/ministry-for-foreign-affairs/diplomatic-portal/the-protocol-department/); [Canada Office of Protocol](https://international.gc.ca/protocol-protocole/index.aspx)

### Inferences
- The Indian "tour programme" input format (arrival mode and time, stay, programme, departure, party composition, category of visit) maps closely onto Executive Suite's Trip/Leg + Programme + Pickup model. The PA's outbound document to districts and hosts should carry exactly these fields.
- "Leakage of VVIP programme" is listed as a protocol mistake. This supports the plan's role-scoped visibility, and it suggests the printable/shareable programme needs a "restricted / do not forward" marking and a controlled distribution list.
- "No information to local representatives" is a listed mistake. A per-programme checklist item "Informed: local MLA/MP/LSG chair" is cheap to add.
- Convoy order, spare car and ambulance belong to state security and are out of scope for a PA app. A spare vehicle / backup driver contact field is still a useful contingency method for pickups.
- The US "scenario + diagram" practice is a per-event, step-by-step walkthrough (arrival point, greeter, holding room, stage entry, departure). It is worth adopting as an optional "Scenario" text block per programme.

### Gaps
- Full text of the MEA Protocol Handbook and any Kerala protocol manual (GAD Protocol) was not obtained. Kerala's State Guest rules, liaison-officer duties and notice periods are unverified.
- The 2002 Presidential Advance Manual body is a scanned image. Exact schedule entry format could not be confirmed.
- No dedicated protocol/VIP-movement software product (Indian or international) with public documentation was found, apart from event-accreditation vendors.

## Q3. What do executive-assistant / chief-of-staff tools and briefing-book tools offer?

### Takeaway
EA tools in 2026 are mostly calendar, inbox and AI layers (Carly, Reclaim, Motion, Base, Navan for travel) or board-portal "book" builders (Nasdaq Boardvantage, Diligent). Methods worth borrowing: a nightly "tomorrow's schedule" digest, a stored executive-preferences profile, and one-click assembly of a briefing pack from attached documents. The UK ministerial private office shows the human practice: the principal sets priorities, the diary manager runs details and resolves clashes, time is ring-fenced for constituency and family, and a detailed brief comes before key meetings.

### Cited Findings
- Base is described as an EA-specific platform. It has a digest builder for "executive briefing emails, daily overviews, or summarize itineraries" and a searchable store of executive preferences (travel, meals). Its shared team scheduling is said to be limited. Snippet only; the source is a Clockwise blog, not the vendor. — [Clockwise blog](https://www.getclockwise.com/blog/best-executive-assistant-tools-efficiency)
- Carly (article dated 23 Aug 2026) does scheduling by email coordination, booking pages and follow-ups, with meeting-prep, inbox-routing and follow-up agents. AI agents "start at $35/month". A customer quote says it sends the daily schedule the night before, plus reminders before calls. The same article lists Reclaim (focus-time protection), Motion (auto-placing tasks), Front/Missive/Hiver (shared inbox with assignments), and Granola/Fathom (meeting notes). — [Carly blog (vendor)](https://www.usecarly.com/blog/executive-assistant-software/)
- Navan's AI agent handles travel itinerary changes around the clock. It suits companies with a formal travel programme. — [Navan blog (vendor)](https://navan.com/blog/ai-tools-for-executive-assistants)
- Guides warn that an EA sees highly sensitive context, so security and offboarding matter. — [search snippet, Clockwise/ASAP roundups](https://asaporg.com/professional-development/artificial-intelligence-tools-executive-assistants-need-to-use)
- Nasdaq Boardvantage: "Create digital board books comprised of different file types in their native formats" (SharePoint, OneDrive, Google Drive). A testimonial says assembling a 750-page book takes about 10 minutes. Users listed include government agencies. — [Nasdaq Boardvantage fact sheet](https://www.nasdaq.com/docs/nasdaq-boardvantage-fact-sheet); [features](https://www.nasdaq.com/solutions/governance/boardvantage/features/meetings-workflow)
- Diligent Boards claims FedRAMP High and DoD IL5 coverage. This is a vendor comparison page. — [Diligent vs Boardvantage](https://www.diligent.com/lp/diligent-vs-boardvantage)
- UK IfG "Managing your diary as a minister" (7 Sep 2023): the diary manager runs details but "you are in charge". Set priorities in week one, otherwise "your diary will quickly be filled with things that others want you to do". You "can say no to obligations that your predecessor agreed to". Ask the private office to "set time aside for constituency, family and personal commitments". Ask for a "detailed brief for key meetings". Agree when the red box is done. "build in time to think and plan ahead". — [IfG Academy PDF](https://www.instituteforgovernment.org.uk/sites/default/files/2023-09/ifg-academy-managing-diary.pdf); [IfG web page](https://www.instituteforgovernment.org.uk/publication/managing-diary)
- Philip Hammond, quoted by IfG: "you have to take immediate control of the diary, otherwise civil servants will fill it with rubbish." — [IfG Academy PDF](https://www.instituteforgovernment.org.uk/sites/default/files/2023-09/ifg-academy-managing-diary.pdf)
- DWP Diary Manager job advert (2024) lists duties: preparing daily diary schedules, "resolving any scheduling clashes", allocating time to the minister's short- and long-term priorities. Snippet only. — [DWP Find a Job](https://findajob.dwp.gov.uk/details/15792266)
- The UK Cabinet Office ministerial-diaries privacy notice (updated 1 Apr 2021) says diaries hold name, organisation, email, work address, phone, nature and date of meeting, and opinions expressed. Diaries are kept indefinitely and selected for permanent preservation at The National Archives. Data may be shared with constituency offices "for diary management purposes" and with political parties for political matters. Meetings with external organisations are published quarterly. — [GOV.UK privacy notice (fetched)](https://www.gov.uk/government/publications/cabinet-office-ministerial-diaries-privacy-notice/cabinet-office-ministerial-diaries-privacy-notice)
- UK private-office records guidance (updated 29 Dec 2023) says personal or private diary engagements should be extracted before official material is transferred. Records of meetings with outside interest groups must be kept. — [GOV.UK Private Office guidance](https://www.gov.uk/government/publications/guidance-management-of-private-office-information-and-records/guidance-for-the-management-of-private-office-information-and-records-html); [The National Archives](https://www.nationalarchives.gov.uk/information-management/manage-information/managing-risk/private-office-parliamentary-considerations/private-office-considerations/)

### Inferences
- A nightly "Tomorrow" digest (PA-approved, sent the evening before) is the most consistently cited EA practice. It fits Executive Suite's Day Sheet / print view, and later Telegram.
- An "Executive preferences" record (dietary, seat or vehicle preference, rest needs, people to avoid or prioritise) is a cheap, high-value addition. It is visible to PAs only.
- UK practice separates **official vs personal/political** diary entries for records and transparency. Executive Suite could tag each programme official / party / personal / private, and control visibility and export by tag.
- Ring-fenced blocks (constituency day, family, prayer/rest) should be first-class "holds" that the conflict engine treats as soft conflicts.
- A board-portal style "briefing pack" equals ordered attachments plus a cover note. Executive Suite can produce one PDF per programme or per day without needing a board-portal product.

### Gaps
- Base's vendor site was not fetched. Its features and pricing are unverified.
- No Indian EA-platform equivalents were found.
- Diligent/Boardvantage pricing is not public.

## Q4. What document formats do these offices produce?

### Takeaway
Recurring formats: (1) the tour programme / intimation of visit, sent by the PS to hosts and districts; (2) the minute-to-minute programme for a single event; (3) the daily or fortnightly engagement schedule (collector "Tour Programme & Headquarters Engagement"; UK "daily diary schedules"); (4) advance/site survey reports (Indian ASL, US site survey); (5) the event "scenario + diagram" (US); (6) briefs for key meetings (UK); (7) invitation cards and plaques following order of precedence.

### Cited Findings
- Tour programme / intimation fields: mode of travel and arrival time, place of stay, programme, departure time, party composition, category of visit. — [uaoa.gov.in Protocol.pdf](https://uaoa.gov.in/sites/default/files/2025-08/Protocol.pdf)
- The CM's programme copy is circulated to all elected representatives of the district. — [mcrhrdi.gov.in Protocol.pdf](https://www.mcrhrdi.gov.in/fcg/week6/Protocol.pdf)
- "Minute to Minute Programme" is the Indian official name for a single-event, time-slotted running order. — [LBSNAA](https://www.lbsnaa.gov.in/storage/uploads/pdf_data/1762408396_Minute%20to%20Minute%20Programme%20of%20the%20Inauguration%20Ceremony.pdf)
- A fortnightly time-slotted "Tour Programme & Headquarters Engagement" is published by collectors. — [Balangir](https://balangir.odisha.gov.in/sites/default/files/2023-12/2023111346.pdf)
- A minute-by-minute CM itinerary for Nuapada (Odisha) listed departure and arrival times and the helicopter positioning. It was released by a political party, not the government. — [enewsinsight](https://enewsinsight.com/?p=111662)
- The ASL report is signed jointly by Police, Admin and LIU. — [uaoa.gov.in Protocol.pdf](https://uaoa.gov.in/sites/default/files/2025-08/Protocol.pdf)
- US: "President's Schedule, Scenarios, and Diagrams" as advance-manual sections. — [ACLU-hosted manual](https://assets.aclu.org/live/uploads/document/presidential_advance_manual.pdf)
- Invitation card / plaque name order: Chief Guest, Guest of Honour, President of Function, others. — [uaoa.gov.in Protocol.pdf](https://uaoa.gov.in/sites/default/files/2025-08/Protocol.pdf)

### Inferences
- Executive Suite outputs should be: (a) **Day Sheet** (whole day: legs, programmes, pickups, contacts); (b) **Programme Brief** (one engagement: host contact, venue, role such as chief guest or speaker, speech required, dress, protocol notes, other dignitaries on dais, scenario); (c) **Tour Programme / Intimation** (outbound to host or district: arrival mode and time, stay, programme, departure, party composition); (d) **Look-ahead** (week or fortnight, like the collector format).
- The "role" field should use Indian function vocabulary: Chief Guest / Guest of Honour / Presiding / Inaugurator / Speaker / Attendee.

### Gaps
- No public sample of an Indian minister's personal-staff "day sheet" was found. Whether it is called a "daily programme" or "tour programme" in Kerala offices could not be confirmed.

## Q5. Which methods should a small PA team in India adopt?

### Takeaway
Combine the Western intake discipline (request form with lead time, priority rule and "not guaranteed" status) with Indian protocol outputs (tour programme intimation, minute-to-minute programme, informing local representatives). Add UK diary governance (principal sets priorities, ring-fenced time, brief before key meetings, official vs personal separation) and the EA "night-before digest".

### Cited Findings
- Lead time and priority rules on intake: 2–3 weeks ahead, own constituents first, not guaranteed. — [takano.house.gov](https://takano.house.gov/contact/scheduling-requests)
- Response SLA practice: about 2–3 weeks to a substantive reply. Snippet only. — [armstrong.senate.gov](https://www.armstrong.senate.gov/services/scheduling/)
- Five days' notice of a VIP visit is considered sufficient except in emergencies. — [uaoa.gov.in Protocol.pdf](https://uaoa.gov.in/sites/default/files/2025-08/Protocol.pdf)
- Inform local elected representatives along with the programme copy. — [mcrhrdi.gov.in Protocol.pdf](https://www.mcrhrdi.gov.in/fcg/week6/Protocol.pdf)
- The principal decides priorities, the diary manager runs details and resolves clashes, ring-fence constituency and family time, brief before key meetings. — [IfG](https://www.instituteforgovernment.org.uk/publication/managing-diary); [DWP advert](https://findajob.dwp.gov.uk/details/15792266)
- Night-before schedule digest. Customer testimonial in vendor blog. — [Carly blog](https://www.usecarly.com/blog/executive-assistant-software/)
- Keep official vs personal entries separable, and keep records of meetings with outside interest groups. — [GOV.UK Private Office guidance](https://www.gov.uk/government/publications/guidance-management-of-private-office-information-and-records/guidance-for-the-management-of-private-office-information-and-records-html)
- Last-minute changes from police and others happen in Kerala VIP duty. — [inkl](https://inkl.com/news/government-doctors-in-kerala-call-for-overhaul-of-vip-duty-system)

### Inferences (recommended methods for Executive Suite; these are design suggestions, not sourced facts)
1. **Invitation register as its own entity** that comes before a Programme: received date, channel (letter, phone, WhatsApp, email, in person), inviting organisation and contact, event date/time/venue, requested role (Chief Guest, Inaugurator, Speaker, Attendee), recommended-by, priority tag (constituency, party, official, personal). Status: *Received → Under consideration → Accepted / Declined / Delegated (to whom) / Regret sent*. Only "Accepted" creates a Programme. Track a "reply due" date and remind on it.
2. **Tentative vs confirmed holds**: a Programme has status *Tentative (pencilled) / Confirmed / Cancelled / Postponed*. The conflict engine shows tentative-vs-confirmed overlaps as warnings, and never auto-cancels or auto-moves (consistent with the project's rule).
3. **Programme brief fields**: host contact and backup contact, reception point and receiving person, role, speech required (Y/N, topic, duration, language), dress code, other dignitaries / order on dais, press present (Y/N), gifts or mementoes, "local MLA/MP/LSG informed" checkbox, scenario text (arrival → greeting → holding room → stage → departure), attachments (invitation letter, notes).
4. **Outbound tour programme / intimation** printable per trip: mode of travel and arrival time, stay, programme list, departure, party composition (who travels, vehicles, driver names and phones). Mark it "Restricted – do not forward", since programme leakage is a listed protocol mistake.
5. **Day Sheet + night-before digest**: the PA approves tomorrow's sheet in the evening and it is shared (print/PDF now, Telegram later). Show a "last changed" timestamp and a change log so a late change is visible.
6. **Look-ahead (7/14 days)** in the collector "tour programme" style, for the executive's weekly review of priorities.
7. **Ring-fenced holds** (constituency day, family, rest, travel buffer) as soft blocks.
8. **Entry classification** official / party / personal / private, for visibility, exports and any future transparency or RTI needs.
9. **Contingency per movement**: backup vehicle or driver, alternate route note, venue contact. Convoy and security planning stays with police and district authorities and is out of scope.
10. **Contacts per venue/host**, reusable across programmes (district officials, venue managers, drivers), each with a role label.

### Gaps
- No source found on how small Indian minister/MLA personal staff offices actually track invitations today (registers, Excel, WhatsApp). This is assumed from context and not verified; user interviews would close it.
- No Kerala-specific notice-period rule for minister district visits was found.
