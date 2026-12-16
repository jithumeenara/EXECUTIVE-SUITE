// Development seed: demo logins and the Kerala example day (master plan §8).
//
//   npm run db:seed
//
// - Refuses to run when NODE_ENV=production.
// - Creates four logins (Global Admin, Admin/Lead PA, PA, Executive) with random passwords and writes them ONLY to .dev/demo-logins.json
//   (git-ignored). Nothing secret is printed in the repository.
// - Safe to run twice: on an existing demo database it only adds what is missing (the Global Admin),
//   puts the demo programmes back as seeded (recreates deleted ones, resets their status, relinks their
//   journeys, tasks and expenses) and moves the demo day to today, so the Kerala example is always
//   "today" and the end-to-end tests have their data even after manual testing (development only).
import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "better-auth/crypto";
import { PrismaClient } from "../src/generated/prisma/client";
import { parseISTDateTime, todayKey, addDaysKey } from "../src/lib/time";
import { FIELD, sealField } from "../src/lib/field-crypto";

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to seed demo data in production.");
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

const at = (day: string, hhmm: string) => parseISTDateTime(`${day}T${hhmm}`)!;
const password = () => randomBytes(12).toString("base64url"); // 16 chars

async function createLogin(name: string, email: string, role: "superadmin" | "admin" | "pa" | "executive", pw: string) {
  const id = randomUUID();
  await prisma.user.create({
    data: {
      id,
      name,
      email,
      emailVerified: true,
      role,
      accounts: { create: { id: randomUUID(), accountId: id, providerId: "credential", password: await hashPassword(pw) } },
    },
  });
  return id;
}

type Logins = Record<string, { email: string; password: string }>;
const LOGINS_FILE = join(process.cwd(), ".dev", "demo-logins.json");

function writeLogins(logins: Logins) {
  mkdirSync(join(process.cwd(), ".dev"), { recursive: true });
  writeFileSync(LOGINS_FILE, JSON.stringify(logins, null, 2));
}

const DEMO_EXECUTIVE = "Hon. Executive (demo)";
const DEMO_TITLES = ["Coastal safety review", "Fisheries harbour visit", "Public meeting", "District development meeting", "Press interaction"];

/** Shifts the seeded demo programmes, their journeys and tasks by whole days so the Kerala day is today. */
async function moveDemoDayToToday() {
  const executive = await prisma.executive.findFirst({ where: { name: DEMO_EXECUTIVE }, select: { id: true } });
  if (!executive) return;
  const anchor = await prisma.programme.findFirst({ where: { executiveId: executive.id, title: DEMO_TITLES[0] }, orderBy: { createdAt: "asc" } });
  if (!anchor) return;
  const seededDay = new Date(anchor.officialStart.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  const days = Math.round((Date.parse(todayKey()) - Date.parse(seededDay)) / 86_400_000);
  if (days === 0) return;
  const shift = (d: Date | null) => (d ? new Date(d.getTime() + days * 86_400_000) : d);

  const programmes = await prisma.programme.findMany({ where: { executiveId: executive.id, title: { in: DEMO_TITLES }, createdAt: { lte: new Date(anchor.createdAt.getTime() + 60_000) } } });
  const ids = programmes.map((p) => p.id);
  const journeys = await prisma.journey.findMany({ where: { OR: [{ fromProgrammeId: { in: ids } }, { toProgrammeId: { in: ids } }] }, include: { segments: true } });
  const tasks = await prisma.task.findMany({ where: { programmeId: { in: ids } } });
  await prisma.$transaction([
    ...programmes.map((p) => prisma.programme.update({ where: { id: p.id }, data: { officialStart: shift(p.officialStart)!, officialEnd: shift(p.officialEnd)!, expectedEnd: shift(p.expectedEnd) } })),
    ...journeys.map((j) =>
      prisma.journey.update({
        where: { id: j.id },
        data: { plannedDeparture: shift(j.plannedDeparture)!, plannedArrival: shift(j.plannedArrival)!, actualDeparture: shift(j.actualDeparture), actualArrival: shift(j.actualArrival) },
      }),
    ),
    ...journeys.flatMap((j) => j.segments.map((s) => prisma.journeySegment.update({ where: { id: s.id }, data: { departAt: shift(s.departAt)!, arriveAt: shift(s.arriveAt)! } }))),
    ...tasks.map((t) => prisma.task.update({ where: { id: t.id }, data: { dueAt: shift(t.dueAt) } })),
  ]);
  console.log(`Moved the demo day ${days > 0 ? "forward" : "back"} ${Math.abs(days)} day(s) to ${todayKey()}.`);
}

type DemoStatus = "PLANNED" | "CONFIRMED" | "DRAFT";
/** The demo programmes as seeded: title, day (0 = the Kerala day, 1 = the next), times, venue, status. */
const DEMO_PROGRAMMES: { title: string; day: 0 | 1; start: string; end: string; venue: string | null; status: DemoStatus }[] = [
  { title: "Coastal safety review", day: 0, start: "09:00", end: "10:00", venue: "Varkala Municipal Hall", status: "CONFIRMED" },
  { title: "Fisheries harbour visit", day: 0, start: "11:00", end: "12:00", venue: "Neendakara Harbour", status: "CONFIRMED" },
  { title: "Public meeting", day: 0, start: "13:00", end: "14:00", venue: "Vadakara Town Hall", status: "PLANNED" },
  { title: "District development meeting", day: 1, start: "10:30", end: "12:00", venue: "District Collectorate", status: "CONFIRMED" },
  { title: "Press interaction", day: 1, start: "15:00", end: "15:30", venue: null, status: "DRAFT" },
];

/**
 * On an existing demo database: recreates demo programmes someone deleted, puts their status and
 * times back, and relinks the demo journeys, tasks and expenses (recorded in the audit log).
 */
async function restoreDemoDay() {
  const executive = await prisma.executive.findFirst({ where: { name: DEMO_EXECUTIVE }, select: { id: true } });
  const pa = await prisma.user.findUnique({ where: { email: "pa@demo.local" }, select: { id: true } });
  if (!executive || !pa) return;
  const found = await prisma.programme.findMany({ where: { executiveId: executive.id, title: { in: DEMO_TITLES } }, orderBy: { createdAt: "asc" } });
  const first = (title: string) => found.find((p) => p.title === title) ?? null;
  // The Kerala day as it stands now (from any surviving demo programme), else today.
  const survivor = DEMO_PROGRAMMES.map((d) => ({ d, p: first(d.title) })).find((x) => x.p);
  const keralaDay = survivor ? addDaysKey(new Date(survivor.p!.officialStart.getTime() + 330 * 60_000).toISOString().slice(0, 10), -survivor.d.day) : todayKey();
  const venues = await prisma.venue.findMany({ where: { name: { in: DEMO_PROGRAMMES.flatMap((d) => (d.venue ? [d.venue] : [])) } }, orderBy: { createdAt: "asc" } });
  const venueId = (name: string | null) => (name ? (venues.find((v) => v.name === name)?.id ?? null) : null);

  const ids: Record<string, string> = {};
  const changes: string[] = [];
  for (const d of DEMO_PROGRAMMES) {
    const day = addDaysKey(keralaDay, d.day);
    const want = { officialStart: at(day, d.start), officialEnd: at(day, d.end), status: d.status, expectedEnd: null };
    const p = first(d.title);
    if (!p) {
      const created = await prisma.programme.create({
        data: { executiveId: executive.id, title: d.title, venueId: venueId(d.venue), ...want, createdById: pa.id, statusEvents: { create: { toStatus: d.status, actorId: pa.id, note: "Demo data restored" } } },
      });
      ids[d.title] = created.id;
      changes.push(`recreated “${d.title}”`);
      continue;
    }
    ids[d.title] = p.id;
    const moved = p.officialStart.getTime() !== want.officialStart.getTime() || p.officialEnd.getTime() !== want.officialEnd.getTime() || p.expectedEnd !== null;
    if (p.status !== d.status || moved) {
      await prisma.programme.update({
        where: { id: p.id },
        data: { ...want, ...(p.status !== d.status ? { statusEvents: { create: { fromStatus: p.status, toStatus: d.status, actorId: pa.id, note: "Demo data restored" } } } : {}) },
      });
      changes.push(`reset “${d.title}”`);
    }
  }

  // Journeys, tasks and expenses of the demo day point at the demo programmes again. A journey whose
  // programme was deleted is left behind when the demo day moves, so its times are put back as well.
  const relink = [
    { origin: "Varkala", destination: "Neendakara", fromProgrammeId: ids["Coastal safety review"], toProgrammeId: ids["Fisheries harbour visit"], status: "CONFIRMED" as const, day: 0, legs: [["10:00", "11:00"]] },
    { origin: "Neendakara", destination: "Vadakara", fromProgrammeId: ids["Fisheries harbour visit"], toProgrammeId: ids["Public meeting"], status: "PLANNED" as const, day: 0, legs: [["12:00", "21:00"]] },
    { origin: "Thiruvananthapuram", destination: "Kollam", fromProgrammeId: null, toProgrammeId: ids["District development meeting"], status: "BOOKED" as const, day: 1, legs: [["07:15", "08:35"], ["08:50", "09:45"]] },
  ];
  for (const r of relink) {
    const j = await prisma.journey.findFirst({ where: { executiveId: executive.id, origin: r.origin, destination: r.destination }, orderBy: { createdAt: "asc" }, include: { segments: { orderBy: { position: "asc" } } } });
    if (!j) continue;
    const legs = r.legs.map(([from, to]) => ({ departAt: at(addDaysKey(keralaDay, r.day), from), arriveAt: at(addDaysKey(keralaDay, r.day), to) }));
    const plannedDeparture = legs[0].departAt;
    const plannedArrival = legs[legs.length - 1].arriveAt;
    const moved = j.plannedDeparture.getTime() !== plannedDeparture.getTime() || j.plannedArrival.getTime() !== plannedArrival.getTime();
    if (moved || j.fromProgrammeId !== r.fromProgrammeId || j.toProgrammeId !== r.toProgrammeId || j.status !== r.status) {
      await prisma.journey.update({
        where: { id: j.id },
        data: { fromProgrammeId: r.fromProgrammeId, toProgrammeId: r.toProgrammeId, status: r.status, plannedDeparture, plannedArrival, actualDeparture: null, actualArrival: null },
      });
      for (const [i, leg] of legs.entries()) if (j.segments[i]) await prisma.journeySegment.update({ where: { id: j.segments[i].id }, data: leg });
      changes.push(`relinked the ${r.origin}–${r.destination} journey`);
    }
  }
  const tasks = await prisma.task.updateMany({ where: { title: "Confirm harbour security clearance", programmeId: null, createdById: pa.id }, data: { programmeId: ids["Fisheries harbour visit"] } });
  const tasks2 = await prisma.task.updateMany({ where: { title: "Call Vadakara organisers about the 13:00 timing", programmeId: null, createdById: pa.id }, data: { programmeId: ids["Public meeting"] } });
  const spent = await prisma.expense.updateMany({ where: { executiveId: executive.id, description: "Meeting refreshments", programmeId: null }, data: { programmeId: ids["Fisheries harbour visit"] } });
  if (tasks.count + tasks2.count + spent.count > 0) changes.push("relinked demo tasks and expenses");

  if (changes.length > 0) {
    await prisma.auditLog.create({ data: { actorId: pa.id, action: "demo.restore", entityType: "executive", entityId: executive.id, summary: `Demo data restored by the seed: ${changes.join("; ")}` } });
    console.log(`Demo data restored: ${changes.join("; ")}.`);
  }
}

/** People to call before arriving (demo names and numbers; phones sealed like every other phone). */
async function addDemoContacts() {
  const executive = await prisma.executive.findFirst({ where: { name: DEMO_EXECUTIVE }, select: { id: true } });
  if (!executive) return;
  const demo: Record<string, { name: string; role: string; phone: string }[]> = {
    "Fisheries harbour visit": [
      { name: "Harbour Engineer (demo)", role: "Organiser", phone: "+91 90000 00011" },
      { name: "Gate reception", role: "Venue contact", phone: "0474 2000011" },
    ],
    "Public meeting": [{ name: "Ward Councillor (demo)", role: "Organiser", phone: "+91 90000 00012" }],
  };
  for (const [title, people] of Object.entries(demo)) {
    const p = await prisma.programme.findFirst({ where: { executiveId: executive.id, title }, orderBy: { createdAt: "asc" }, select: { id: true, _count: { select: { contacts: true } } } });
    if (!p || p._count.contacts > 0) continue;
    await prisma.programmeContact.createMany({
      data: people.map((c, position) => ({ programmeId: p.id, position, name: c.name, role: c.role, phoneSealed: sealField(c.phone, FIELD.programmeContactPhone) })),
    });
  }
}

async function main() {
  if (await prisma.user.findUnique({ where: { email: "admin@demo.local" } })) {
    await restoreDemoDay();
    await moveDemoDayToToday();
    await addDemoContacts();
    if (await prisma.user.findUnique({ where: { email: "globaladmin@demo.local" } })) {
      console.log("Demo data already present.");
      return;
    }
    const saved: Logins = existsSync(LOGINS_FILE) ? JSON.parse(readFileSync(LOGINS_FILE, "utf8")) : {};
    const superadmin = { email: "globaladmin@demo.local", password: password() };
    await createLogin("Global Admin", superadmin.email, "superadmin", superadmin.password);
    writeLogins({ superadmin, ...saved });
    console.log("Added the demo Global Admin. Logins are in .dev/demo-logins.json.");
    return;
  }

  const logins: Logins = {
    superadmin: { email: "globaladmin@demo.local", password: password() },
    admin: { email: "admin@demo.local", password: password() },
    pa: { email: "pa@demo.local", password: password() },
    executive: { email: "executive@demo.local", password: password() },
  };
  await createLogin("Global Admin", logins.superadmin.email, "superadmin", logins.superadmin.password);
  const adminId = await createLogin("Lead PA (Admin)", logins.admin.email, "admin", logins.admin.password);
  const paId = await createLogin("Anu (PA)", logins.pa.email, "pa", logins.pa.password);
  const execUserId = await createLogin("Executive", logins.executive.email, "executive", logins.executive.password);

  const executive = await prisma.executive.create({
    data: { name: "Hon. Executive (demo)", designation: "Demo profile", userId: execUserId, defaultBufferMinutes: 15, pas: { create: { userId: paId, role: "PRIMARY" } } },
  });

  const [varkala, neendakara, vadakara, collectorate] = await Promise.all([
    prisma.venue.create({ data: { name: "Varkala Municipal Hall", district: "Thiruvananthapuram", address: "Varkala", latitude: 8.7379, longitude: 76.7163 } }),
    prisma.venue.create({ data: { name: "Neendakara Harbour", district: "Kollam", address: "Neendakara", latitude: 8.9381, longitude: 76.5406 } }),
    prisma.venue.create({ data: { name: "Vadakara Town Hall", district: "Kozhikode", address: "Vadakara", latitude: 11.6085, longitude: 75.5917 } }),
    prisma.venue.create({ data: { name: "District Collectorate", district: "Kollam", address: "Civil Station, Kollam" } }),
  ]);

  const today = todayKey();
  const tomorrow = addDaysKey(today, 1);
  const programme = (title: string, day: string, start: string, end: string, venueId: string | null, status: "PLANNED" | "CONFIRMED" | "DRAFT" = "CONFIRMED") =>
    prisma.programme.create({
      data: {
        executiveId: executive.id,
        title,
        venueId,
        officialStart: at(day, start),
        officialEnd: at(day, end),
        status,
        createdById: paId,
        statusEvents: { create: { toStatus: status, actorId: paId, note: "Created" } },
      },
    });

  // Kerala example: 09:00 Varkala, 11:00 Neendakara, 13:00 Vadakara (impossible by road).
  const p1 = await programme("Coastal safety review", today, "09:00", "10:00", varkala.id);
  const p2 = await programme("Fisheries harbour visit", today, "11:00", "12:00", neendakara.id);
  const p3 = await programme("Public meeting", today, "13:00", "14:00", vadakara.id, "PLANNED");
  const p4 = await programme("District development meeting", tomorrow, "10:30", "12:00", collectorate.id);
  await programme("Press interaction", tomorrow, "15:00", "15:30", null, "DRAFT");
  await addDemoContacts();

  await prisma.journey.create({
    data: {
      executiveId: executive.id,
      fromProgrammeId: p1.id,
      toProgrammeId: p2.id,
      origin: "Varkala",
      destination: "Neendakara",
      plannedDeparture: at(today, "10:00"),
      plannedArrival: at(today, "11:00"),
      status: "CONFIRMED",
      segments: {
        create: {
          position: 1,
          mode: "ROAD_OWN_CAR",
          fromPlace: "Varkala",
          toPlace: "Neendakara",
          departAt: at(today, "10:00"),
          arriveAt: at(today, "11:00"),
          distanceKm: 36,
          driverName: "Suresh",
          driverPhoneSealed: sealField("+91 90000 00001", FIELD.segmentDriverPhone),
          vehicleNumber: "KL 01 AB 1234",
        },
      },
    },
  });
  await prisma.journey.create({
    data: {
      executiveId: executive.id,
      fromProgrammeId: p2.id,
      toProgrammeId: p3.id,
      origin: "Neendakara",
      destination: "Vadakara",
      plannedDeparture: at(today, "12:00"),
      plannedArrival: at(today, "21:00"),
      status: "PLANNED",
      notes: "About 330 km by road. Cannot reach 13:00 programme: ask organisers to reschedule.",
      segments: {
        create: { position: 1, mode: "ROAD_OWN_CAR", fromPlace: "Neendakara", toPlace: "Vadakara", departAt: at(today, "12:00"), arriveAt: at(today, "21:00"), distanceKm: 330 },
      },
    },
  });
  await prisma.journey.create({
    data: {
      executiveId: executive.id,
      toProgrammeId: p4.id,
      origin: "Thiruvananthapuram",
      destination: "Kollam",
      plannedDeparture: at(tomorrow, "07:15"),
      plannedArrival: at(tomorrow, "09:45"),
      status: "BOOKED",
      segments: {
        create: [
          { position: 1, mode: "TRAIN", fromPlace: "Thiruvananthapuram Central", toPlace: "Kollam Junction", departAt: at(tomorrow, "07:15"), arriveAt: at(tomorrow, "08:35"), reference: "16302", bookingRef: "4521 DEMO", seat: "C1-12" },
          { position: 2, mode: "ROAD_ARRANGED_CAR", fromPlace: "Kollam Junction", toPlace: "District Collectorate", departAt: at(tomorrow, "08:50"), arriveAt: at(tomorrow, "09:45"), driverName: "Rahim", driverPhoneSealed: sealField("+91 90000 00002", FIELD.segmentDriverPhone), vehicleNumber: "KL 02 CD 5678", pickupPoint: "Kollam Junction, platform 1 exit", pickupStatus: "CONFIRMED" },
        ],
      },
    },
  });

  await prisma.task.createMany({
    data: [
      { title: "Call Vadakara organisers about the 13:00 timing", priority: "HIGH", status: "OPEN", dueAt: at(today, "08:30"), assigneeId: paId, programmeId: p3.id, createdById: paId },
      { title: "Confirm harbour security clearance", priority: "MEDIUM", status: "IN_PROGRESS", dueAt: at(today, "10:30"), assigneeId: paId, programmeId: p2.id, createdById: paId },
      { title: "Prepare speech notes for development meeting", priority: "MEDIUM", status: "OPEN", dueAt: at(tomorrow, "08:00"), assigneeId: execUserId, programmeId: p4.id, createdById: paId },
      { title: "Send venue confirmation to collectorate", priority: "LOW", status: "DONE", completedAt: new Date(), assigneeId: paId, createdById: adminId },
    ],
  });

  const d = (key: string) => new Date(`${key}T00:00:00Z`);
  await prisma.advance.create({ data: { executiveId: executive.id, amountPaise: 50_000_00, receivedOn: d(today.slice(0, 8) + "01"), source: "Office cash", createdById: paId } });
  await prisma.expense.createMany({
    data: [
      { executiveId: executive.id, amountPaise: 1_250_00, spentOn: d(today), category: "TRAVEL", description: "Fuel", paidTo: "Petrol pump", createdById: paId },
      { executiveId: executive.id, amountPaise: 2_100_00, spentOn: d(today), category: "FOOD", description: "Meeting refreshments", programmeId: p2.id, createdById: paId },
      { executiveId: executive.id, amountPaise: 8_500_00, spentOn: d(today), category: "ACCOMMODATION", description: "Guest house advance", createdById: paId },
    ],
  });

  writeLogins(logins);
  console.log("Demo data created. Logins are in .dev/demo-logins.json (git-ignored, development only).");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
