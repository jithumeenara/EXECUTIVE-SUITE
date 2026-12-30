import { Note, SectionTitle } from "@/components/ui/page";
import { dmy, fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { todayKey } from "@/lib/time";
import { Fold } from "../people/fold";
import { DeleteLogin, LabelPicker, PasswordForm, RightsForm, UntilForm } from "./forms";
import "@/app/people.css";

export interface LoginRow {
  id: string;
  name: string;
  username: string | null;
  alertLabel: string;
  untilDay: Date | null;
  addsPeople: boolean;
  addsLogins: boolean;
}

/** Everything about one login, on the person's page or on a page of its own. Global Admin only: the page checks. */
export async function LoginPart({ login, back = false, member = false, personUntil }: { login: LoginRow; back?: boolean; /** On the member's own page: the alerts are theirs. */ member?: boolean; /** The last day of its person; the login ends then too. */ personUntil?: string }) {
  const t = await getDictionary();
  const w = t.logins;
  const until = login.untilDay?.toISOString().slice(0, 10) ?? "";
  return (
    <>
      <SectionTitle>{w.one}</SectionTitle>
      <p className="sys-state">
        <b>{login.username}</b>
        {until ? <small>{fmt(w.untilNote, { date: dmy(until) })}</small> : null}
      </p>
      {member ? (
        <div className="people-folds">
          <Fold title={w.label}>
            <LabelPicker id={login.id} label={login.alertLabel} />
          </Fold>
        </div>
      ) : (
        <>
          <SectionTitle>{w.label}</SectionTitle>
          <Note>{w.labelNote}</Note>
          <LabelPicker id={login.id} label={login.alertLabel} />
        </>
      )}
      <div className="people-folds">
        <Fold title={w.newPassword}>
          <PasswordForm id={login.id} />
        </Fold>
        <Fold title={w.rights}>
          <RightsForm id={login.id} people={login.addsPeople} logins={login.addsLogins} />
        </Fold>
        {/* One last day for a person and their login: another one is only there from before (DECISIONS 116). */}
        {(personUntil === undefined ? !member || until : until && until !== personUntil) ? (
          <Fold title={w.temporary}>
            <UntilForm id={login.id} until={until} today={todayKey()} />
          </Fold>
        ) : null}
        <DeleteLogin id={login.id} name={login.name} back={back} />
      </div>
    </>
  );
}
