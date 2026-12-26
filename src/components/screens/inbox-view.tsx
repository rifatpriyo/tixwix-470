import { BellIcon } from "@radix-ui/react-icons";
import { NotificationCard } from "@/components/notification-card";
import { PageHeader } from "@/components/page-header";
import { Pages } from "@/components/pages";
import { EmptyState } from "@/components/ui/empty-state";
import type { Notice } from "@/lib/post-purchase";

export function InboxView({
  notices,
  emails = false,
  page = 1,
  more = false,
}: {
  notices: Notice[];
  /** Whether this site sends them by email as well. */
  emails?: boolean;
  page?: number;
  more?: boolean;
}) {
  return (
    <div className="max-w-4xl">
      <PageHeader title="Notifications">
        {emails && "Notices also go to your account’s email address."}
      </PageHeader>
      {notices.length ? (
        <div className="divide-y border-y">
          {notices.map((notice) => (
            <NotificationCard key={notice.id} notice={notice} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<BellIcon />}
          title={page > 1 ? "Nothing on this page" : "No notifications yet"}
          description="News about your bookings, refunds and waitlists arrives here."
        />
      )}
      <Pages
        label="Notification pages"
        page={page}
        more={more}
        href={(to) => `?page=${to}`}
      />
    </div>
  );
}
