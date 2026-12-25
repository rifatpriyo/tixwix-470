import { Pages } from "@/components/pages";
import { KnowsOwnReview, ReportReview } from "@/components/report-review";
import { Stars } from "@/components/stars";
import { WrittenText } from "@/components/written-text";
import { textLang } from "@/lib/events";
import {
  authorName,
  averageText,
  oneDecimal,
  peopleCount,
  reviewMonth,
  reviewsOnPage,
  starCount,
  type EventRatings,
  type PublicReview,
} from "@/lib/ratings";

/** One short line beside the organizer's name. */
export function OrganizerAverage({ ratings }: { ratings: EventRatings }) {
  const words = averageText(ratings.organizer, "reviews");
  return (
    words && (
      <a
        href="#reviews"
        className="text-link inline-flex min-h-9 items-center text-sm tabular-nums"
      >
        {words}
      </a>
    )
  );
}

/** How many gave 5, 4, 3, 2 and 1 stars. The numbers are there in words, and the
    bars only repeat them. */
function Spread({ count, spread }: EventRatings) {
  return (
    <ul className="grid gap-1.5 text-sm">
      {[...spread.entries()].reverse().map(([place, people]) => (
        <li
          key={place}
          className="grid grid-cols-[3.5rem_1fr_6rem] items-center gap-3 tabular-nums"
        >
          <span>{starCount(place + 1)}</span>
          <span
            aria-hidden
            className="h-2 overflow-hidden rounded-full bg-muted"
          >
            <span
              className="block h-full rounded-full bg-chart"
              style={{ width: `${(people / count) * 100}%` }}
            />
          </span>
          <span>{peopleCount(people)}</span>
        </li>
      ))}
    </ul>
  );
}

function Review({ review }: { review: PublicReview }) {
  const name = authorName(review.name);
  return (
    <li className="grid gap-2 py-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Stars value={review.stars} />
        <h3
          dir="auto"
          lang={textLang(name)}
          className="min-w-0 font-sans text-base font-semibold wrap-anywhere"
        >
          {name}
        </h3>
        <p className="subtle">
          {reviewMonth(review.created_at)}
          {review.edited && " · Edited"}
        </p>
      </div>
      {review.body && <WrittenText>{review.body}</WrittenText>}
      <ReportReview id={review.id} name={name} />
    </li>
  );
}

/** What people who were there say, on the event's page. Nothing at all when
    neither the event nor its organizer has a review. */
export function EventReviews({
  event,
  ratings,
  organizer,
  page = 1,
  href,
}: {
  /** Its id. */
  event: string;
  ratings: EventRatings;
  organizer: string;
  page?: number;
  href: (page: number) => string;
}) {
  const { count, average, reviews } = ratings;
  if (!count && !ratings.organizer.count) return null;
  const all = averageText(ratings.organizer, "reviews");
  return (
    <section
      id="reviews"
      aria-labelledby="reviews-title"
      className="@container scroll-mt-6 border-t pt-10"
    >
      <h2 id="reviews-title" className="text-3xl">
        Reviews
      </h2>
      {average !== null && count > 0 ? (
        <>
          <p className="subtle mt-1">From people who were there</p>
          <div className="mt-6 grid gap-x-14 gap-y-10 @3xl:grid-cols-[18rem_1fr]">
            <div className="space-y-5 self-start">
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-5xl font-semibold tabular-nums">
                  {oneDecimal(average)}
                </span>
                <span>
                  <Stars value={average} label={null} />
                  <span className="block text-sm">
                    out of 5 from {peopleCount(count)}
                  </span>
                </span>
              </p>
              <Spread {...ratings} />
              {ratings.organizer.count > count && (
                <p className="subtle wrap-anywhere">
                  All events by{" "}
                  <span lang={textLang(organizer)}>{organizer}</span>: {all}
                </p>
              )}
            </div>
            <div className="min-w-0">
              {reviews.length ? (
                <KnowsOwnReview event={event}>
                  <ul className="divide-y border-y">
                    {reviews.slice(0, reviewsOnPage).map((review) => (
                      <Review key={review.id} review={review} />
                    ))}
                  </ul>
                </KnowsOwnReview>
              ) : (
                <p className="border-y py-5">There are no more reviews.</p>
              )}
              <Pages
                label="Review pages"
                page={page}
                more={reviews.length > reviewsOnPage}
                href={href}
              />
            </div>
          </div>
        </>
      ) : (
        <p className="mt-3 max-w-prose wrap-anywhere">
          Nobody has reviewed this event yet. Other events by{" "}
          <span lang={textLang(organizer)}>{organizer}</span>: {all}, by people
          who were there.
        </p>
      )}
    </section>
  );
}
