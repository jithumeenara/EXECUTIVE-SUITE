"use client";

import { useState, useSyncExternalStore } from "react";
import { endDevice, endOtherDevices } from "@/app/(tabs)/settings/security/actions";
import { QuickForm } from "@/components/form";
import { IconTile } from "@/components/ui/icons";
import { Popup } from "@/components/ui/popup";
import { useT } from "@/i18n/client";
import { dmy, fmt } from "@/i18n/format";
import { JUST_IN } from "@/lib/just-in";

const still = () => () => {};
const justIn = () => {
  try {
    return sessionStorage.getItem(JUST_IN) !== null;
  } catch {
    return false;
  }
};

/** Right after signing in: this login is open somewhere else too (owner, 30 Dec 2026). Once for each sign-in. */
export function OtherDevices({ list }: { list: { id: string; label: string; last: string }[] }) {
  const t = useT();
  const w = t.safety;
  const asked = useSyncExternalStore(still, justIn, () => false);
  const [seen, setSeen] = useState(false);
  const close = () => {
    try {
      sessionStorage.removeItem(JUST_IN);
    } catch {
      // Not kept in this browser: closed for this page.
    }
    setSeen(true);
  };
  const title = list.length === 1 ? w.devicesOne : fmt(w.devicesMany, { n: list.length });
  return (
    <Popup open={asked && !seen} onClose={close} label={title}>
      <IconTile name="device" tone="yellow" />
      <h2 className="popup-ask">{title}</h2>
      <p className="note">{w.devicesNote}</p>
      <ul className="sys-usage popup-devices">
        {list.map((d) => (
          <li key={d.id} className="tg-browser">
            <span>
              <b>{d.label}</b>
              <small>{fmt(t.security.lastUsed, { date: dmy(d.last) })}</small>
            </span>
            <QuickForm action={endDevice} values={{ id: d.id }} className="tg-off press" label={`${t.security.signOut}: ${d.label}`}>
              {t.security.signOut}
            </QuickForm>
          </li>
        ))}
      </ul>
      <div className="popup-btns">
        <QuickForm action={endOtherDevices} values={{}} className="btn-big btn-pri">
          {w.devicesOut}
        </QuickForm>
        <button type="button" className="btn-big btn-sec" data-first onClick={close}>
          {w.devicesMine}
        </button>
      </div>
    </Popup>
  );
}
