import "server-only";
import QRCode from "qrcode";
import { admissionLabel, ticketCode, type Ticket } from "@/lib/checkout";
import { dhakaDate, textLang } from "@/lib/events";
import { testMode } from "@/lib/test-mode";

/** Whole pixels for every module and four modules of white around them, so the
    code stays sharp at any size. */
export const ticketQr = (code: string) =>
  QRCode.toDataURL(code, { scale: 12, margin: 4, errorCorrectionLevel: "M" });

const entities: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
function escape(value: string) {
  return value.replace(/[&<>"']/g, (match) => entities[match]);
}
/** What a person wrote, marked when it is Bangla. */
const written = (value: string) =>
  `<span${textLang(value) ? ' lang="bn"' : ""}>${escape(value)}</span>`;

/** The ticket stub from the website as one file: no scripts, fonts or pictures
    from elsewhere. It is always black on white, because it gets printed. */
export async function ticketDocument(ticket: Ticket) {
  const qr = await ticketQr(ticket.code);
  const [place, kind] = ticket.is_numbered
    ? [ticket.label, ticket.category_name]
    : [ticket.category_name, `Admission ${ticket.admission_number}`];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>TixWix ticket · ${escape(ticket.event_title)} · ${escape(admissionLabel(ticket))}</title>
<style>
  :root { color-scheme: light; --line: #768a80; --action: #116957; }
  * { box-sizing: border-box; margin: 0; }
  body { padding: 2rem 1rem; background: #eef2ef; color: #192521; font: 1rem/1.5 "Geist", "Anek Bangla", "Noto Sans Bengali", system-ui, sans-serif; }
  article { max-width: 26rem; margin: 0 auto; overflow: hidden; overflow-wrap: anywhere; background: #fff; border: 1px solid var(--line); border-radius: 16px; }
  .body, .tail { padding: 1.5rem; }
  .tail { position: relative; border-top: 2px dashed var(--line); text-align: center; }
  .tail::before, .tail::after { content: ""; position: absolute; top: -12px; width: 22px; height: 22px; border: 1px solid var(--line); border-radius: 50%; background: #eef2ef; }
  .tail::before { left: -12px; }
  .tail::after { right: -12px; }
  .brand { display: flex; align-items: center; gap: .5rem; margin-bottom: 1.25rem; font-weight: 800; }
  .brand svg { width: 1.75rem; height: 1.75rem; }
  h1 { font-size: 1.5rem; line-height: 1.2; }
  .place { margin-top: 1rem; font-size: 2.25rem; font-weight: 800; line-height: 1.1; }
  dl { margin-top: 1.25rem; }
  dt { color: #52625a; font-size: .875rem; }
  dd + dt { margin-top: .5rem; }
  dd { font-weight: 600; }
  img { display: block; width: 100%; max-width: 17rem; height: auto; margin: 0 auto; background: #fff; image-rendering: pixelated; }
  code { display: block; margin-top: .5rem; font: 1rem/1.5 ui-monospace, Consolas, monospace; }
  .note { margin-top: 1rem; color: #52625a; font-size: .875rem; }
  .canceled { margin-top: 1rem; color: #ae2727; font-weight: 700; }
  @page { margin: 14mm; }
  @media print {
    body { padding: 0; background: #fff; }
    article { break-inside: avoid; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .tail::before, .tail::after { background: #fff; }
  }
</style>
</head>
<body>
<article>
  <div class="body">
    <p class="brand"><svg viewBox="0 0 32 32" aria-hidden="true"><path fill="#116957" d="M5 6h22a2 2 0 0 1 2 2v4.5a3.5 3.5 0 0 0 0 7V24a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4.5a3.5 3.5 0 0 0 0-7V8a2 2 0 0 1 2-2Z"/><path fill="#fff" d="M9 11h14v3.3h-5.2V22h-3.6v-7.7H9z"/></svg>TixWix ticket</p>
    <h1>${written(ticket.event_title)}</h1>
    <p class="place">${written(place)}</p>
    <p>${written(kind)}</p>
    <dl>
      <dt>When</dt>
      <dd>${escape(dhakaDate(ticket.starts_at))} (Asia/Dhaka)</dd>
      <dt>Where</dt>
      <dd>${written(ticket.venue_name)}</dd>
    </dl>
    ${ticket.status === "canceled" ? '<p class="canceled">This ticket is canceled.</p>' : ""}
  </div>
  <div class="tail">
    <img src="${qr}" alt="Admission QR code">
    <code>${ticketCode(ticket.code)}</code>
    <p class="note">Show this code at the door. It lets one person in, once.</p>
    <p class="note">${escape(testMode.ticket)}</p>
  </div>
</article>
</body>
</html>`;
}
