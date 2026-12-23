/** What the site needs to talk to stand-in.mjs instead of a Supabase project.
    These values win over .env.local, and only work with the stand-in. */
export const standInEnv = (site, standIn) => ({
  APP_URL: site,
  NEXT_PUBLIC_SUPABASE_URL: standIn,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_standin",
  TIXWIX_DEMO_PAYMENTS: "true",
  TIXWIX_DEMO_PAYMENT_SECRET: "only-for-the-stand-in-0123456789abcdef",
  TIXWIX_PAYMENT_SERVICE_KEY: "sb_secret_standin",
  TIXWIX_WORKER_SERVICE_KEY: "sb_secret_standin",
});
