"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { mutate, type ApiResult } from "@/lib/client-api";
import { withReturn } from "@/lib/return-path";

/** The last step of a registration: the code that was sent to the address. */
export function ConfirmEmail({
  email,
  next = null,
}: {
  email: string;
  next?: string | null;
}) {
  const [result, setResult] = useState<ApiResult>({});
  const [pending, setPending] = useState<"confirm" | "code" | null>(null);
  const locked = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  // The form that was here before is gone, and the focus with it.
  useEffect(() => title.current?.focus(), []);

  async function send(action: "confirm" | "code", data: object) {
    if (locked.current) return;
    locked.current = true;
    setPending(action);
    setResult({});
    try {
      const response = await mutate(`/api/auth/${action}`, { email, ...data });
      if (response.redirect) {
        window.location.assign(response.redirect);
        return;
      }
      setResult(response);
    } catch {
      setResult({
        error: "Unable to connect. Check your connection and try again.",
      });
    } finally {
      locked.current = false;
      setPending(null);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = new FormData(event.currentTarget).get("code");
    void send("confirm", { code, ...(next && { next }) });
  }
  return (
    <form
      method="post"
      onSubmit={submit}
      className="space-y-5"
      aria-busy={!!pending}
      noValidate
    >
      <div className="space-y-2">
        <h3 ref={title} tabIndex={-1} className="text-xl outline-none">
          Check your email
        </h3>
        <p className="text-muted-foreground">
          Enter the code we sent to{" "}
          <span className="break-words text-foreground">{email}</span>. Look in
          the spam folder too.
        </p>
      </div>
      <Field
        name="code"
        label="Code"
        inputMode="numeric"
        autoComplete="one-time-code"
        required
        maxLength={12}
        error={result.fields?.code}
      />
      {result.error && !result.fields && (
        <Notice tone="danger" role="alert">
          {result.error}
        </Notice>
      )}
      {result.message && <Notice role="status">{result.message}</Notice>}
      <Button type="submit" className="w-full" disabled={!!pending}>
        {pending === "confirm" ? "Checking…" : "Confirm"}
      </Button>
      <Button
        type="button"
        variant="outline"
        className="w-full"
        disabled={!!pending}
        onClick={() => void send("code", {})}
      >
        {pending === "code" ? "Sending…" : "Send a new code"}
      </Button>
      <p className="subtle text-center">
        Already have an account?{" "}
        <a className="text-link" href={withReturn("/login", next)}>
          Sign in
        </a>
      </p>
    </form>
  );
}
