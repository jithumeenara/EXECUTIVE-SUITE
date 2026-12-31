"use client";

import { useState } from "react";
import { ActionForm, Field, TextInput } from "@/components/form";
import { useLocale, useT } from "@/i18n/client";
import { dmy, fmt, spanText } from "@/i18n/format";
import { HONORIFICS, honorWord, ownWords } from "@/lib/honorific";
import { POSTS, asksState, isPost, suggestTermEnd, termLeft, termSpan, type Post } from "@/lib/term";
import type { MemberView } from "@/server/member";
import { saveMember } from "./actions";

/** Member and term (fund-12). The end is suggested from the post and the start; both stay editable. */
export function MemberForm({ member, today, next }: { member: MemberView | null; today: string; next: string }) {
  const t = useT();
  const w = t.member;
  const [post, setPost] = useState<Post>(member?.post ?? "MLA");
  const locale = useLocale();
  const HOW = [...HONORIFICS, "own"] as const;
  type How = (typeof HOW)[number] | "";
  const [honorific, setHonorific] = useState<How>(!member ? "" : (HONORIFICS.find((h) => h === member.honorific) ?? "own"));
  const [own, setOwn] = useState(ownWords(member?.honorific));
  // As a message will say it; the word typed, while they type.
  const called = honorific === "own" ? (locale === "ml" ? own.ml || own.en : own.en || own.ml).trim() || honorWord("sir", locale) : honorWord(honorific || "sir", locale);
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
      <Field label={w.honorific} htmlFor="honorific" hint={fmt(w.honorificHint, { word: called })}>
        <select id="honorific" name="honorific" value={honorific} aria-describedby="honorific-hint" onChange={(e) => setHonorific(HOW.find((h) => h === e.target.value) ?? "")} required>
          {/* Chosen, not guessed: a madam was a sir until somebody noticed. */}
          {member ? null : <option value="">{w.choose}</option>}
          {HOW.map((h) => (
            <option key={h} value={h}>
              {w.honorifics[h]}
            </option>
          ))}
        </select>
      </Field>
      {honorific === "own" ? (
        <div className="two">
          <Field label={w.honorificMl} htmlFor="honorificMl" hint={w.honorificMlHint}>
            <TextInput name="honorificMl" value={own.ml} onChange={(e) => setOwn({ ...own, ml: e.target.value })} lang="ml" autoComplete="off" maxLength={30} hint />
          </Field>
          <Field label={w.honorificEn} htmlFor="honorificEn" hint={w.honorificEnHint}>
            <TextInput name="honorificEn" value={own.en} onChange={(e) => setOwn({ ...own, en: e.target.value })} lang="en" autoComplete="off" maxLength={30} hint />
          </Field>
        </div>
      ) : null}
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
