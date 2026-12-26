import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/notice";
import { WrittenText } from "@/components/written-text";
import type { Complaint } from "@/lib/complaints";
import { dhakaDate, textLang } from "@/lib/events";

export type Reader = "buyer" | "host" | "admin";

export function ComplaintBadge({
  one: { state, outcome },
  reader,
}: {
  one: Complaint;
  reader: Reader;
}) {
  if (state === "closed")
    return (
      <Badge variant={outcome === "accepted" ? "success" : "warning"}>
        {outcome === "accepted" ? "Accepted" : "Rejected"}
      </Badge>
    );
  if (state === "solved") return <Badge variant="success">Solved</Badge>;
  return (
    <Badge variant="outline">
      {state === "passed_on"
        ? "TixWix decides"
        : (state === "open") === (reader === "host")
          ? "Waiting for you"
          : state === "open"
            ? "Waiting for the organizer"
            : "Answered"}
    </Badge>
  );
}

/** Everything that was said about a complaint, and how it ended. */
export function ComplaintTalk({
  one,
  reader,
  buyer,
}: {
  one: Complaint;
  reader: Reader;
  /** The display name, for everybody but the buyer. */
  buyer?: string | null;
}) {
  const when = "text-sm text-muted-foreground tabular-nums";
  return (
    <>
      <ol aria-label="Messages" className="space-y-4">
        {one.messages.map(({ id, author, body, created_at }) => {
          const name =
            author === reader
              ? "You"
              : author === "host"
                ? "The organizer"
                : buyer || "The customer";
          return (
            <li key={id} className="border-l-2 border-input pl-4">
              <p className="wrap-anywhere">
                <span
                  dir="auto"
                  lang={textLang(name)}
                  className="text-sm font-semibold"
                >
                  {name}
                </span>{" "}
                <span className={when}>{dhakaDate(created_at)}</span>
              </p>
              <WrittenText className="mt-1">{body}</WrittenText>
            </li>
          );
        })}
      </ol>
      {one.passed_on_at && (
        <p className={when}>
          Passed on to TixWix {dhakaDate(one.passed_on_at)} (Asia/Dhaka)
        </p>
      )}
      {one.state === "solved" && (
        <p className={when}>
          Marked as solved {dhakaDate(one.ended_at)} (Asia/Dhaka)
        </p>
      )}
      {one.outcome && (
        <Notice tone={one.outcome === "accepted" ? "success" : "warning"}>
          <p className="font-semibold">
            TixWix {one.outcome} this complaint on {dhakaDate(one.ended_at)}
          </p>
          <WrittenText>{one.note ?? ""}</WrittenText>
        </Notice>
      )}
    </>
  );
}
