import { Notice } from "@/components/ui/notice";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { pageContext } from "@/services/context";
import { supabaseConfigured } from "@/lib/config";
import { returnPath } from "@/lib/return-path";
export const metadata = { title: "Sign in" };
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  const back = returnPath(next);
  if (await pageContext()) redirect(back ?? "/dashboard");
  return (
    <div className="page grid gap-10 md:grid-cols-2">
      <div className="max-w-md pt-3">
        <p className="mb-5 text-sm font-medium text-primary">Welcome back</p>
        <h1 className="page-title">
          Your people.
          <br />
          Your experiences.
        </h1>
        <p className="mt-5 text-muted-foreground">
          {back
            ? "Sign in and you go straight back to where you were."
            : "Sign in to manage your account, follow your host application, or review organizer submissions."}
        </p>
      </div>
      <section className="panel w-full max-w-lg">
        <h2 className="mb-6 text-2xl">Sign in to TixWix</h2>
        {error && (
          <Notice tone="danger" role="alert" className="mb-5">
            {error === "setup"
              ? "Account services need to be configured before this link can be used."
              : "This confirmation link is invalid or has expired. If you have already confirmed your email, sign in. Otherwise, ask the project administrator for a new confirmation link."}
          </Notice>
        )}
        <AuthForm mode="login" configured={supabaseConfigured()} next={back} />
      </section>
    </div>
  );
}
