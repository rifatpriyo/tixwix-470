import "server-only";
import type { Viewer } from "@/lib/domain";
import { AppError } from "@/lib/errors";
import { exportLimit, rowCount, type ReportRow } from "@/lib/reports";
import type { ReportRepository, ReportScope } from "@/repositories/reports";
import { requireRole } from "@/services/authorization";

const pageRows = 5000;

export class ReportService {
  constructor(
    private readonly repository: Pick<ReportRepository, "report" | "rows">,
    private readonly viewer: Viewer,
  ) {}

  report(scope: ReportScope) {
    requireRole(this.viewer, "host");
    return this.repository.report(scope);
  }
  /** Every row of a period, oldest first. */
  async rows(scope: ReportScope): Promise<ReportRow[]> {
    const { totals } = await this.report(scope);
    if (rowCount(totals) > exportLimit) throw tooLong();
    const rows: ReportRow[] = [];
    /** The row too many of a page, which the next page has to begin with. */
    let next: string | null = null;
    for (let page = 1; ; page++) {
      const found = await this.repository.rows(scope, page);
      if (next !== null && JSON.stringify(found[0]) !== next)
        // Something was written in the middle of the list between two pages. A
        // file that leaves out a row or repeats one must not look right.
        throw new AppError(
          503,
          "Something changed while the file was made. Try again.",
          "CHANGED",
        );
      rows.push(...found.slice(0, pageRows));
      if (found.length <= pageRows) return rows;
      if (rows.length >= exportLimit) throw tooLong();
      next = JSON.stringify(found[pageRows]);
    }
  }
}
const tooLong = () =>
  new AppError(422, "Choose a shorter period to export.", "PERIOD_TOO_LONG");
