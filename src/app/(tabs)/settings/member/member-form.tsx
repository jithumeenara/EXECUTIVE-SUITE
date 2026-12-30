"use client";

import { useState } from "react";
import { ActionForm, Field, TextInput } from "@/components/form";
import { useT } from "@/i18n/client";
import { dmy, fmt, spanText } from "@/i18n/format";
import { HONORIFICS, POSTS, asksState, isHonorific, isPost, suggestTermEnd, termLeft, termSpan, type Honorific, type Post } from "@/lib/term";
import type { MemberView } from "@/server/member";
import { saveMember } from "./actions";

/** Member and term (fund-12). The end is suggested from the post and the start; both stay editable. */
export function MemberForm({ member, today, next }: { member: MemberView | null; today: string; next: string }) {
  const t = useT();
  const w = t.member;
  const [post, setPost] = useState<Post>(member?.post ?? "MLA");
  const [honorific, setHonorific] = useState<Honorific | "">(member?.honorific ?? "");
  const [from, setFrom] = useState(member?.from ?? "");
  const [to, setTo] = useState(member?.to ?? "");
  const [suggested, setSuggested] = useState(false);

  // The end follows the suggestion while nobody has typed their own end.
  function suggestFrom(p: Post, f: string) {
    const was = suggestTermEnd(post, from);
    const now = suggestTermEnd(p, f);
    if (now && (to === "" || to === was)) {
      setTo(now);
      setSuggested(true);
    }
  }

  const span = termSpan(from, to);
  const left = to ? termLeft(to, today) : null;
  const note = !span
    ? null
    : from > today
      ? fmt(w.notStarted, { length: spanText(span, t.units), date: dmy(from) })
      : left
        ? fmt(w.span, { length: spanText(span, t.units), left: spanText(left, t.units) })
        : fmt(w.over, { length: spanText(span, t.units) });

  return (
    <ActionForm action={saveMember} submit={w.save} working={w.saving} className="form-card">
      <input type="hidden" name="was" value={member?.version ?? ""} />
      <input type="hidden" name="next" value={next} />
      <Field label={w.name} htmlFor="name">
        <TextInput name="name" defaultValue={member?.name} autoComplete="off" maxLength={120} required />
      </Field>
      <Field label={w.post} htmlFor="post">
        <select
          id="post"
          name="post"
          value={post}
          onChange={(e) => {
            const p = isPost(e.target.value) ? e.target.value : "MLA";
            suggestFrom(p, from);
            setPost(p);
          }}
        >
          {POSTS.map((p) => (
            <option key={p} value={p}>
              {w.posts[p]}
            </option>
          ))}
        </select>
      </Field>
      <Field label={w.honorific} htmlFor="honorific" hint={fmt(w.honorificHint, { word: w.honorifics[honorific || "sir"] })}>
        <select id="honorific" name="honorific" value={honorific} aria-describedby="honorific-hint" onChange={(e) => setHonorific(isHonorific(e.target.value) ? e.target.value : "")} required>
          {/* Chosen, not guessed: a madam was a sir until somebody noticed. */}
          {member ? null : <option value="">{w.choose}</option>}
          {HONORIFICS.map((h) => (
            <option key={h} value={h}>
              {w.honorifics[h]}
            </option>
          ))}
        </select>
      </Field>
      <Field label={w.designation} htmlFor="designation" hint={w.designationHint}>
        <TextInput name="designation" defaultValue={member?.designation ?? ""} maxLength={120} hint />
      </Field>
      <Field label={asksState(post) ? w.state : w.constituency} htmlFor="seat">
        <TextInput name="seat" defaultValue={member?.seat} maxLength={120} required />
      </Field>
      <div className="two">
        <Field label={w.from} htmlFor="from">
          <TextInput
            name="from"
            type="date"
            value={from}
            onChange={(e) => {
              suggestFrom(post, e.target.value);
              setFrom(e.target.value);
            }}
            required
          />
        </Field>
        <Field label={w.to} htmlFor="to">
          <TextInput
            name="to"
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setSuggested(false);
            }}
            required
          />
        </Field>
      </div>
      {note || suggested ? (
        <p className="note" style={{ marginTop: -6 }} aria-live="polite">
          {note}
          {suggested ? (
            <>
              {note ? <br /> : null}
              {w.suggested}
            </>
          ) : null}
        </p>
      ) : null}
    </ActionForm>
  );
}
