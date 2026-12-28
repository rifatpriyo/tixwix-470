import { z } from "zod";

/** Where to go after signing in. lib/return-path.ts decides whether to, so a bad
    value here never stops anyone from signing in. */
const next = z.string().optional().catch(undefined);
export const email = z
  .string()
  .trim()
  .max(254)
  .email("Enter a valid email address.");
/** Somebody can sign in with a name instead of an address. This is the only place
    that says which address it stands for. Nothing else takes a name: a code or a
    new password needs a mailbox. */
const loginEmail = z
  .string()
  .trim()
  .transform((name) =>
    /^[a-z0-9._-]+$/i.test(name) ? `${name}@example.com` : name,
  )
  .pipe(email);
const newPassword = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(128, "Use no more than 128 characters.");
export const registerSchema = z
  .object({
    display_name: z
      .string()
      .trim()
      .min(2, "Enter at least 2 characters.")
      .max(100),
    email,
    password: newPassword,
    next,
  })
  .strict();
export const loginSchema = z
  .object({
    email: loginEmail,
    password: z.string().min(1, "Enter your password.").max(128),
    next,
  })
  .strict();
/** The code from the email. Supabase can be set to 6 up to 10 digits. */
const code = z
  .string()
  .transform((value) => value.replace(/\s/g, ""))
  .pipe(z.string().regex(/^\d{6,10}$/, "Enter the code from the email."));
export const confirmSchema = z
  .object({
    email,
    code,
    next,
  })
  .strict();
export const passwordSchema = confirmSchema.extend({ password: newPassword });
export const codeSchema = z.object({ email }).strict();
export const applicationSchema = z
  .object({
    organizer_name: z
      .string()
      .trim()
      .min(2, "Enter at least 2 characters.")
      .max(120, "Use no more than 120 characters."),
    contact_email: email,
    contact_phone: z
      .string()
      .trim()
      .regex(
        /^\+?[0-9 ()-]{7,25}$/,
        "Enter a valid phone number, including the country code.",
      )
      .refine((v) => {
        const n = v.replace(/\D/g, "").length;
        return n >= 7 && n <= 15;
      }, "Use 7 to 15 digits."),
    description: z
      .string()
      .trim()
      .min(30, "Tell us a little more (at least 30 characters).")
      .max(2000, "Use no more than 2,000 characters."),
  })
  .strict();
export const reviewSchema = z
  .object({
    decision: z.enum(["approved", "rejected"]),
    feedback: z.string().trim().max(2000).optional().default(""),
  })
  .strict()
  .refine((v) => v.decision !== "rejected" || v.feedback.length > 0, {
    path: ["feedback"],
    message: "Explain what the applicant needs to correct.",
  });
export const profileSchema = z
  .object({ display_name: z.string().trim().min(2).max(100) })
  .strict();
export const uuidSchema = z.uuid();
export const filterSchema = z.enum(["all", "pending", "approved", "rejected"]);
export const pageSchema = z.coerce.number().int().min(1).max(10000);
export type ApplicationInput = z.infer<typeof applicationSchema>;
export type ReviewInput = z.infer<typeof reviewSchema>;
