/** What is true for every event on TixWix. The assistant answers from these, so
    each one says what the code and the database really do: change them together. */
export const platformRules: { title: string; text: string }[] = [
  {
    title: "TixWix: holding seats",
    text: "Tickets you choose are held for 10 minutes while you pay. After that they are free for others again. One booking has at most 20 tickets.",
  },
  {
    title: "TixWix: payment",
    text: "TixWix is a course project. Every payment is a demo: no real money is taken. Prices are in Bangladeshi taka (BDT). Tickets with a QR code appear on the booking's page once the payment is confirmed.",
  },
  {
    title: "TixWix: how refunds work",
    text: "The buyer asks for a refund on the booking's page, which opens from My tickets. The refund policy at the time of the purchase counts. A ticket that was checked in, canceled or passed on cannot be refunded. The tickets stop working at once, and work again only if the refund fails. A refund is processing, succeeded, failed or uncertain.",
  },
  {
    title: "TixWix: canceled or moved sessions",
    text: "When the organizer cancels a session, unused tickets qualify for the full amount paid. When a session moves to another time, the buyer either accepts the new time or declines it and gets the full amount paid for unused tickets.",
  },
  {
    title: "TixWix: passing on a ticket",
    text: "On the booking's page a ticket can be sent to somebody else's email address. The offer lasts 48 hours, but not past the start. Somebody who has an account gets a notice, on the site and by email. Somebody without an account gets nothing, so the sender shares the link. Once it is accepted the old code stops working and the other person has the ticket. Refunds still go to the buyer only.",
  },
  {
    title: "TixWix: points",
    text: "A purchase earns 1 point for every full BDT 100 paid. 1 point pays BDT 1, for at most half of a booking, and not together with a promo code. The balance expires 12 months after points were last earned or used. A refund takes back earned points and returns used ones in proportion.",
  },
  {
    title: "TixWix: complaints",
    text: "The buyer of a paid booking reports a problem on the booking's page and gets a case number. A booking has one open complaint at a time. The organizer answers first. Without an answer for 3 days, or when the answer does not help, the buyer can pass the case on to TixWix, and an administrator decides. An outcome moves no money.",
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
    text: "The QR code of a ticket lets one person in, once, for the session it was bought for. Show it on a phone or download it from the booking's page.",
  },
];
