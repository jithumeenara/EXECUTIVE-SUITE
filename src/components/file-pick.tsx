"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import { useInvalid } from "@/components/form";
import { Icon, IconTile } from "@/components/ui/icons";
import { useT } from "@/i18n/client";
import { refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { ATTACHMENT_MAX_BYTES, formatBytes } from "@/lib/attachment-rules";
import { shouldShrink, shrinkPhoto } from "@/lib/shrink-photo";

type Action = (state: ActionState, form: FormData) => Promise<ActionResult>;

/**
 * A form whose "file" is made ready in the browser first: a big phone photo (or HEIC) is made
 * smaller, and too big is said here, because past the server's body limit there would be no answer.
 */
export const withFile =
  (action: Action): Action =>
  async (state, form) => {
    let f = form.get("file");
    if (f instanceof File && shouldShrink(f.type, f.size, ATTACHMENT_MAX_BYTES)) {
      const small = await shrinkPhoto(f);
      if (small) {
        form.set("file", small);
        f = small;
      }
    }
    if (f instanceof File && f.size > ATTACHMENT_MAX_BYTES) return refuse("fileTooBig", ["file"]);
    return action(state, form);
  };

/**
 * One file to attach: a box to tap (or to drop a file on), a camera button on phones, and then a
 * card with the picture, the name and the size, to change or take away before saving. The real
 * input stays in the form, only hidden from sight, so the keyboard and screen readers use it.
 */
export function FilePick({ prompt, accept, required, describedBy }: { prompt: string; accept: string; required?: boolean; describedBy?: string }) {
  const t = useT();
  const w = t.filePick;
  const bad = useInvalid("file");
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [say, setSay] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const photos = accept.includes("image/");
  const pdf = accept.includes("application/pdf");

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const clear = () => {
    if (input.current) input.current.value = "";
    setFile(null);
    setPreview(null);
  };
  const take = (f: File | undefined) => {
    setSay(null);
    if (!f) return clear();
    const picture = f.type.startsWith("image/");
    // A picture is made smaller when it is sent; a PDF cannot be.
    const refused = !(picture ? photos : pdf && f.type === "application/pdf") ? (pdf ? t.refusals.fileType : t.refusals.photoOnly) : !picture && f.size > ATTACHMENT_MAX_BYTES ? t.refusals.fileTooBig : null;
    if (refused) {
      clear();
      return setSay(refused);
    }
    setFile(f);
    setPreview(picture ? URL.createObjectURL(f) : null);
  };
  const open = (camera: boolean) => {
    const el = input.current;
    if (!el) return;
    if (camera) el.setAttribute("capture", "environment");
    else el.removeAttribute("capture");
    el.accept = camera ? "image/*" : accept;
    el.click();
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files[0];
    if (!f || !input.current) return;
    const box = new DataTransfer();
    box.items.add(f);
    input.current.files = box.files;
    take(f);
  };

  return (
    <div
      className="fp"
      data-over={over || undefined}
      data-bad={bad || say ? true : undefined}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
    >
      <input
        ref={input}
        id="file"
        name="file"
        type="file"
        className="sr-only"
        accept={accept}
        required={required}
        aria-invalid={bad || undefined}
        aria-describedby={describedBy}
        onChange={(e) => take(e.currentTarget.files?.[0])}
      />
      {file ? (
        <div className="fp-card">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- a picture still in this browser only
            <img src={preview} alt="" className="fp-thumb" />
          ) : (
            <IconTile name="file" tone="red" />
          )}
          <span role="status">
            <b>{file.name}</b>
            <small>
              {formatBytes(file.size)} · {w.ready}
            </small>
          </span>
          <button type="button" className="icon-btn press" aria-label={w.change} title={w.change} onClick={() => open(false)}>
            <Icon name="edit" />
          </button>
          <button
            type="button"
            className="icon-btn is-remove press"
            aria-label={w.remove}
            title={w.remove}
            onClick={() => {
              setSay(null);
              clear();
            }}
          >
            <Icon name="remove" />
          </button>
        </div>
      ) : (
        <div className="fp-row">
          <button type="button" className="fp-zone press" onClick={() => open(false)}>
            <IconTile name="clip" tone="blue" />
            <span>
              <b>{prompt}</b>
              <small>{pdf ? (photos ? w.pdfOrPhoto : w.pdfOnly) : w.photoOnly}</small>
            </span>
          </button>
          {photos ? (
            <button type="button" className="fp-cam press" onClick={() => open(true)}>
              <Icon name="camera" />
              <small>{w.camera}</small>
            </button>
          ) : null}
        </div>
      )}
      {say ? (
        <small className="field-hint is-bad" role="alert">
          {say}
        </small>
      ) : null}
    </div>
  );
}
