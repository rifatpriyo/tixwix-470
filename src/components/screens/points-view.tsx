import { PageHeader } from "@/components/page-header";
import { Pages } from "@/components/pages";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/notice";
import { RecordTable } from "@/components/ui/record-table";
import { bdt, dhakaDate, textLang } from "@/lib/events";
import { pointsText, type MyPoints, type PointEntry } from "@/lib/points";

const kinds: Record<PointEntry["kind"], string> = {
  earned: "Earned",
  used: "Used",
  returned: "Returned after a refund",
  taken_back: "Taken back after a refund",
  expired: "Expired",
};

export function PointsView({
  points: { rules, balance, expires_at, entries },
  page = 1,
  more = false,
}: {
  points: MyPoints;
  page?: number;
  more?: boolean;
}) {
  return (
    <>
      <PageHeader title="My points">
        You earn 1 point for every full {bdt(rules.earn_minor)} you pay. At the
        checkout, 1 point is worth {bdt(rules.value_minor)}, and points can pay
        for up to {rules.most_percent}% of a booking.
      </PageHeader>
      <section aria-labelledby="balance">
        <h2 id="balance" className="text-2xl">
          Your balance
        </h2>
        <p className="mt-1 text-4xl font-semibold tabular-nums">
          {pointsText(balance)}
        </p>
        {expires_at && (
          <p className="subtle mt-1 max-w-prose">
            {balance > 0
              ? `They expire on ${dhakaDate(expires_at)} (Asia/Dhaka), ${rules.expire_months} months after you last earned or used points. A new purchase starts that time again.`
              : `Your points expired on ${dhakaDate(expires_at)} (Asia/Dhaka), ${rules.expire_months} months after you last earned or used points.`}
          </p>
        )}
        {balance < 0 && (
          <Notice className="mt-3 max-w-prose">
            A refund took back points that you had used already. You can use
            points again when your balance is above zero.
          </Notice>
        )}
      </section>
      <section aria-labelledby="history" className="mt-12">
        <h2 id="history" className="mb-4 text-2xl">
          History
        </h2>
        {entries.length ? (
          <RecordTable
            label="History of your points"
            rows={entries}
            rowKey={({ id }) => String(id)}
            columns={[
              {
                name: "What happened",
                cell: ({ kind, event_title }) => (
                  <>
                    {kinds[kind]}
                    {event_title && (
                      <span
                        lang={textLang(event_title)}
                        className="subtle block font-normal wrap-anywhere"
                      >
                        {event_title}
                      </span>
                    )}
                  </>
                ),
              },
              {
                name: "Date (Asia/Dhaka)",
                cell: ({ created_at }) => (
                  <span className="tabular-nums">{dhakaDate(created_at)}</span>
                ),
              },
              {
                name: "Points",
                end: true,
                cell: ({ points }) =>
                  points > 0 ? `+${points}` : `−${Math.abs(points)}`,
              },
            ]}
          />
        ) : (
          <EmptyState
            className="py-8"
            heading="h3"
            title={page > 1 ? "Nothing on this page" : "No points yet"}
            description="The points of your next purchase are listed here."
          />
        )}
        <Pages
          label="Point pages"
          page={page}
          more={more}
          href={(to) => `/dashboard/points?page=${to}`}
        />
      </section>
    </>
  );
}
