import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/domain";
import { AppError } from "@/lib/errors";
import type { HostReport, Period, ReportRow } from "@/lib/reports";
import { checkoutResult } from "@/repositories/checkout";

export type ReportScope = Period & {
  event: string | null;
  session: string | null;
};
const values = ({ event, session, from, to }: ReportScope) => ({
  p_event: event,
  p_session: session,
  p_from: from,
  p_to: to,
});
/** The database does not have 20261226090000_host_reports.sql yet. */
function ready(error: { code: string } | null) {
  if (error?.code === "PGRST202")
    throw new AppError(
      503,
      "Reports are not ready on this site yet.",
      "REPORTS_UNAVAILABLE",
    );
}

export class ReportRepository {
  constructor(private readonly db: SupabaseClient<Database>) {}

  async report(scope: ReportScope): Promise<HostReport> {
    const response = await this.db.rpc("host_report", values(scope));
    ready(response.error);
    return checkoutResult(response);
  }
  /** 5000 rows, and one more when there is a next page. */
  async rows(scope: ReportScope, page: number): Promise<ReportRow[]> {
    const response = await this.db.rpc("host_report_rows", {
      ...values(scope),
      p_page: page,
    });
    ready(response.error);
    return checkoutResult(response);
  }
}
