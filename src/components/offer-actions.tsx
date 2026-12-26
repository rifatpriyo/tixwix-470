import { ShareButton } from "@/components/share-button";
import { Button } from "@/components/ui/button";
import { dhakaDate } from "@/lib/events";

/** What the sender has to know and do while a ticket waits for an answer. */
export function WaitingNote({ expires_at }: { expires_at: string }) {
  return (
    <>
      <p>
        They can accept it until{" "}
        <span className="tabular-nums">
          {dhakaDate(expires_at)} (Asia/Dhaka)
        </span>
        . Your code works until they do.
      </p>
      <p className="font-medium">
        TixWix can only tell somebody who has an account, so send them the link
        yourself. Only an account with this address can open it.
      </p>
    </>
  );
}

/** What can be done while a ticket waits for an answer. */
export function OfferActions({
  offer,
  event_title,
  suffix = "",
  busy,
  onTakeBack,
}: {
  offer: { id: string };
  event_title: string;
  /** Tells the buttons of one card from those of the next. */
  suffix?: string;
  busy: boolean;
  onTakeBack: () => void;
}) {
  return (
    <div className="grid w-full min-w-0 gap-3">
      <ShareButton
        size="default"
        // Without other cards around it, it is what has to be done next.
        variant={suffix ? "outline" : "default"}
        className="flex min-w-0 flex-col items-stretch gap-0 text-center [&>[role=status]:not(:empty)]:mt-2"
        title={`A ticket for ${event_title}`}
        text={`I want to give you a ticket for ${event_title}. Sign in to TixWix with the address I sent it to, and accept it.`}
        path={`/transfers/${offer.id}`}
        aria-label={suffix ? `Share link${suffix}` : undefined}
      >
        Share link
      </ShareButton>
      <Button
        variant="outline"
        className="needs-script"
        disabled={busy}
        aria-label={suffix ? `Take offer back${suffix}` : undefined}
        onClick={onTakeBack}
      >
        Take offer back
      </Button>
    </div>
  );
}
