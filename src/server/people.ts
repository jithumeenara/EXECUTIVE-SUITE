import "server-only";
import { memberRows, membersAmong, notTheMember } from "@/server/member-people";
import { refuse, done, type ActionResult } from "@/lib/action-result";
import { actorOf, mayAddLogins, mayAddMemberLogin, mayAddPeople, type CurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { changes } from "@/lib/changes";
import { FIELD, openField, sealField } from "@/lib/field-crypto";
import { DESIGNATION_MAX, LICENCE_RE, phoneProblem, cleanLicence, readValidUntil, cleanDesignation, cleanPersonName, cleanVehicleName, cleanVehicleNumber, dayDate, readUntil, sameText } from "@/lib/people";
import { may } from "@/lib/roles";
import { istDateKey, todayKey } from "@/lib/time";
import { deleteLoginIn, insertLogin, readLogin, switchLoginIn, type LoginInput, type ReadyLogin } from "@/server/accounts";
import { audit, type Actor } from "@/server/audit";
import { removeStoredFile } from "@/server/files";
import { storePhoto } from "@/server/uploads";
import { lockCars } from "@/server/day-cars";
import { putInCharge } from "@/server/bases";
import { dropLink } from "@/server/telegram/links";

type Tx = Prisma.TransactionClient;

// One list of people, with or without a login, and the vehicles (DECISIONS 36, 37). Every office
// login changes people; who may add one, and who may make a login, is ticked on each login by the Global
// Admin (DECISIONS 117). Everything else about a login (the name, last day, switching off or deleting of
// somebody who has one) and who is in charge of an office is the Global Admin's. A deleted person leaves
// the lists and the trips still to come; the name stays on old trips and in the history. A phone is
// sealed and never goes into the history ("phone changed" only).

const isUnique = (err: unknown) => {
  const e = err as { code?: string; meta?: { driverAdapterError?: { cause?: { kind?: string } } }; message?: string };
  return e?.code === "P2002" || e?.meta?.driverAdapterError?.cause?.kind === "UniqueConstraintViolation" || /unique|23505/i.test(e?.message ?? "");
};

/** Everything the database said about it, to tell two unique indexes apart. */
const uniqueOf = (err: unknown) => {
  const e = err as { meta?: unknown; message?: string };
  return `${e?.message ?? ""} ${JSON.stringify(e?.meta ?? {})}`;
};

export interface PersonInput {
  id?: unknown;
  name: unknown;
  phone: unknown;
  phoneWas?: unknown;
  /** Drives the office's vehicles: offered as a driver. */
  drives: boolean;
  /** The member's own staff; everybody else is the PA's staff. */
  ownStaff: boolean;
  designation: unknown;
  /** Stands in for somebody on leave, until a day if one is given. */
  standIn: boolean;
  until: unknown;
  /** Driving licence: kept only for somebody who drives. */
  licence?: unknown;
  licenceUntil?: unknown;
  /** The home or office where they work, and whether they answer the phone there. */
  base?: unknown;
  /** The homes and offices they are in charge of, and the ones the form showed; undefined = not asked.
   *  Counts from the Global Admin only. */
  inCharge?: string[];
  inChargeWas?: string[];
  version?: unknown;
  /** A new photo; empty = as it is. */
  photo?: unknown;
  /** Only when adding: a login made at the same time. */
  login?: LoginInput;
  /** The office leader tick; undefined = not asked. Counts from the Global Admin only. */
  leader?: boolean;
  /** "Yes, replace": the id of the leader the form showed. */
  leaderReplace?: string;
  /** "This is the member themself"; undefined = not asked. Anybody may take it away; only the Global Admin sets it. */
  isMember?: boolean;
}

type Row = { name: string; role: string; version: number; userId: string | null; active: boolean; ownStaff: boolean; designation: string | null; standIn: boolean; until: string | null; licenceSealed: string | null; licenceUntil: string | null; baseId: string | null; photoKey: string | null; photoType: string | null; photoAt: Date | null; officeLeader: boolean; isMember: boolean | null; phoneSealed: string | null };
const lockPerson = async (tx: Tx, id: string) =>
  (await tx.$queryRaw<Row[]>`SELECT "name", "role", "version", "userId", "active", "ownStaff", "designation", "standIn", "untilDay"::text AS "until", "licenceSealed", "licenceUntil"::text AS "licenceUntil", "baseId", "photoKey", "photoType", "photoAt", "officeLeader", "isMember", "phoneSealed" FROM "people" WHERE "id" = ${id}::uuid AND "deletedAt" IS NULL FOR UPDATE`)[0];
const forGa = (by: CurrentUser) => may(by.role, "accounts");

export async function savePerson(by: CurrentUser, input: PersonInput): Promise<ActionResult> {
  if (!input.id && !mayAddPeople(by)) return refuse("notAllowed");
  const name = cleanPersonName(input.name);
  if (!name) return refuse("nameMissing", ["name"]);
  if (name.length > 120) return refuse("invalid", ["name"]);
  const phone = typeof input.phone === "string" ? input.phone.trim() : "";
  // A number kept from before may stay as it is; a new one is checked (owner, 30 Dec 2026).
  const badPhone = phone ? phoneProblem(phone) : null;
  if (badPhone && !input.id) return refuse(badPhone, ["phone"]);
  const designation = cleanDesignation(input.designation) || null;
  if (designation && designation.length > DESIGNATION_MAX) return refuse("invalid", ["designation"]);
  // The licence goes when somebody no longer drives.
  const licence = input.drives ? cleanLicence(input.licence) : "";
  if (licence && !LICENCE_RE.test(licence)) return refuse("licenceWrong", ["licence"]);
  const licenceUntil = input.drives ? readValidUntil(input.licenceUntil) : null;
  if (licenceUntil === "bad") return refuse("validUntilWrong", ["licenceUntil"]);
  const licenceDay = licenceUntil ? dayDate(licenceUntil) : null;
  const baseId = typeof input.base === "string" && input.base ? input.base : null;
  const id = typeof input.id === "string" ? input.id : "";
  const until = input.standIn ? readUntil(input.until) : null;
  let login: ReadyLogin | null = null;
  if (!id) {
    if (until === "bad") return refuse("untilWrong", ["until"]);
    if (input.login) {
      if (!mayAddLogins(by)) return refuse("notAllowed");
      // The member's own login is added on their page (addMemberLogin).
      if (input.login.label === "executive") return refuse("invalid", ["label"]);
      // One last day for both: the login ends with the person.
      const l = await readLogin({ ...input.login, until });
      if (!l.ok) return l.r;
      login = l.login;
    }
  }
  let photo: { photoKey: string; photoType: string; photoAt: Date } | null = null;
  if (input.photo instanceof File && input.photo.size > 0) {
    const s = await storePhoto(input.photo);
    if (!s.ok) return s.r;
    photo = { ...s.photo, photoAt: new Date() };
  }
  // The new file when nothing was saved, else the one it takes the place of.
  let drop = photo?.photoKey ?? null;
  let old: string | null = null;
  try {
    const r = await prisma.$transaction(async (tx) => {
      // Held until the end, and taken before any person: none is taken off the list meanwhile, and
      // one person at a time is put in charge.
      const charged = forGa(by) ? input.inCharge : undefined;
      const wanted = [...new Set(charged ?? [])];
      const held = [...new Set([...(baseId ? [baseId] : []), ...wanted, ...((charged && input.inChargeWas) ?? [])])];
      const rows = held.length ? await tx.$queryRaw<{ id: string; endedAt: Date | null; inChargeId: string | null }[]>`SELECT "id", "endedAt", "inChargeId" FROM "member_bases" WHERE "id" = ANY(${held}::uuid[]) ORDER BY "id" FOR UPDATE` : [];
      const live = (x: string) => rows.some((b) => b.id === x && !b.endedAt);
      if (baseId && !live(baseId)) return refuse("baseGone", ["base"]);
      if (!wanted.every(live)) return refuse("baseGone", ["inCharge"]);
      // The office leader: the Global Admin's choice. From anybody else the field changes nothing.
      const wantLeader = forGa(by) ? input.leader : undefined;
      // One change of leader at a time, taken before any person as the bases are.
      if (wantLeader !== undefined) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('office-leader', 0))`;
      const holder = wantLeader ? await tx.person.findFirst({ where: { officeLeader: true, ...(id ? { id: { not: id } } : {}) }, select: { id: true, name: true } }) : null;
      /** The one before steps down, only when the form said so for exactly them. */
      const stepDown = async () => {
        if (!holder) return;
        await tx.person.update({ where: { id: holder.id }, data: { officeLeader: false, version: { increment: 1 }, updatedById: by.id } });
        await audit(tx, actorOf(by), "app", { action: "person.update", entityType: "person", entityId: holder.id, summary: `Person changed: ${holder.name}, no longer the office leader`, before: { officeLeader: true }, after: { officeLeader: false } });
      };
      /** Somebody new in charge of what was ticked, nobody of what was not any more. */
      const charge = async (personId: string) => {
        for (const b of rows) {
          if (wanted.includes(b.id) ? b.inChargeId === personId : b.inChargeId !== personId) continue;
          const no = await putInCharge(tx, by, b.id, wanted.includes(b.id) ? personId : null);
          if (no) throw new Error("not in charge");
        }
      };
      if (!id) {
        const isMember = forGa(by) && !!input.isMember;
        if (wantLeader && isMember) return refuse("leaderMember", ["leader"]);
        if (holder && input.leaderReplace !== holder.id) return refuse("leaderReplace", ["leader"]);
        let userId: string | null = null;
        if (login) {
          // The member has their login on their own page.
          if (isMember || (await tx.member.count({ where: { name: sameText(name) } }))) return refuse("memberLoginThere", ["name"]);
          if (await tx.person.findFirst({ where: { name: sameText(name), deletedAt: null }, select: { id: true } })) return refuse("personNameTaken", ["name"]);
          const made = await insertLogin(tx, by, name, login);
          if ("no" in made) return made.no;
          userId = made.id;
          if (photo) await tx.user.update({ where: { id: userId }, data: photo });
        }
        const role = input.drives ? "driver" : "staff";
        if (wantLeader) await stepDown();
        const p = await tx.person.create({
          data: { name, role, phoneSealed: sealField(phone, FIELD.personPhone), ownStaff: input.ownStaff, designation, standIn: input.standIn, untilDay: until && until !== "bad" ? dayDate(until) : null, licenceSealed: sealField(licence, FIELD.licence), licenceUntil: licenceDay, baseId, userId, ...(userId ? {} : photo), officeLeader: !!wantLeader, ...(isMember ? { isMember: true } : {}), createdById: by.id, updatedById: by.id },
          select: { id: true },
        });
        await audit(tx, actorOf(by), "app", {
          action: "person.create",
          entityType: "person",
          entityId: p.id,
          summary: `Person added: ${name}${input.drives ? " (driver)" : ""}${input.standIn ? ", stands in" : ""}${phone ? ", phone added" : ""}${licence ? ", licence added" : ""}${photo ? ", photo added" : ""}${userId ? ", with a login" : ""}${wantLeader ? ", the office leader" : ""}`,
          after: { name, role, ownStaff: input.ownStaff, designation, standIn: input.standIn, until, licenceUntil, baseId },
        });
        if (charged) await charge(p.id);
        return done("personAdded");
      }
      const cur = await lockPerson(tx, id);
      if (!cur) return refuse("gone");
      if (String(cur.version) !== String(input.version)) return refuse("stale");
      if (badPhone && phone !== openField(cur.phoneSealed, FIELD.personPhone)) return refuse(badPhone, ["phone"]);
      // A last day that was not changed may have passed already.
      if (until === "bad" && String(input.until) !== cur.until) return refuse("untilWrong", ["until"]);
      const day = until === "bad" ? cur.until : until;
      // The kind of work noted before the owner's change (gunman, PA…) stays until it is a driver.
      const role = input.drives ? "driver" : cur.role === "driver" ? "staff" : cur.role;
      const now = { name, role, ownStaff: input.ownStaff, designation, standIn: input.standIn, until: day, licenceUntil, baseId };
      const { userId } = cur;
      // Somebody switched off is nobody's leader.
      const officeLeader = wantLeader === undefined ? cur.officeLeader : wantLeader && cur.active;
      // Not ticked and never said: it stays unsaid, unless the name alone made them the member.
      const already = input.isMember !== undefined && (await membersAmong(tx, [id])).has(id);
      const isMember = input.isMember === undefined || (input.isMember ? !already && !forGa(by) : cur.isMember === null && !already) ? cur.isMember : input.isMember;
      const memberLogin = !!userId && (await tx.user.count({ where: { id: userId, alertLabel: "executive" } })) > 0;
      if (officeLeader && (isMember === true || memberLogin)) return refuse("leaderMember", ["leader"]);
      if (officeLeader && holder && input.leaderReplace !== holder.id) return refuse("leaderReplace", ["leader"]);
      const diff = changes({ name: cur.name, role: cur.role, ownStaff: cur.ownStaff, designation: cur.designation, standIn: cur.standIn, until: cur.until, licenceUntil: cur.licenceUntil, baseId: cur.baseId, officeLeader: cur.officeLeader, isMember: cur.isMember }, { ...now, officeLeader, isMember });
      if (userId && !forGa(by) && (photo || cur.name !== name || cur.until !== day)) return refuse("loginFixed");
      const phoneChanged = phone !== (typeof input.phoneWas === "string" ? input.phoneWas : "");
      const licenceChanged = licence !== (openField(cur.licenceSealed, FIELD.licence) ?? "");
      // The ticks are of the list the form showed: another list meanwhile is not overwritten.
      const had = rows.filter((b) => b.inChargeId === id && !b.endedAt).map((b) => b.id);
      if (charged && (had.some((x) => !input.inChargeWas?.includes(x)) || input.inChargeWas?.some((x) => !had.includes(x)))) return refuse("stale");
      if (charged && cur.active) await charge(id);
      if (diff.changed.length === 0 && !phoneChanged && !licenceChanged && !photo) return done("saved");
      if (officeLeader && !cur.officeLeader) await stepDown();
      await tx.person.update({ where: { id }, data: { officeLeader, isMember, name, role, ownStaff: input.ownStaff, designation, standIn: input.standIn, untilDay: day ? dayDate(day) : null, licenceUntil: licenceDay, baseId, ...(licenceChanged ? { licenceSealed: sealField(licence, FIELD.licence) } : {}), ...(phoneChanged ? { phoneSealed: sealField(phone, FIELD.personPhone) } : {}), ...(userId ? {} : photo), version: { increment: 1 }, updatedById: by.id } });
      if (photo) {
        old = userId ? ((await tx.$queryRaw<{ photoKey: string | null }[]>`SELECT "photoKey" FROM "user" WHERE "id" = ${userId} FOR UPDATE`)[0]?.photoKey ?? null) : cur.photoKey;
        if (userId) await tx.user.update({ where: { id: userId }, data: photo });
      }
      if (userId && cur.name !== name) await tx.user.update({ where: { id: userId }, data: { name } });
      // One last day for both: the login goes along.
      if (userId && cur.until !== day) await tx.user.update({ where: { id: userId }, data: { untilDay: day ? dayDate(day) : null } });
      // The chat was linked by the old number.
      if (phoneChanged) await dropLink(tx, { personId: id }, actorOf(by), "app", "phone changed");
      // Who no longer drives is no longer anybody's usual driver.
      if (role !== "driver") await tx.vehicle.updateMany({ where: { defaultDriverId: id }, data: { defaultDriverId: null, version: { increment: 1 } } });
      await audit(tx, actorOf(by), "app", { action: "person.update", entityType: "person", entityId: id, summary: `Person changed: ${name}${phoneChanged ? ", phone changed" : ""}${licenceChanged ? ", licence changed" : ""}${photo ? ", photo changed" : ""}${officeLeader === cur.officeLeader ? "" : officeLeader ? ", now the office leader" : ", no longer the office leader"}`, before: diff.before as never, after: diff.after as never });
      return done("saved");
    });
    if (r.ok && photo) drop = old;
    return r;
  } catch (err) {
    if (isUnique(err)) return /one_executive_login|alertLabel/.test(uniqueOf(err)) ? refuse("executiveTaken", ["label"]) : refuse("personNameTaken", ["name"]);
    throw err;
  } finally {
    if (drop) await removeStoredFile(drop);
  }
}

/** Who can be put in charge of a home or office: everybody on the list but the member; `also`: who is there now. */
export const mayBeInCharge = async (also: string[] = []) =>
  prisma.person.findMany({ where: { ...(await notTheMember(prisma)), deletedAt: null, OR: [{ active: true }, { id: { in: also } }] }, orderBy: { name: "asc" }, select: { id: true, name: true } });

/** A login for somebody who is in the list already: whoever may add logins. */
export async function addPersonLogin(by: CurrentUser, id: string, input: LoginInput): Promise<ActionResult> {
  if (!mayAddLogins(by)) return refuse("notAllowed");
  if (input.label === "executive") return refuse("invalid", ["label"]);
  const l = await readLogin({ ...input, until: "" });
  if (!l.ok) return l.r;
  return prisma.$transaction(async (tx) => {
    const cur = await lockPerson(tx, id);
    if (!cur || !cur.active) return refuse("gone");
    if (cur.userId) return refuse("stale");
    // The member has their login on their own page.
    if ((await membersAmong(tx, [id])).has(id)) return refuse("memberLoginThere");
    const made = await insertLogin(tx, by, cur.name, { ...l.login, until: cur.until });
    if ("no" in made) return made.no;
    await joinLogin(tx, by, id, cur, made.id);
    return done("loginAdded");
  });
}

/** This login is this person's from now on. */
async function joinLogin(tx: Tx, by: CurrentUser, id: string, cur: Row, userId: string) {
  // From now on Telegram is linked from the login, with its password.
  await dropLink(tx, { personId: id }, actorOf(by), "app", "has a login now");
  // One photo of each person: from now on it is the login's.
  if (cur.photoKey) await tx.user.update({ where: { id: userId }, data: { photoKey: cur.photoKey, photoType: cur.photoType, photoAt: cur.photoAt } });
  await tx.person.update({ where: { id }, data: { userId, photoKey: null, photoType: null, photoAt: null, version: { increment: 1 }, updatedById: by.id } });
}

/**
 * The member's own login, added on their page (Global Admin). Its name is the member's: it is typed once
 * (owner, 30 Dec 2026). When the member stands in the list of people too, it is that row's login.
 */
export async function addMemberLogin(by: CurrentUser, input: { username: unknown; password: unknown }): Promise<ActionResult> {
  if (!mayAddMemberLogin(by)) return refuse("notAllowed");
  const l = await readLogin({ ...input, label: "executive", until: "" });
  if (!l.ok) return l.r;
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('member'))`;
      const m = await tx.member.findUnique({ where: { id: 1 }, select: { name: true } });
      if (!m) return refuse("memberFirst");
      const rows = await memberRows(tx);
      // Somebody who may only add it: not beside a login the member has, and no row that merely has the name.
      const all = forGa(by);
      if (!all && rows.some((p) => p.user?.active)) return refuse("memberLoginThere");
      const id = rows.find((p) => p.active && !p.userId && !p.officeLeader && (all || p.isMember === true))?.id;
      const cur = id ? await lockPerson(tx, id) : null;
      const made = await insertLogin(tx, by, m.name, l.login);
      if ("no" in made) return made.no;
      if (id && cur && !cur.userId) {
        await joinLogin(tx, by, id, cur, made.id);
        // Theirs for good: no last day noted on the row ends it.
        await tx.person.update({ where: { id }, data: { isMember: true, standIn: false, untilDay: null } });
      }
      return done("loginAdded");
    });
  } catch (err) {
    if (isUnique(err)) return refuse("executiveTaken");
    throw err;
  }
}

/** Switches a person off or on, with their login. */
export async function switchPerson(by: CurrentUser, id: string, active: boolean): Promise<ActionResult> {
  return prisma.$transaction(async (tx) => {
    const cur = await lockPerson(tx, id);
    if (!cur) return refuse("gone");
    if (cur.userId === by.id) return refuse("notSelf");
    if (cur.userId && !forGa(by)) return refuse("loginFixed");
    if (cur.userId) {
      const r = await switchLoginIn(tx, actorOf(by), cur.userId, active);
      if (!r.ok) return r;
    }
    return switchIn(tx, actorOf(by), id, cur, active);
  });
}

async function switchIn(tx: Tx, by: Actor, id: string, cur: Row, active: boolean, why = active ? "switched on" : "switched off"): Promise<ActionResult> {
  if (cur.active === active) return done(active ? "switchedOn" : "switchedOff");
  // On again after the last day: nobody ends it by itself any more.
  const over = active && cur.until !== null && cur.until < todayKey();
  // The leader's mark ends with them, and does not come back by itself.
  await tx.person.update({ where: { id }, data: { active, version: { increment: 1 }, updatedById: by.kind === "user" ? by.id : null, ...(over ? { untilDay: null } : {}), ...(active ? {} : { officeLeader: false }) } });
  let cleared = 0;
  if (!active) {
    await dropLink(tx, { personId: id }, by, "app", why);
    cleared = (await tx.vehicle.updateMany({ where: { defaultDriverId: id }, data: { defaultDriverId: null, version: { increment: 1 } } })).count;
  }
  await audit(tx, by, "app", {
    action: active ? "person.on" : "person.off",
    entityType: "person",
    entityId: id,
    summary: `${cur.name}: ${why}${cleared ? `; no longer usual driver of ${cleared} vehicle(s)` : ""}${!active && cur.officeLeader ? "; no longer the office leader" : ""}`,
    before: { active: cur.active },
    after: { active },
  });
  return done(active ? (over ? "switchedOnNoEnd" : "switchedOn") : "switchedOff");
}

/**
 * Deletes a person, with their login: gone from every list and from the trips that have not left
 * yet; the phone is removed. The name stays on old trips and in the history, and can be used again.
 */
export async function deletePerson(by: CurrentUser, id: string, version: string): Promise<ActionResult> {
  const { r, photo } = await prisma.$transaction(async (tx): Promise<{ r: ActionResult; photo?: string | null }> => {
    // Homes and offices before people, as everywhere.
    await tx.$queryRaw`SELECT 1 FROM "member_bases" WHERE "inChargeId" = ${id}::uuid ORDER BY "id" FOR UPDATE`;
    const cur = await lockPerson(tx, id);
    if (!cur) return { r: refuse("gone") };
    if (cur.userId === by.id) return { r: refuse("notSelf") };
    if (cur.userId && !forGa(by)) return { r: refuse("loginFixed") };
    if (String(cur.version) !== version) return { r: refuse("stale") };
    let photo: string | null | undefined = cur.photoKey;
    if (cur.userId) {
      const d = await deleteLoginIn(tx, by, cur.userId);
      if (!d.r.ok) return d;
      photo = d.photo ?? photo;
    }
    await dropLink(tx, { personId: id }, actorOf(by), "app", "deleted");
    await tx.vehicle.updateMany({ where: { defaultDriverId: id }, data: { defaultDriverId: null, version: { increment: 1 } } });
    const ahead = { departedAt: null, programme: { endsAt: { gt: new Date() } } };
    const drove = await tx.trip.updateMany({ where: { driverId: id, ...ahead }, data: { driverId: null, version: { increment: 1 } } });
    const along = await tx.tripPerson.deleteMany({ where: { personId: id, trip: ahead } });
    const led = await tx.memberBase.updateMany({ where: { inChargeId: id }, data: { inChargeId: null } });
    // Pickups keep the name they show; the number went with the person, and so does their link.
    await tx.rideLink.updateMany({ where: { purpose: "driver", endedAt: null, usedAt: null, leg: { pickupPersonId: id } }, data: { endedAt: new Date() } });
    await tx.tripLeg.updateMany({ where: { pickupPersonId: id }, data: { pickupPersonId: null, pickupName: cur.name } });
    await tx.person.update({ where: { id }, data: { active: false, officeLeader: false, deletedAt: new Date(), phoneSealed: null, licenceSealed: null, licenceUntil: null, baseId: null, photoKey: null, photoType: null, photoAt: null, userId: null, untilDay: null, version: { increment: 1 }, updatedById: by.id } });
    await audit(tx, actorOf(by), "app", { action: "person.delete", entityType: "person", entityId: id, summary: `Person deleted: ${cur.name}${drove.count + along.count ? `; taken off ${drove.count + along.count} trip(s) still to come` : ""}${led.count ? "; no longer in charge of an office" : ""}` });
    return { r: done("personDeleted"), photo };
  });
  if (photo) await removeStoredFile(photo);
  return r;
}

/** The worker, each minute: temporary logins and stand-ins whose last day is over are switched off. */
export async function endTemporary(now: Date): Promise<number> {
  const before = dayDate(istDateKey(now));
  const [people, logins] = await Promise.all([
    prisma.person.findMany({ where: { active: true, untilDay: { lt: before } }, select: { id: true } }),
    prisma.user.findMany({ where: { active: true, untilDay: { lt: before }, role: "office" }, select: { id: true } }),
  ]);
  const why = "the last day is over";
  // One that fails is tried again the next minute; it does not hold up the others.
  const each = (run: (tx: Tx) => Promise<void>) => prisma.$transaction(run).catch((err: unknown) => console.error("Ending a temporary person or login failed", err instanceof Error ? err.name : ""));
  for (const { id } of people)
    await each(async (tx) => {
      const cur = await lockPerson(tx, id);
      // Changed a moment ago: read again under the lock.
      if (!cur?.active || !cur.until || cur.until >= istDateKey(now)) return;
      if (cur.userId) await switchLoginIn(tx, { kind: "app" }, cur.userId, false, why);
      await switchIn(tx, { kind: "app" }, id, cur, false, why);
    });
  for (const { id } of logins)
    await each(async (tx) => {
      const [u] = await tx.$queryRaw<{ over: boolean }[]>`SELECT coalesce("untilDay" < ${before}::date, false) AS "over" FROM "user" WHERE "id" = ${id} FOR UPDATE`;
      if (u?.over) await switchLoginIn(tx, { kind: "app" }, id, false, why);
    });
  return people.length + logins.length;
}

export interface VehicleInput {
  id?: unknown;
  name: unknown;
  number: unknown;
  driver: unknown;
  /** The car that is there by itself every day; one at most. */
  usual?: unknown;
  /** The offices it belongs to. */
  offices?: unknown[];
  /** A new photo, on disk already. */
  photo?: { photoKey: string; photoType: string };
  version?: unknown;
}

/** `id`: the new vehicle, to go on to its papers. */
export async function saveVehicle(by: CurrentUser, input: VehicleInput): Promise<ActionResult & { id?: string }> {
  // The new photo goes when it is not kept, the old one when it is.
  let drop: string | null = input.photo?.photoKey ?? null;
  try {
    const { old, ...r } = await saveVehicleIn(by, input);
    if (r.ok) drop = input.photo ? (old ?? null) : null;
    return r;
  } finally {
    if (drop) await removeStoredFile(drop);
  }
}

/** The offices ticked that are there; the only office there is counts by itself. */
async function officesOf(tx: Tx, ticked: unknown[]): Promise<string[]> {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "member_bases" WHERE "kind" = 'office' AND "endedAt" IS NULL ORDER BY "id" FOR SHARE`;
  return rows.length === 1 ? [rows[0].id] : rows.map((r) => r.id).filter((x) => ticked.includes(x));
}

async function saveVehicleIn(by: CurrentUser, input: VehicleInput): Promise<ActionResult & { id?: string; old?: string | null }> {
  const name = cleanVehicleName(input.name);
  if (!name) return refuse("nameMissing", ["name"]);
  if (name.length > 120) return refuse("invalid", ["name"]);
  const number = cleanVehicleNumber(input.number);
  if (number.length > 30) return refuse("invalid", ["number"]);
  const driverId = typeof input.driver === "string" && input.driver ? input.driver : null;
  const ticked = input.usual === "1";
  try {
    return await prisma.$transaction(async (tx) => {
      // One usual car: whoever may change which one does it alone.
      await lockCars(tx);
      const offices = await officesOf(tx, input.offices ?? []);
      const photo = input.photo ? { ...input.photo, photoAt: new Date() } : {};
      if (driverId) {
        const [d] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "people" WHERE "id" = ${driverId}::uuid AND "role" = 'driver' AND "active" FOR SHARE`;
        if (!d) return refuse("badDriver", ["driver"]);
      }
      if (typeof input.id !== "string" || !input.id) {
        const usual = ticked;
        if (usual) await notUsual(tx, by);
        else await keepUsual(tx, by);
        const v = await tx.vehicle.create({ data: { name, number: number || null, defaultDriverId: driverId, usual, ...photo, offices: { create: offices.map((baseId) => ({ baseId })) }, createdById: by.id, updatedById: by.id }, select: { id: true } });
        await audit(tx, actorOf(by), "app", { action: "vehicle.create", entityType: "vehicle", entityId: v.id, summary: `Vehicle added: ${name}${number ? ` (${number})` : ""}`, after: { name, number: number || null, defaultDriverId: driverId, usual, offices, photo: input.photo ? "given" : null } });
        return { ...done("vehicleAdded"), id: v.id };
      }
      const [cur] = await tx.$queryRaw<{ name: string; number: string | null; defaultDriverId: string | null; active: boolean; usual: boolean; photoKey: string | null; version: number }[]>`SELECT "name", "number", "defaultDriverId", "active", "usual", "photoKey", "version" FROM "vehicles" WHERE "id" = ${input.id}::uuid FOR UPDATE`;
      if (!cur) return refuse("gone");
      if (String(cur.version) !== String(input.version)) return refuse("stale");
      // One that is switched off takes no place.
      const usual = ticked && cur.active;
      // One taken off the list meanwhile is not a change of the person.
      const had = (await tx.vehicleOffice.findMany({ where: { vehicleId: input.id, base: { endedAt: null } }, select: { baseId: true }, orderBy: { baseId: "asc" } })).map((o) => o.baseId);
      const sameOffices = had.length === offices.length && offices.every((o) => had.includes(o));
      if (cur.name === name && (cur.number ?? "") === number && cur.defaultDriverId === driverId && cur.usual === usual && sameOffices && !input.photo) return done("saved");
      if (usual && !cur.usual) await notUsual(tx, by);
      if (!sameOffices) {
        await tx.vehicleOffice.deleteMany({ where: { vehicleId: input.id, baseId: { notIn: offices } } });
        await tx.vehicleOffice.createMany({ data: offices.map((baseId) => ({ vehicleId: input.id as string, baseId })), skipDuplicates: true });
      }
      await tx.vehicle.update({ where: { id: input.id }, data: { name, number: number || null, defaultDriverId: driverId, usual, ...photo, version: { increment: 1 }, updatedById: by.id } });
      await audit(tx, actorOf(by), "app", {
        action: "vehicle.update",
        entityType: "vehicle",
        entityId: input.id,
        summary: `Vehicle changed: ${name}${input.photo ? ", photo changed" : ""}`,
        before: { name: cur.name, number: cur.number, defaultDriverId: cur.defaultDriverId, usual: cur.usual, offices: had },
        after: { name, number: number || null, defaultDriverId: driverId, usual, offices },
      });
      return { ...done("saved"), old: cur.photoKey };
    });
  } catch (err) {
    if (isUnique(err)) return refuse("vehicleNameTaken", ["name"]);
    throw err;
  }
}

/** Only the photo of a vehicle goes. */
export async function dropVehiclePhoto(by: CurrentUser, id: string, version: string): Promise<ActionResult> {
  let key: string | null = null;
  const r = await prisma.$transaction(async (tx) => {
    const [cur] = await tx.$queryRaw<{ name: string; photoKey: string | null; version: number }[]>`SELECT "name", "photoKey", "version" FROM "vehicles" WHERE "id" = ${id}::uuid FOR UPDATE`;
    if (!cur) return refuse("gone");
    if (!cur.photoKey) return done("saved");
    if (String(cur.version) !== version) return refuse("stale");
    await tx.vehicle.update({ where: { id }, data: { photoKey: null, photoType: null, photoAt: null, version: { increment: 1 }, updatedById: by.id } });
    await audit(tx, actorOf(by), "app", { action: "vehicle.update", entityType: "vehicle", entityId: id, summary: `Vehicle changed: ${cur.name}, photo removed` });
    key = cur.photoKey;
    return done("saved");
  });
  if (key) await removeStoredFile(key);
  return r;
}

/** The car that was the usual one is not any more. */
async function notUsual(tx: Tx, by: CurrentUser) {
  for (const v of await tx.vehicle.findMany({ where: { usual: true }, select: { id: true, name: true } })) {
    await tx.vehicle.update({ where: { id: v.id }, data: { usual: false, version: { increment: 1 }, updatedById: by.id } });
    await audit(tx, actorOf(by), "app", { action: "vehicle.update", entityType: "vehicle", entityId: v.id, summary: `Vehicle changed: ${v.name}`, before: { usual: true }, after: { usual: false } });
  }
}

/** The only car in use is the usual one without being marked: before a second one comes, it is marked. */
async function keepUsual(tx: Tx, by: CurrentUser) {
  const cars = await tx.vehicle.findMany({ where: { active: true }, select: { id: true, name: true, usual: true } });
  if (cars.length !== 1 || cars[0].usual) return;
  await tx.vehicle.update({ where: { id: cars[0].id }, data: { usual: true, version: { increment: 1 }, updatedById: by.id } });
  await audit(tx, actorOf(by), "app", { action: "vehicle.update", entityType: "vehicle", entityId: cars[0].id, summary: `Vehicle changed: ${cars[0].name}`, before: { usual: false }, after: { usual: true } });
}

export async function switchVehicle(by: CurrentUser, id: string, active: boolean): Promise<ActionResult> {
  return prisma.$transaction(async (tx) => {
    await lockCars(tx);
    const [cur] = await tx.$queryRaw<{ name: string; active: boolean }[]>`SELECT "name", "active" FROM "vehicles" WHERE "id" = ${id}::uuid FOR UPDATE`;
    if (!cur) return refuse("gone");
    if (cur.active === active) return done(active ? "switchedOn" : "switchedOff");
    if (active) await keepUsual(tx, by);
    await tx.vehicle.update({ where: { id }, data: { active, ...(active ? {} : { usual: false }), version: { increment: 1 }, updatedById: by.id } });
    await audit(tx, actorOf(by), "app", { action: active ? "vehicle.on" : "vehicle.off", entityType: "vehicle", entityId: id, summary: `${cur.name}: ${active ? "switched on" : "switched off"}`, before: { active: cur.active }, after: { active } });
    return done(active ? "switchedOn" : "switchedOff");
  });
}
