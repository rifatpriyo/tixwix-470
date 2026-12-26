"use client";

import { useState, type FormEvent } from "react";
import { described, FieldHelp } from "@/components/field";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/** A form around one text, which has to have words in it. The buttons are its
    children; the one that was pressed is given back with the text. */
export function WordsForm({
  id,
  label,
  missing,
  most,
  hint,
  error,
  busy,
  before,
  initial,
  children,
  onSend,
}: {
  id: string;
  label: string;
  /** What to say when there are no words. */
  missing: string;
  most: number;
  hint?: string;
  error?: string[];
  busy: boolean;
  before?: React.ReactNode;
  /** What stands there to begin with. */
  initial?: string;
  children: React.ReactNode;
  onSend: (words: string, form: FormData) => void;
}) {
  const [empty, setEmpty] = useState(false);
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { submitter } = event.nativeEvent as SubmitEvent;
    const form = new FormData(event.currentTarget, submitter);
    const words = String(form.get("words")).trim();
    setEmpty(!words);
    if (words) return onSend(words, form);
    (
      event.currentTarget.elements.namedItem("words") as HTMLTextAreaElement
    ).focus();
  }
  const problems = empty ? [missing] : error;
  return (
    // A post, so that words sent before the script is there are not put in the
    // address.
    <form noValidate method="post" onSubmit={send}>
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        {before}
        <div className="space-y-2">
          <Label htmlFor={id}>{label}</Label>
          <Textarea
            id={id}
            name="words"
            rows={3}
            dir="auto"
            maxLength={most}
            defaultValue={initial}
            {...described(id, problems, hint)}
          />
          <FieldHelp id={id} error={problems} hint={hint} />
        </div>
        <div className="flex flex-wrap items-center gap-3">{children}</div>
      </fieldset>
    </form>
  );
}
