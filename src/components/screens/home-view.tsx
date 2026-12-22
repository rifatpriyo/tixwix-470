import Image from "next/image";
import Link from "next/link";
import { ArrowRightIcon } from "@radix-ui/react-icons";
import { EventCards } from "@/components/event-info";
import { buttonVariants } from "@/components/ui/button";
import type { EventDetail } from "@/lib/events";

export function HomeView({
  signedIn,
  events,
  failed,
}: {
  signedIn: boolean;
  events: EventDetail[];
  failed: boolean;
}) {
  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-8">
      <section className="grid items-center gap-10 py-10 md:grid-cols-[1.15fr_1fr] md:gap-14 md:py-14">
        <div>
          <h1 className="page-title text-6xl sm:text-7xl lg:text-8xl">
            Be part of
            <br />
            something live.
          </h1>
          <p className="mt-6 max-w-md text-lg text-muted-foreground">
            Your next great experience starts with a connection. Create your
            account, or bring people together as a host.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href={signedIn ? "/dashboard" : "/register"}
              className={buttonVariants({ size: "lg" })}
            >
              {signedIn ? "My account" : "Create account"}
              <ArrowRightIcon />
            </Link>
            <Link
              href="/dashboard/host-application"
              className={buttonVariants({ size: "lg", variant: "outline" })}
            >
              Become a host
            </Link>
          </div>
        </div>
        <div className="relative aspect-[4/4.4] overflow-hidden rounded-2xl bg-secondary">
          <Image
            src="/concert.png"
            alt="A concert audience gathered under teal stage lights"
            fill
            priority
            sizes="(max-width: 768px) 100vw, 480px"
            className="object-cover"
          />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-7 pt-20">
            <p className="text-2xl font-medium text-white">
              A little closer.
              <br />A lot more together.
            </p>
          </div>
        </div>
      </section>
      <section className="border-t py-12">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-3xl">Upcoming events</h2>
          <Link href="/events" className="text-link">
            Explore all events
          </Link>
        </div>
        {failed ? (
          <p role="alert">
            Events are temporarily unavailable. Please try again.
          </p>
        ) : (
          <EventCards events={events} />
        )}
      </section>
      <section className="grid gap-8 border-t py-12 md:grid-cols-[1fr_1.5fr]">
        <div>
          <h2 className="text-3xl">
            Great experiences
            <br />
            start with good hosts.
          </h2>
          <p className="mt-3 max-w-sm text-muted-foreground">
            Organizer applications are open. Tell us what you have in mind, and
            our team will review your details.
          </p>
        </div>
        <ol className="space-y-6">
          {[
            [
              "01",
              "Make yourself at home",
              "Create one account for your customer and host access.",
            ],
            [
              "02",
              "Tell us about your events",
              "Share your organizer details and the experiences you want to create.",
            ],
            [
              "03",
              "Get approved to host",
              "Track your review, read feedback, and access your host dashboard after approval.",
            ],
          ].map(([n, title, text]) => (
            <li key={n} className="flex gap-5">
              <span className="pt-1 text-sm font-medium text-primary">{n}</span>
              <div>
                <h3 className="text-xl">{title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
