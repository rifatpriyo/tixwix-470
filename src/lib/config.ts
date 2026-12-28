import { AppError } from "@/lib/errors";

export function supabaseConfigured() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return !!(
    url &&
    key &&
    !url.includes("your-project") &&
    !key.includes("your-publishable")
  );
}
export function supabaseConfig() {
  if (!supabaseConfigured())
    throw new AppError(
      503,
      "This site is not set up yet. Please try again after setup.",
      "SETUP_REQUIRED",
    );
  return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL!,
    key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  };
}
export function appOrigin(requestUrl?: string) {
  // On Vercel, VERCEL_URL is the address of one deployment. Visitors of the
  // published site use the project's own address, and a request from any other
  // is refused.
  const host =
    (process.env.VERCEL_ENV === "production" &&
      process.env.VERCEL_PROJECT_PRODUCTION_URL) ||
    process.env.VERCEL_URL;
  const value = process.env.APP_URL || (host ? `https://${host}` : requestUrl);
  if (!value) throw new Error("APP_URL is required.");
  return new URL(value).origin;
}
