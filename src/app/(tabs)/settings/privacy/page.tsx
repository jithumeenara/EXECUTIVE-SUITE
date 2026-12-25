import { io } from "next/cache";
import { signedIn } from "@/components/page-boundary";
import "@/app/system.css";
import { BackLink, Note, PageBody, PageHeader, SectionTitle } from "@/components/ui/page";
import { getDictionary } from "@/i18n/server";
import { CONTACT, MONTHS, privacySetting } from "@/server/privacy";
import { ContactForm, FindForm, MonthsForm } from "./forms";

// Personal data (REBUILD.md 15a), Global Admin only: who answers for it, when phone numbers go,
// everything kept about one person, and what to do after a leak.
export default signedIn(async function PrivacyPage() {
  await io();
  const [t, contact, months] = await Promise.all([getDictionary(), privacySetting(CONTACT), privacySetting(MONTHS)]);
  const w = t.privacy;
  return (
    <>
      <PageHeader title={w.title} leading={<BackLink href="/settings?tab=admin" label={t.common.back} />} />
      <PageBody>
        <Note>{t.settings.gaNote}</Note>

        <SectionTitle icon="phone">{w.monthsTitle}</SectionTitle>
        <MonthsForm key={`m${months}`} value={months} />

        <SectionTitle icon="people">{w.findTitle}</SectionTitle>
        <Note>{w.findNote}</Note>
        <FindForm />

        <SectionTitle icon="profile">{w.contactTitle}</SectionTitle>
        <ContactForm key={`c${contact}`} value={contact} />

        <SectionTitle icon="shield">{w.leakTitle}</SectionTitle>
        <ol className="leak-steps">
          {w.leakSteps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        <Note>{w.leakNote}</Note>
      </PageBody>
    </>
  );
}, "system");
