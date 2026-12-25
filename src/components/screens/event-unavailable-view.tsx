import Link from "next/link";
import { CalendarIcon } from "@radix-ui/react-icons";
import { SwitchAccount } from "@/components/logout";
import { SignInHere } from "@/components/sign-in-here";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

/** The same for an event that does not exist, that is not published and that is
    private: it must not tell which. */
export function EventUnavailable({ email }: { email: string | null }) {
  return (
    <div className="page">
      <EmptyState
        heading="h1"
        icon={<CalendarIcon />}
        title="Event unavailable"
        description={
          <>
            This event is not published right now, or it is only for invited
            guests.{" "}
            {email ? (
              <>
                You are signed in as{" "}
                <span className="font-medium wrap-anywhere text-foreground">
                  {email}
                </span>
                . If another address of yours was invited, use that account.
              </>
            ) : (
              "If you were invited, sign in with the email address that got the invitation."
            )}
          </>
        }
      >
        {email ? <SwitchAccount /> : <SignInHere />}
        <Link
          href="/events"
          className={buttonVariants({ variant: email ? "default" : "outline" })}
        >
          Back to events
        </Link>
      </EmptyState>
    </div>
  );
}
