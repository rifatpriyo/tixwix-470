import { testMode } from "@/lib/test-mode";

/** What is true for every event on TixWix. The assistant answers from these and
    the page /help shows those with a question, so each one says what the site
    really does: change them together with the code. */
export const platformRules: {
  title: string;
  /** What somebody would ask, for the help page. */
  question?: string;
  text: string;
}[] = [
  {
    title: "TixWix: finding and booking",
    question: "How do I book tickets?",
    text: "Explore events lists what is on, with a search by title and filters. Open an event, choose a showtime, then your seats or the number of tickets, and go on to checkout. Booking needs an account, and looking around does not. After the payment your tickets are under My tickets.",
  },
  {
    title: "TixWix: holding seats",
    question: "How long are my seats held?",
    text: "Tickets you choose are held for 10 minutes while you pay. After that they are free for others again. One booking has at most 20 tickets.",
  },
  {
    title: "TixWix: payment",
    question: "How do I pay, and is it real?",
    text: `${testMode.site} At checkout you choose a test card, mobile wallet or bank account from a list. There is no field for a card number, PIN or password, so please never send one. Prices are in Bangladeshi taka (BDT). If a payment is refused, your tickets stay held and you can try another way to pay. Once the payment is confirmed, the booking's page has your tickets with a QR code, and a receipt.`,
  },
  {
    title: "TixWix: how refunds work",
    question: "How do I get a refund?",
    text: "The buyer asks for a refund on the booking's page, which opens from My tickets. The refund policy at the time of the purchase counts. A ticket that was checked in, canceled or passed on cannot be refunded. The tickets stop working at once, and work again only if the refund fails. The booking's page shows the steps Requested, Processing and Refunded with their times, and the refund goes back to the way it was paid. A result that is not certain is checked by a person.",
  },
  {
    title: "TixWix: promo codes",
    question: "Where do I use a promo code?",
    text: "A promo code is typed in at checkout, before the payment starts, and the new total is shown at once. One booking takes one code, and not together with points.",
  },
  {
    title: "TixWix: sold-out events and the waitlist",
    question: "What if an event is sold out?",
    text: "On the event's page you can join the waitlist for tickets that are sold out. When enough tickets come back, they are held for you for a limited time and you get a notice. Then accept and pay, or the tickets go to the next person. A place on the waitlist is not a ticket and costs nothing.",
  },
  {
    title: "TixWix: canceled or moved sessions",
    question: "What if a session is canceled or moved?",
    text: "When the organizer cancels a session, unused tickets qualify for the full amount paid. When a session moves to another time, the buyer either accepts the new time or declines it and gets the full amount paid for unused tickets.",
  },
  {
    title: "TixWix: passing on a ticket",
    question: "Can I pass a ticket on to somebody else?",
    text: "On the booking's page a ticket can be sent to somebody else's email address. The offer lasts 48 hours, but not past the start. Somebody who has an account gets a notice, on the site and by email. Somebody without an account gets nothing, so the sender shares the link. Once it is accepted the old code stops working and the other person has the ticket. Refunds still go to the buyer only.",
  },
  {
    title: "TixWix: points",
    question: "How do points work?",
    text: "A purchase earns 1 point for every full BDT 100 paid. 1 point pays BDT 1, for at most half of a booking, and not together with a promo code. The balance expires 12 months after points were last earned or used. A refund takes back earned points and returns used ones in proportion.",
  },
  {
    title: "TixWix: complaints",
    question: "What if something went wrong?",
    text: "The buyer of a paid booking reports a problem on the booking's page and gets a case number. A booking has one open complaint at a time. The organizer answers first. Without an answer for 3 days, or when the answer does not help, the buyer can pass the case on to TixWix, and an administrator decides. An outcome moves no money.",
  },
  {
    title: "TixWix: your account",
    question: "How do I sign up, and what if I forget my password?",
    text: "Create an account with your name, your email address and a password, and type in the code that comes by email. If you forget your password, choose Forgot password on the sign-in page: a code by email lets you set a new one.",
  },
  {
    title: "TixWix: organizing an event",
    question: "How can I sell tickets for my own event?",
    text: "Sign in and send a host application from your account. An administrator looks at it. Once it is approved you can write events, and an administrator checks each event before it is published.",
  },
  {
    title: "TixWix: private events",
    text: "A private event is visible only to guests with an invitation, its organizer and administrators. Only a guest who accepted the invitation can buy, up to the number of tickets in it.",
  },
  {
    title: "TixWix: whose booking you see",
    text: "Everybody sees only their own bookings, tickets, refunds and complaints. The assistant cannot look up the booking of another person, and does not say whether there is one.",
  },
  {
    title: "TixWix: at the door",
    question: "What happens at the door?",
    text: "The QR code of a ticket lets one person in, once, for the session it was bought for. Show it on a phone or download it from the booking's page.",
  },
];
