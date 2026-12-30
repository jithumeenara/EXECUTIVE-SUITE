"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { answerRide, closeRideLink, createRideLink } from "@/app/(full)/tickets/ride-actions";
import { Answer, AskForm, QuickForm } from "@/components/form";
import { WhatsAppLink } from "@/components/ui/contact";
import { Icon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { useT } from "@/i18n/client";
import type { RidePurpose } from "@/lib/ride-link";

/** Makes a link about the vehicle there and shows it once, to send by WhatsApp or to copy. */
function MakeLink({ legId, purpose, to, text, people, first }: { legId: string; purpose: RidePurpose; to: string; text: string; people: { id: string; name: string }[]; first: string }) {
  const t = useT();
  const w = t.rideLink;
  const [id] = useState(() => crypto.randomUUID());
  const [answer, run, pending] = useActionState(createRideLink, null);
  const [copied, setCopied] = useState(false);
  if (answer?.made) {
    const url = `${location.origin}${answer.made.path}`;
    return (
      <div className="link-made">
        <p role="status">
          <b>{t.organiser.ready}</b>
          <small>{purpose === "driver" ? w.driverReady : w.fillReady}</small>
        </p>
        <WhatsAppLink to={to} text={`${text}\n${url}`}>
          {t.organiser.whatsapp}
        </WhatsAppLink>
        <button type="button" className="btn-big btn-sec" onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true), () => setCopied(false))}>
          {copied ? t.prog.copied : t.prog.copy}
        </button>
        <input className="input" readOnly aria-label={t.organiser.address} value={url} onFocus={(e) => e.currentTarget.select()} />
      </div>
    );
  }
  return (
    <form action={run} className="form" aria-busy={pending || undefined}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="legId" value={legId} />
      <input type="hidden" name="purpose" value={purpose} />
      <p className="note">{purpose === "driver" ? w.driverLead : w.fillLead}</p>
      {purpose === "driver" ? (
        <label className="field">
          <span>{w.whom}</span>
          <select name="contactId" className="input" defaultValue={first} required>
            <option value="">{w.choose}</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <small className="field-hint">{people.length ? w.whomHint : w.noPhones}</small>
        </label>
      ) : null}
      <Answer state={answer?.result ?? null} />
      <button type="submit" className="btn-big btn-pri" disabled={pending}>
        {pending ? t.organiser.making : t.organiser.make}
      </button>
    </form>
  );
}

/** One row: send a link, and end the one that works. */
export function RideLinkRow({ legId, purpose, open: working, to, text, people, first }: { legId: string; purpose: RidePurpose; open: string | null; to: string; text: string; people: { id: string; name: string }[]; first: string }) {
  const w = useT().rideLink;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const label = purpose === "driver" ? w.forDriver : w.forFill;
  const close = () => {
    setOpen(false);
    // The page is read again only now, so that the new link stays to be seen until it is sent.
    router.refresh();
  };
  return (
    <div className="ride-link">
      <button type="button" className="btn-big btn-sec" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Icon name="clip" /> {label}
      </button>
      {working ? (
        <div className="tk-said">
          <small>{w.works}</small>
          <QuickForm action={closeRideLink} values={{ id: working }} className="here-btn press">
            {w.end}
          </QuickForm>
        </div>
      ) : null}
      <Sheet open={open} onClose={close} label={label}>
        {open ? (
          <>
            <h2 className="sheet-title">{label}</h2>
            <MakeLink legId={legId} purpose={purpose} to={to} text={text} people={people} first={first} />
          </>
        ) : null}
      </Sheet>
    </div>
  );
}

/** The photo of a vehicle: of a ticket's (its id) or one just sent in (the link's id). */
export function CarPhoto({ id, alt }: { id: string; alt: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- served by our own signed-in route, not optimised
  return <img src={`/api/vehicle-photo/${id}`} alt={alt} className="car-photo" loading="lazy" />;
}

/** What was sent in through the link, to take or not. */
export function RideSent({ id, version, driver, phone, vehicle, wait, photo }: { photo: boolean; id: string; version: number; driver: string; phone: string; vehicle: string; wait: string }) {
  const t = useT();
  const w = t.rideLink;
  return (
    <div className="ride-sent" role="group" aria-label={w.sentIn}>
      <p>
        <small>{w.sentIn}</small>
        <b>{driver}</b> <span>{phone}</span>
        {vehicle ? <span>{vehicle}</span> : null}
        {wait ? <span>{wait}</span> : null}
      </p>
      {photo ? <CarPhoto id={id} alt={t.people.vehiclePhoto} /> : null}
      <QuickForm action={answerRide} values={{ id, version: String(version), yes: "1" }} className="btn-big btn-pri">
        {w.take}
      </QuickForm>
      <AskForm action={answerRide} ask={w.refuseAsk} about={`${driver} · ${phone}`} values={{ id, version: String(version), yes: "0" }} className="btn-big btn-sec">
        {w.refuse}
      </AskForm>
    </div>
  );
}
