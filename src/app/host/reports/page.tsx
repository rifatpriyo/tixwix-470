import { notFound } from "next/navigation";
import { ReportsNotReady, ReportView } from "@/components/screens/report-view";
import { dhakaCalendarDay } from "@/lib/catalogue";
import { AppError } from "@/lib/errors";
import { readReportAddress } from "@/lib/report-schemas";
import { reportHref } from "@/lib/reports";
import { ReportRepository } from "@/repositories/reports";
import { protectedPage } from "@/services/context";
import { reportScope, ReportService } from "@/services/reports";

export const metadata = { title: "Reports" };

const missing = (error: unknown) =>
  error instanceof AppError && error.status === 404;

// There is no loading.tsx above this page: it works without JavaScript, and an
// event that is not theirs answers 404.
export default async function HostReports({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const address = readReportAddress(await searchParams);
  // A bookmark still leads here when somebody has to sign in first.
  const { viewer, db } = await protectedPage(
    "host",
    reportHref(address?.query ?? {}),
  );
  if (!address) notFound();
  // eslint-disable-next-line react-hooks/purity -- rendered once, on the server.
  const now = Date.now();
  const scope = reportScope(address.query, now);
  const service = new ReportService(new ReportRepository(db), viewer);
  const report = await service
    .report(scope)
    .catch((error: unknown) => {
      // Without JavaScript the form sends the session of the event before. That
      // means the whole new event. It is still a 404 when the event is not theirs.
      if (scope.session && missing(error))
        return service.report({ ...scope, session: null });
      throw error;
    })
    .catch((error: unknown) => {
      if (missing(error)) notFound();
      if (error instanceof AppError && error.code === "REPORTS_UNAVAILABLE")
        return null;
      throw error;
    });
  if (!report) return <ReportsNotReady />;
  return (
    <ReportView
      report={report}
      today={dhakaCalendarDay(now)}
      corrected={address.corrected}
    />
  );
}
