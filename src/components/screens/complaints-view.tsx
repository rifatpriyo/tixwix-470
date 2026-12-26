import { AdminComplaints, HostComplaints } from "@/components/complaint-cases";
import { PageHeader } from "@/components/page-header";
import { Pages } from "@/components/pages";
import { Filters } from "@/components/review-queue";
import { EmptyState } from "@/components/ui/empty-state";
import {
  movesNoMoney,
  type AdminComplaint,
  type ComplaintList,
  type HostComplaint,
} from "@/lib/complaints";

type Paged = { page?: number; more?: boolean };

export function HostComplaintsView({
  complaints,
  page = 1,
  more = false,
}: Paged & { complaints: HostComplaint[] }) {
  return (
    <>
      <PageHeader title="Complaints">
        What customers report about their bookings for your events. The ones
        that wait for your answer come first.
      </PageHeader>
      {complaints.length ? (
        <HostComplaints complaints={complaints} />
      ) : (
        <EmptyState
          title={page > 1 ? "Nothing on this page" : "No complaints"}
          description="A customer can report a problem on the page of their booking."
        />
      )}
      <Pages
        label="Complaint pages"
        page={page}
        more={more}
        href={(to) => `/host/complaints?page=${to}`}
      />
    </>
  );
}

const lists: Record<ComplaintList, { label: string; empty: string }> = {
  waiting: { label: "To decide", empty: "Nothing is waiting" },
  closed: { label: "Closed", empty: "No case is closed yet" },
};
const href = (list: ComplaintList, page = 1) => {
  const query = new URLSearchParams({
    ...(list === "closed" && { list }),
    ...(page > 1 && { page: String(page) }),
  }).toString();
  return `/admin/complaints${query && `?${query}`}`;
};

export function AdminComplaintsView({
  complaints,
  list,
  page = 1,
  more = false,
}: Paged & { complaints: AdminComplaint[]; list: ComplaintList }) {
  return (
    <>
      <PageHeader title="Complaint cases">
        Complaints that a customer passed on to TixWix. {movesNoMoney}
      </PageHeader>
      <Filters
        label="Cases to show"
        items={(Object.keys(lists) as ComplaintList[]).map((name) => ({
          href: href(name),
          label: lists[name].label,
          current: name === list,
        }))}
      />
      <AdminComplaints key={list} complaints={complaints} />
      {!complaints.length && (
        <EmptyState
          title={page > 1 ? "Nothing on this page" : lists[list].empty}
          description="A case comes here when the customer and the organizer do not agree, or when the organizer does not answer."
        />
      )}
      <Pages
        label="Case pages"
        page={page}
        more={more}
        href={(to) => href(list, to)}
      />
    </>
  );
}
