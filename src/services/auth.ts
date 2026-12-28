import "server-only";
import type { AuthError, SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/domain";
import type { z } from "zod";
import type {
  codeSchema,
  confirmSchema,
  loginSchema,
  passwordSchema,
  registerSchema,
} from "@/lib/validation";
import { AppError } from "@/lib/errors";

export class AuthService {
  constructor(private db: SupabaseClient<Database>) {}
  async register(
    input: Omit<z.infer<typeof registerSchema>, "next">,
    origin: string,
  ) {
    const { data, error } = await this.db.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        data: { display_name: input.display_name },
        emailRedirectTo: `${origin}/auth/callback`,
      },
    });
    // With "Confirm email" on, Supabase sends nothing to an address that has an
    // account and answers with a made-up user, who has no way to sign in.
    if (
      error?.code === "user_already_exists" ||
      (!error && !data.session && data.user?.identities?.length === 0)
    )
      throw new AppError(
        409,
        "This email already has an account.",
        "EMAIL_TAKEN",
      );
    if (error) {
      if (error.status === 429)
        throw new AppError(
          429,
          "Too many attempts. Please wait before trying again.",
        );
      if (error.code === "weak_password")
        throw new AppError(
          422,
          "Choose a stronger password that meets the project's password requirements.",
        );
      throw new AppError(
        400,
        "Unable to create your account. Check your details or try signing in.",
      );
    }
    return data.session
      ? { authenticated: true, redirect: "/dashboard" }
      : {
          authenticated: false,
          confirm: true,
          message: "We sent a code to your email.",
        };
  }
  /** Ends a registration with the code from the email, and signs the person in. */
  async confirm(input: Omit<z.infer<typeof confirmSchema>, "next">) {
    await this.checkCode(input.email, input.code, "email");
    return { authenticated: true, redirect: "/dashboard" };
  }
  /** Signs the person in with the code from the email and saves the new password. */
  async changePassword(input: Omit<z.infer<typeof passwordSchema>, "next">) {
    await this.checkCode(input.email, input.code, "recovery");
    const { error } = await this.db.auth.updateUser({
      password: input.password,
    });
    // The old password again is no reason to stop somebody who has the code.
    if (error && error.code !== "same_password") {
      // The code is used up, so the next try starts with a new one.
      await this.db.auth.signOut({ scope: "local" });
      throw error.code === "weak_password"
        ? new AppError(
            422,
            "Choose a stronger password, and ask for a new code.",
          )
        : new AppError(
            503,
            "We could not save the password. Please ask for a new code.",
          );
    }
    return { authenticated: true, redirect: "/dashboard" };
  }
  private async checkCode(
    email: string,
    token: string,
    type: "email" | "recovery",
  ) {
    const { data, error } = await this.db.auth.verifyOtp({
      email,
      token,
      type,
    });
    if (error?.status === 429)
      throw new AppError(
        429,
        "Too many attempts. Please wait before trying again.",
      );
    if (error && (error.status || 500) >= 500)
      throw new AppError(
        503,
        "We could not check the code. Please try again in a moment.",
      );
    if (error || !data.session)
      throw new AppError(
        400,
        "This code is wrong or too old. Check it, or ask for a new one.",
        "WRONG_CODE",
      );
  }
  /** Never says whether the address has an account. */
  async sendCode({ email }: z.infer<typeof codeSchema>) {
    const { error } = await this.db.auth.resend({ type: "signup", email });
    return this.codeSent(error);
  }
  /** Never says whether the address has an account. */
  async sendPasswordCode({ email }: z.infer<typeof codeSchema>) {
    const { error } = await this.db.auth.resetPasswordForEmail(email);
    return this.codeSent(error);
  }
  private codeSent(error: AuthError | null) {
    if (error?.status === 429)
      throw new AppError(
        429,
        "Please wait a minute before you ask for another code.",
      );
    if (error && (error.status || 500) >= 500)
      throw new AppError(
        503,
        "We could not send the email. Please try again in a moment.",
      );
    return {
      message: "If this address needs a code, a new one is on its way.",
    };
  }
  async login(input: Omit<z.infer<typeof loginSchema>, "next">) {
    const { error } = await this.db.auth.signInWithPassword(input);
    if (error?.status === 429)
      throw new AppError(
        429,
        "Too many attempts. Please wait before trying again.",
      );
    if (error?.code === "email_not_confirmed")
      throw new AppError(
        403,
        "Confirm your email with the code we sent you.",
        "EMAIL_NOT_CONFIRMED",
      );
    if (error) throw new AppError(401, "The email or password is incorrect.");
    return { authenticated: true, redirect: "/dashboard" };
  }
  async logout() {
    const { error } = await this.db.auth.signOut({ scope: "local" });
    if (error) throw new AppError(503, "Could not sign out. Please try again.");
    return { redirect: "/login" };
  }
}
