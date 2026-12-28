import { endpoint, json } from "@/controllers/http";
import { csvAnswer } from "@/lib/csv-answer";
import { AppError } from "@/lib/errors";
import { reportSchema } from "@/lib/report-schemas";
import { reportFile, reportFileName } from "@/lib/reports";
import { ReportRepository } from "@/repositories/reports";
import { requestContext } from "@/services/context";
import { reportScope, ReportService } from "@/services/reports";

async function workflow(request: Request) {
  const context = await requestContext(request);
  if (!context)
    throw new AppError(401, "Sign in to continue.", "UNAUTHENTICATED");
  const query = new URL(request.url).searchParams;
  return {
    service: new ReportService(
      new ReportRepository(context.db),
      context.viewer,
    ),
    scope: reportScope(reportSchema.parse(Object.fromEntries(query))),
  };
}

export function hostReport(request: Request) {
  return endpoint(async () => {
    const { service, scope } = await workflow(request);
    return json({ report: await service.report(scope) });
  });
}

export function hostReportFile(request: Request) {
  return endpoint(async () => {
    const { service, scope } = await workflow(request);
    return csvAnswer(
      reportFile(await service.rows(scope)),
      reportFileName(scope),
    );
  });
}
