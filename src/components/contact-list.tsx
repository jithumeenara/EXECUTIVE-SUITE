import "server-only";
import { CallButton, WhatsAppButton } from "@/components/call-buttons";
import { fmt } from "@/i18n";
import { getDictionary } from "@/i18n/server";
import type { ProgrammeContactView } from "@/lib/programme-contacts";

/**
 * People to contact for a programme, each with a one-tap Call button (and WhatsApp for mobiles).
 * Only render this for people who may see the programme: the phones are already decrypted.
 */
export async function ContactList({ contacts, showNumbers = true }: { contacts: ProgrammeContactView[]; showNumbers?: boolean }) {
  const { staff: t } = await getDictionary();
  return (
    <ul className="divide-y divide-line">
      {contacts.map((c) => (
        <li key={c.id} className="py-3 first:pt-1 last:pb-0">
          <p className="break-words font-semibold">{c.name}</p>
          {c.role && <p className="break-words text-sm font-normal text-muted">{c.role}</p>}
          {showNumbers && c.phone && <p className="text-sm font-normal tabular-nums text-ink-soft">{c.phone}</p>}
          {c.phoneUnreadable && <p className="text-sm font-normal text-warning-600">{t.phoneUnreadable}</p>}
          {c.phone && (
            <div className="mt-2 flex gap-2 print:hidden">
              <CallButton phone={c.phone} label={fmt(t.callName, { name: c.name })} className="max-w-40 flex-1">
                {t.call}
              </CallButton>
              <WhatsAppButton phone={c.phone} label={fmt(t.whatsappName, { name: c.name })} className="max-w-40 flex-1" />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
