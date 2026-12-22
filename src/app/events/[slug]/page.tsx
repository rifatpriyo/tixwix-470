import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { EventView } from "@/components/screens/event-view";
import { supabaseConfigured } from "@/lib/config";
import { dhakaDay, dhakaTime } from "@/lib/events";
import { publicEvents } from "@/services/events";
export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ session?: string | string[] }>;
};
/** Published events only. The page and its metadata share one query. */
const load = cache(async (slug: string) => {
  if (!supabaseConfigured()) return null;
  const events = publicEvents();
  const event = await events.find(slug, true);
  return (
    event && {
      event,
      seated: (await events.seated([event.id])).has(event.id),
      now: Date.now(),
    }
  );
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await load((await params).slug);
  if (!found) return { title: "Event unavailable", robots: { index: false } };
  const { event } = found;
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
  const { session } = await searchParams;
  return <EventView {...found} session={[session].flat()[0]} />;
}
