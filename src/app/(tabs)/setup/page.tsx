import Link from "next/link";
import { redirect } from "next/navigation";
import { signedIn } from "@/components/page-boundary";
import { Arrow } from "@/components/ui/icons";
import { PageBody, PageHeader } from "@/components/ui/page";
import { fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { getMember } from "@/server/member";

// First setup (DECISIONS.md, point 5): one step after another, each can wait. Step 1 now; the
// fund steps come with phase 6.
export default signedIn(async function SetupPage() {
  if (await getMember()) redirect("/");
  const t = await getDictionary();
  const s = t.setup;
  return (
    <>
      <PageHeader title={s.title} />
      <PageBody>
        <p className="note" style={{ marginTop: 0, marginBottom: 14, fontSize: 15 }}>
          {s.lead}
        </p>
        <div className="list-box steps">
          {s.steps.map((name, i) =>
            i === 0 ? (
              <Link key={name} href="/settings/member?first=1" className="step-row is-now press">
                <span className="step-n">{i + 1}</span>
                <span>
                  {name}
                  <small>{fmt(s.step, { n: 1 })}</small>
                </span>
                <Arrow />
              </Link>
            ) : (
              <div key={name} className="step-row" aria-disabled="true">
                <span className="step-n">{i + 1}</span>
                <span>
                  {name}
                  <small>{s.later}</small>
                </span>
              </div>
            ),
          )}
        </div>
      </PageBody>
    </>
  );
});
