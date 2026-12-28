import Link from "next/link";
import { InfoView } from "@/components/screens/info-view";
import { platformRules } from "@/lib/platform-rules";

export const HelpView = () => (
  <InfoView
    title="Help"
    intro={<p>Answers about booking, paying, refunds, points and the door.</p>}
    parts={platformRules.flatMap(({ title, question, text }) =>
      question
        ? [
            {
              id: title.replace("TixWix: ", "").replaceAll(" ", "-"),
              title: question,
              body: <p>{text}</p>,
            },
          ]
        : [],
    )}
  >
    <h2 className="text-2xl">Is your question about a booking?</h2>
    <p className="mt-3">
      Open it from{" "}
      <Link href="/dashboard/tickets" className="text-link">
        My tickets
      </Link>
      . There you can ask for a refund, pass a ticket on or report a problem.
      The rules of the site are in the{" "}
      <Link href="/terms" className="text-link">
        terms
      </Link>
      , and what TixWix keeps about you is under{" "}
      <Link href="/privacy" className="text-link">
        privacy
      </Link>
      .
    </p>
  </InfoView>
);
