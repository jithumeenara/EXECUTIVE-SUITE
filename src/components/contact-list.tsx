import { MessageCircle, Phone } from "lucide-react";
import { buttonClass } from "@/components/ui";
import { telHref, whatsAppHref, type ProgrammeContactView } from "@/lib/programme-contacts";

/**
 * People to contact for a programme, each with a one-tap Call button (and WhatsApp for mobiles).
 * Only render this for people who may see the programme: the phones are already decrypted.
 */
export function ContactList({ contacts, showNumbers = true }: { contacts: ProgrammeContactView[]; showNumbers?: boolean }) {
  return (
    <ul className="space-y-2">
      {contacts.map((c) => {
        const wa = c.phone ? whatsAppHref(c.phone) : null;
        return (
          <li key={c.id} className="space-y-2">
            <span className="block min-w-0">
              <span className="block break-words font-semibold">{c.name}</span>
              {(c.role || (showNumbers && c.phone)) && (
                <span className="block text-sm font-normal text-muted">{[c.role, showNumbers ? c.phone : null].filter(Boolean).join(" · ")}</span>
              )}
            </span>
            {c.phoneUnreadable && <span className="block text-sm font-normal text-warning-600">Phone could not be read</span>}
            {c.phone && (
              <span className="flex gap-2 print:hidden">
                <a href={telHref(c.phone)} className={buttonClass("secondary", "sm")} aria-label={`Call ${c.name}`}>
                  <Phone className="size-4" aria-hidden="true" /> Call
                </a>
                {wa && (
                  <a href={wa} target="_blank" rel="noreferrer noopener" className={buttonClass("ghost", "sm")} aria-label={`WhatsApp ${c.name}`}>
                    <MessageCircle className="size-4" aria-hidden="true" /> WhatsApp
                  </a>
                )}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
