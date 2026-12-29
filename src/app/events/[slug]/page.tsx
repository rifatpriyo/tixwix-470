import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import { AssistantPlace } from "@/components/assistant-place";
import { EventReviews, OrganizerAverage } from "@/components/event-reviews";
import { EventView } from "@/components/screens/event-view";
import { pageSchema } from "@/lib/checkout";
import { supabaseConfigured } from "@/lib/config";
import { dhakaDay, dhakaTime } from "@/lib/events";
import { soon } from "@/lib/soon";
import { GuestRepository } from "@/repositories/guests";
import { showsAssistant } from "@/services/assistant";
import { pageContext } from "@/services/context";
import { publicRatings } from "@/services/ratings";
import { visibleEvent } from "@/services/visible-event";
export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<"session" | "reviews", string | string[]>>;
};
/** Published events only, and a private one only for who may see it. The page
    and its metadata share one query. */
const load = cache(async (slug: string) =>
  supabaseConfigured() ? visibleEvent(slug, pageContext) : null,
);
type Found = NonNullable<Awaited<ReturnType<typeof load>>>;
const seating = async ({ event, repository }: Found) => ({
  seated: (await repository.seated([event.id])).has(event.id),
  now: Date.now(),
  guest:
    event.visibility === "private"
      ? await new GuestRepository(repository.db).own(event.id)
      : undefined,
});

/** The reviews of one page. They are asked for beside the seating, and the page
    waits for them only this long: then they come later, on their own. Somebody
    who asked for a page of them has come for them, so there it waits. */
const patience = 250;
async function readReviews(
  { event, repository }: Found,
  page: number,
  asked: boolean,
) {
  // The page is about tickets. It opens when the reviews cannot be read.
  const ratings = soon(
    publicRatings(event.id, page, repository.db),
    10_000,
  ).then(
    (found) => found?.value ?? null,
    () => null,
  );
  const early = asked
    ? { value: await ratings }
    : await soon(ratings, patience);
  return { ratings, early };
}
type Reviews = Awaited<ReturnType<typeof readReviews>>;
async function Late({
  ratings,
  children,
}: {
  ratings: Reviews["ratings"];
  children: (
    ratings: NonNullable<Awaited<Reviews["ratings"]>>,
  ) => React.ReactNode;
}) {
  const found = await ratings;
  return found && children(found);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const event = (await load((await params).slug))?.event;
  if (!event) return { title: "Event unavailable", robots: { index: false } };
  if (event.visibility === "private")
    return { title: event.title, robots: { index: false } };
  const about = event.description.replace(/\s+/g, " ").trim();
  const facts = [
    event.next_session &&
      `${dhakaDay(event.next_session)}, ${dhakaTime(event.next_session)}`,
    event.venue && `${event.venue.name}, ${event.venue.city}`,
  ].filter(Boolean);
  const description = [
    facts.length && `${facts.join(". ")}.`,
    about.length > 160 ? `${about.slice(0, 159).trimEnd()}…` : about,
  ]
    .filter(Boolean)
    .join(" ");
  const path = `/events/${event.slug}`;
  return {
    title: event.title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      siteName: "TixWix",
      title: event.title,
      description,
      url: path,
    },
    twitter: { card: "summary_large_image" },
  };
}

export default async function EventPage({ params, searchParams }: Props) {
  const found = await load((await params).slug);
  if (!found) notFound();
  const { event } = found;
  const query = await searchParams;
  const [session, asked] = [query.session, query.reviews].map(
    (value) => [value].flat()[0],
  );
  const page = pageSchema.catch(1).parse(asked);
  const [seats, { ratings, early }, assistant] = await Promise.all([
    seating(found),
    readReviews(found, page, asked !== undefined),
    showsAssistant(found.repository.db),
  ]);
  const pageOf = (to: number) =>
    `/events/${event.slug}?${new URLSearchParams({
      ...(session && { session }),
      reviews: String(to),
    })}#reviews`;
  /** In the page when they are here, and otherwise in their own time. */
  const show = (
    children: React.ComponentProps<typeof Late>["children"],
    without?: React.ReactNode,
  ) =>
    early ? (
      early.value && children(early.value)
    ) : (
      <Suspense fallback={without}>
        <Late ratings={ratings}>{children}</Late>
      </Suspense>
    );
  return (
    <EventView
      event={event}
      {...seats}
      session={session}
      organizerAverage={show((found) => (
        <OrganizerAverage ratings={found} />
      ))}
      assistant={
        assistant && <AssistantPlace slug={event.slug} title={event.title} />
      }
      reviews={show(
        (found) => (
          <EventReviews
            event={event.id}
            ratings={found}
            organizer={event.organizer_name}
            page={page}
            href={pageOf}
          />
        ),
        // What comes late is put in place by a script.
        <noscript>
          <a href={pageOf(1)} className="text-link">
            Read the reviews
          </a>
        </noscript>,
      )}
    />
  );
}
