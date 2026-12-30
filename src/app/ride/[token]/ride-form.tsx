"use client";

import { ActionForm, Field, TextInput } from "@/components/form";
import { useT } from "@/i18n/client";
import { FilePick, withFile } from "@/components/file-pick";
import { sendRideDetails } from "./actions";

const send = withFile(sendRideDetails);

/** The driver and the vehicle, as who arranges it writes them. */
export function RideForm({ token }: { token: string }) {
  const w = useT().ridePage;
  return (
    <ActionForm action={send} submit={w.send} working={w.sending} keep className="prog-form">
      <input type="hidden" name="token" value={token} />
      <Field label={w.driver} htmlFor="driver">
        <TextInput name="driver" autoComplete="off" maxLength={120} required />
      </Field>
      <Field label={w.phone} htmlFor="phone">
        <TextInput name="phone" type="tel" inputMode="tel" autoComplete="off" maxLength={40} required />
      </Field>
      <Field label={w.vehicle} htmlFor="vehicle">
        <TextInput name="vehicle" autoComplete="off" maxLength={80} />
      </Field>
      <Field label={w.photo} htmlFor="file">
        <FilePick prompt={w.photoAdd} accept="image/jpeg,image/png,image/webp" />
      </Field>
      <Field label={w.waitAsk} hint={w.waitHint} htmlFor="wait">
        <TextInput name="wait" autoComplete="off" maxLength={160} hint />
      </Field>
    </ActionForm>
  );
}
