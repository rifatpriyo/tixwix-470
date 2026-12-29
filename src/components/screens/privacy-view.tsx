import { InfoView } from "@/components/screens/info-view";

const list = "list-disc space-y-2 pl-5";

export const PrivacyView = () => (
  <InfoView
    title="Privacy"
    intro={<p>What TixWix stores about you, and who gets to see it.</p>}
    parts={[
      {
        id: "never",
        title: "What we never ask for",
        body: (
          <p>
            TixWix never asks for or stores card numbers, expiry dates, security
            codes, PINs, one-time codes or bank passwords. At checkout you only
            pick a test account from a list. If somebody asks you for any of
            these in the name of TixWix, do not answer.
          </p>
        ),
      },
      {
        id: "stored",
        title: "What is stored",
        body: (
          <ul className={list}>
            <li>
              Your account: your name, your email address, and your password in
              a form that nobody can read.
            </li>
            <li>
              Your bookings: tickets, prices, promo codes, points, which test
              account you picked, refunds, and when a ticket was used at the
              door.
            </li>
            <li>
              What you write: reviews, complaints, waitlist entries, and the
              email address that you pass a ticket on to.
            </li>
            <li>
              If you organize events: your application with a contact email and
              phone number, your events, the email addresses of guests you
              invite, and your payout account. Of that we keep the holder&apos;s
              name, the name of the bank or wallet, and only the last 4 digits.
            </li>
          </ul>
        ),
      },
      {
        id: "who",
        title: "Who sees it",
        body: (
          <>
            <p>
              You see your own bookings, tickets, refunds and complaints, and
              other customers do not. The organizer of an event sees its sales
              and the complaints about it with your name, but not your email
              address. Administrators see what they need to decide on
              applications, events, refunds, complaints and payouts. Your name
              can stand beside a review that you publish.
            </p>
            <p>
              Notices about your bookings also go to your email address. They
              are sent through Gmail.
            </p>
          </>
        ),
      },
      {
        id: "assistant",
        title: "The assistant",
        body: (
          <>
            <p>
              When you ask the assistant a question, TixWix sends it to another
              company, which runs the language model. With it go information
              about events, up to 8 earlier messages of the conversation and, on
              the page of a booking, the seats, amounts and state of that
              booking.
            </p>
            <p>
              Your name, your email address and your ticket codes are not sent,
              and email addresses and codes that you type are taken out. Other
              personal details that you type are sent, so please leave them out.
              The conversation stays in your browser until you start a new one,
              sign out or close the tab. TixWix does not keep it. It only
              remembers for 24 hours that you asked something, to limit how
              often.
            </p>
          </>
        ),
      },
      {
        id: "browser",
        title: "In your browser",
        body: (
          <p>
            Cookies keep you signed in and remember whether you chose the light
            or the dark design. The seats you chose and an event you are writing
            are kept in the browser until you close it. A device that checks
            tickets at the door also remembers how many it let in. There is no
            advertising and no tracking.
          </p>
        ),
      },
      {
        id: "yours",
        title: "Changing it",
        body: (
          <p>
            You can choose a new password on the sign-in page at any time. Your
            name and email address cannot be changed on the site yet, and an
            account cannot be deleted there yet.
          </p>
        ),
      },
    ]}
  />
);
