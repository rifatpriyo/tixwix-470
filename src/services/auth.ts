import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/domain";
import type { z } from "zod";
import type {
  codeSchema,
  confirmSchema,
  loginSchema,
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
          message:
            "We sent a code to your email. If you already have an account, sign in instead.",
        };
  }
  /** Ends a registration with the code from the email, and signs the person in. */
  async confirm(input: Omit<z.infer<typeof confirmSchema>, "next">) {
    const { data, error } = await this.db.auth.verifyOtp({
      email: input.email,
      token: input.code,
      type: "email",
    });
    if (error?.status === 429)
      throw new AppError(
        429,
        "Too many attempts. Please wait before trying again.",
      );
    if (error && (error.status ?? 500) >= 500)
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
    return { authenticated: true, redirect: "/dashboard" };
  }
  /** Never says whether the address has an account. */
  async sendCode({ email }: z.infer<typeof codeSchema>) {
    const { error } = await this.db.auth.resend({ type: "signup", email });
    if (error?.status === 429)
      throw new AppError(
        429,
        "Please wait a minute before you ask for another code.",
      );
    if (error && (error.status ?? 500) >= 500)
      throw new AppError(
        503,
        "We could not send the email. Please try again in a moment.",
      );
    return {
      message: "If this address still needs a code, a new one is on its way.",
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
