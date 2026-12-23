import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { pageContext } from "@/services/context";
import { supabaseConfigured } from "@/lib/config";
import { returnPath } from "@/lib/return-path";
export const metadata = { title: "Create account" };
export default async function Register({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const back = returnPath((await searchParams).next);
  if (await pageContext()) redirect(back ?? "/dashboard");
  return (
    <div className="page grid gap-10 md:grid-cols-2 md:items-start">
      <div className="max-w-md pt-3">
        <h1 className="page-title">New to TixWix?</h1>
        <p className="mt-5 text-muted-foreground">
          With an account you can book tickets, keep them on your phone, and
          join the waitlist when an event is full.
        </p>
        <p className="mt-3 text-muted-foreground">
          Do you organize events? Create an account first, then apply to become
          a host from your dashboard.
        </p>
      </div>
      <section className="panel w-full max-w-lg">
        <h2 className="mb-6 text-2xl">Create your account</h2>
        <AuthForm
          mode="register"
          configured={supabaseConfigured()}
          next={back}
        />
      </section>
    </div>
  );
}
