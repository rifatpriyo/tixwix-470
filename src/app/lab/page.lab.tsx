import Link from "next/link";
import { labEvents } from "./fixtures";
import { Gallery } from "./gallery";
import { LabFrame } from "./lab-frame";
import { screens } from "./screens";
import { EventCards } from "@/components/event-info";

// No layout file here: Next's generated types for a development-only layout
// would stop a production build on the same machine.
export const metadata = { title: "Design lab" };
export default function Lab() {
  return (
    <LabFrame>
      <div className="page space-y-14">
        <header>
          <h1 className="page-title">Design lab</h1>
          <p className="mt-3 max-w-2xl text-muted-foreground">
            Every component and screen, drawn from fixtures. It exists only on
            the development server and never sends a request to the API.
          </p>
        </header>
        <section aria-labelledby="screens">
          <h2 id="screens" className="mb-4 text-3xl">
            Screens
          </h2>
          <ul className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(screens).map(([name, { title }]) => (
              <li key={name}>
                <Link
                  href={`/lab/${name}`}
                  className="flex min-h-11 items-center border-b text-sm hover:text-primary"
                >
                  {title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <Gallery />
        <section aria-labelledby="events">
          <h2 id="events" className="mb-4 text-3xl">
            Event cards
          </h2>
          <EventCards events={labEvents().slice(0, 6)} />
        </section>
      </div>
    </LabFrame>
  );
}
