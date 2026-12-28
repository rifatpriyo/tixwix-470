import { ForgotPassword } from "@/components/forgot-password";
import { supabaseConfigured } from "@/lib/config";
import { returnPath } from "@/lib/return-path";
export const metadata = { title: "Forgot password" };
export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  return (
    <div className="page grid gap-10 md:grid-cols-2 md:items-start">
      <div className="max-w-md pt-3">
        <h1 className="page-title">Forgot password?</h1>
        <p className="mt-5 text-muted-foreground">
          We send a code to your email. With it you choose a new password, and
          you are signed in at once.
        </p>
      </div>
      <section className="panel w-full max-w-lg">
        <h2 className="mb-6 text-2xl">Choose a new password</h2>
        <ForgotPassword
          configured={supabaseConfigured()}
          next={returnPath((await searchParams).next)}
        />
      </section>
    </div>
  );
}
