"use client";
import { Notice } from "@/components/ui/notice";
import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ConfirmEmail } from "@/components/confirm-email";
import { Field } from "@/components/field";
import { mutate, type ApiResult } from "@/lib/client-api";
import { withReturn } from "@/lib/return-path";

export function AuthForm({
  mode,
  configured,
  next = null,
}: {
  mode: "register" | "login";
  configured: boolean;
  /** A checked path on this site. The server checks it again. */
  next?: string | null;
}) {
  const [result, setResult] = useState<ApiResult>({});
  /** Whose address waits for its code. */
  const [unconfirmed, setUnconfirmed] = useState("");
  const [pending, setPending] = useState(false);
  const locked = useRef(false);
  const register = mode === "register";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current) return;
    locked.current = true;
    setPending(true);
    setResult({});
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const response = await mutate<{ confirm: boolean }>(
        `/api/auth/${mode}`,
        data,
      );
      if (response.redirect) {
        window.location.assign(response.redirect);
        return;
      }
      if (response.confirm || response.code === "EMAIL_NOT_CONFIRMED")
        setUnconfirmed(String(data.email).trim());
      setResult(response);
    } catch {
      setResult({
        error: "Unable to connect. Check your connection and try again.",
      });
    } finally {
      locked.current = false;
      setPending(false);
    }
  }
  if (unconfirmed) return <ConfirmEmail email={unconfirmed} next={next} />;
  return (
    <form
      // Without the script the browser sends the form itself. As a POST, so that
      // the password never stands in the address.
      method="post"
      onSubmit={submit}
      className="space-y-5"
      aria-busy={pending}
      noValidate
    >
      {next && <input type="hidden" name="next" value={next} />}
      {!configured && (
        <Notice role="status">
          Creating an account and signing in are not available yet. Please come
          back later.
        </Notice>
      )}
      {register && (
        <Field
          name="display_name"
          label="Your name"
          autoComplete="name"
          required
          maxLength={100}
          error={result.fields?.display_name}
        />
      )}
      <Field
        name="email"
        label="Email address"
        // Signing in also takes a name, which the browser's own check refuses.
        type={register ? "email" : "text"}
        inputMode="email"
        autoComplete={register ? "email" : "username"}
        autoCapitalize="none"
        spellCheck={false}
        required
        maxLength={254}
        error={result.fields?.email}
      />
      <Field
        name="password"
        label="Password"
        type="password"
        autoComplete={register ? "new-password" : "current-password"}
        required
        maxLength={128}
        error={result.fields?.password}
        hint={
          register ? "At least 8 characters. Use a unique password." : undefined
        }
      />
      {!register && (
        <p className="text-sm">
          <Link
            className="text-link"
            href={withReturn("/forgot-password", next)}
          >
            Forgot password?
          </Link>
        </p>
      )}
      {result.error && (
        <Notice tone="danger" role="alert">
          <p>{result.error}</p>
          {result.code === "EMAIL_TAKEN" && (
            <p>
              <Link className="text-link" href={withReturn("/login", next)}>
                Sign in
              </Link>{" "}
              or{" "}
              <Link
                className="text-link"
                href={withReturn("/forgot-password", next)}
              >
                choose a new password
              </Link>
            </p>
          )}
        </Notice>
      )}
      <Button
        type="submit"
        className="w-full"
        disabled={pending || !configured}
      >
        {pending
          ? register
            ? "Creating account…"
            : "Signing in…"
          : register
            ? "Create account"
            : "Sign in"}
      </Button>
      <p className="subtle text-center">
        {register ? "Already have an account? " : "New to TixWix? "}
        <Link
          className="text-link"
          href={withReturn(register ? "/login" : "/register", next)}
        >
          {register ? "Sign in" : "Create account"}
        </Link>
      </p>
    </form>
  );
}
