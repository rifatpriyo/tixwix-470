"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useAccountRequest } from "@/components/use-account-request";
import { withReturn } from "@/lib/return-path";

/** Asks for the address, and then for the code from the email and a new password. */
export function ForgotPassword({
  configured,
  next = null,
  sentTo = "",
}: {
  configured: boolean;
  next?: string | null;
  /** Starts at the second step. Only the lab does that. */
  sentTo?: string;
}) {
  const [email, setEmail] = useState(sentTo);
  const { result, pending, send } = useAccountRequest<
    "password" | "password-code"
  >();
  const title = useRef<HTMLHeadingElement>(null);
  // The first form is gone then, and the focus with it.
  useEffect(() => {
    if (email) title.current?.focus();
  }, [email]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    if (email) {
      await send("password", { email, ...data, ...(next && { next }) });
      return;
    }
    const answer = await send("password-code", data);
    if (answer.message) setEmail(String(data.email).trim());
  }
  return (
    <form
      // Without the script the browser sends the form itself. As a POST, so that
      // nothing of it stands in the address.
      method="post"
      onSubmit={submit}
      className="space-y-5"
      aria-busy={!!pending}
      noValidate
    >
      {email ? (
        <>
          <div className="space-y-2">
            <h3 ref={title} tabIndex={-1} className="text-xl outline-none">
              Check your email
            </h3>
            <p className="text-muted-foreground">
              If <span className="break-words text-foreground">{email}</span>{" "}
              has an account, a code is on its way. Look in the spam folder too.
            </p>
          </div>
          <Field
            key="code"
            name="code"
            label="Code"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            maxLength={12}
            error={result.fields?.code}
          />
          <Field
            name="password"
            label="New password"
            type="password"
            autoComplete="new-password"
            required
            maxLength={128}
            error={result.fields?.password}
            hint="At least 8 characters. Use a unique password."
          />
        </>
      ) : (
        <Field
          key="email"
          name="email"
          label="Email address"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          error={result.fields?.email}
          hint="We send a code to this address."
        />
      )}
      {result.error && !result.fields && (
        <Notice tone="danger" role="alert">
          {result.error}
        </Notice>
      )}
      <Button
        type="submit"
        className="w-full"
        disabled={!!pending || !configured}
      >
        {email
          ? pending === "password"
            ? "Saving…"
            : "Save password"
          : pending
            ? "Sending…"
            : "Send code"}
      </Button>
      {email && (
        <>
          <Button
            type="button"
            variant="outline"
            className="w-full"
            disabled={!!pending}
            onClick={() => void send("password-code", { email })}
          >
            {pending === "password-code" ? "Sending…" : "Send a new code"}
          </Button>
          {/* The first code is announced by the heading above. */}
          <p role="status" className="subtle text-center empty:hidden">
            {result.message}
          </p>
        </>
      )}
      <p className="subtle text-center">
        <Link className="text-link" href={withReturn("/login", next)}>
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
