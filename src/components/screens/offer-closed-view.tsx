import Link from "next/link";
import { EnvelopeClosedIcon, LockClosedIcon } from "@radix-ui/react-icons";
import { SwitchAccount } from "@/components/logout";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { withReturn } from "@/lib/return-path";

/** What everybody sees who is not signed in, whatever the link says. It must not
    tell whether there is an offer. */
export function OfferSignedOut({ back }: { back: string }) {
  return (
    <div className="page">
      <EmptyState
        heading="h1"
        icon={<EnvelopeClosedIcon />}
        title="A ticket may be waiting for you"
        description={
          <>
            On TixWix, people can give a ticket for an event to somebody else.
            Sign in or create an account with the email address it was sent to,
            and you come straight back here to see it.
          </>
        }
      >
        <Link href={withReturn("/login", back)} className={buttonVariants()}>
          Sign in
        </Link>
        <Link
          href={withReturn("/register", back)}
          className={buttonVariants({ variant: "outline" })}
        >
          Create account
        </Link>
      </EmptyState>
    </div>
  );
}

/** The same for somebody else's offer and for one that does not exist. */
export function OfferMissing({ email }: { email: string }) {
  return (
    <div className="page">
      <EmptyState
        heading="h1"
        icon={<LockClosedIcon />}
        title="There is no offer here for you"
        description={
          <>
            You are signed in as{" "}
            <span className="font-medium break-words text-foreground">
              {email}
            </span>
            . An offer opens only for the email address it was sent to. If it
            went to another address of yours, sign in with that one. Otherwise,
            check the link with the person who sent it.
          </>
        }
      >
        <Link href="/dashboard" className={buttonVariants()}>
          Go to my account
        </Link>
        <SwitchAccount />
      </EmptyState>
    </div>
  );
}
