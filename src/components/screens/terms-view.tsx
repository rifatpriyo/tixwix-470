import Link from "next/link";
import { InfoView } from "@/components/screens/info-view";
import { testMode } from "@/lib/test-mode";

export const TermsView = () => (
  <InfoView
    title="Terms"
    intro={<p>What TixWix is, and what everybody who uses it agrees to.</p>}
    parts={[
      {
        id: "test-mode",
        title: "Test mode",
        body: (
          <>
            <p className="font-medium">{testMode.site}</p>
            <p>
              Films, concerts and places on this site can be real, but a booking
              here is not a booking with them. To go to a real event, buy from
              its own organizer or venue. Payments, refunds, fees and payouts
              are only recorded: no money is transferred, in either direction.
            </p>
          </>
        ),
      },
      {
        id: "account",
        title: "Your account",
        body: (
          <p>
            You need an account to book. Use an email address that is yours,
            keep your password to yourself, and do not use the account of
            somebody else.
          </p>
        ),
      },
      {
        id: "booking",
        title: "Booking and refunds",
        body: (
          <p>
            Before you pay you see the price, the discount and the refund policy
            of the event, and you accept that policy. It stays the same for your
            booking, also when the organizer changes it later. How holding
            seats, refunds, points and complaints work is explained on the{" "}
            <Link href="/help" className="text-link">
              help page
            </Link>
            , and that belongs to these terms.
          </p>
        ),
      },
      {
        id: "organizers",
        title: "Organizers",
        body: (
          <p>
            Somebody who wants to list events applies first, and an
            administrator decides. An administrator also checks an event before
            it is published. Organizers are responsible for what they write and
            for the pictures they upload. The platform fee on their sales is
            shown under Earnings before they request a payout.
          </p>
        ),
      },
      {
        id: "fair-use",
        title: "Fair use",
        body: (
          <p>
            Write reviews, complaints and messages politely and truthfully, and
            leave other people&apos;s personal details out. Do not try to reach
            bookings, tickets or accounts that are not yours, and do not disturb
            the site for others. Administrators can hide a review and close a
            complaint.
          </p>
        ),
      },
      {
        id: "privacy",
        title: "Your data",
        body: (
          <p>
            What is stored, and who sees it, is under{" "}
            <Link href="/privacy" className="text-link">
              privacy
            </Link>
            . When these terms change, this page changes with them.
          </p>
        ),
      },
    ]}
  />
);
