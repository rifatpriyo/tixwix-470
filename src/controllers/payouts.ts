import { endpoint, body, json, mutationGuard } from "@/controllers/http";
import { idSchema, pageSchema, pageSize } from "@/lib/checkout";
import { csvAnswer } from "@/lib/csv-answer";
import { AppError } from "@/lib/errors";
import {
  payoutAccountSchema,
  payoutRequestSchema,
  settlementListSchema,
  settlementSchema,
} from "@/lib/payout-schemas";
import { statementFile, statementFileName } from "@/lib/statements";
import { PayoutRepository } from "@/repositories/payouts";
import { requestContext } from "@/services/context";
import { PayoutService } from "@/services/payouts";

async function workflow(request: Request) {
  const context = await requestContext(request);
  if (!context)
    throw new AppError(401, "Sign in to continue.", "UNAUTHENTICATED");
  return new PayoutService(new PayoutRepository(context.db), context.viewer);
}
const queryOf = (request: Request) => new URL(request.url).searchParams;
const pageOf = (request: Request) =>
  pageSchema.parse(queryOf(request).get("page") ?? undefined);

export function hostEarnings(request: Request) {
  return endpoint(async () => {
    const service = await workflow(request);
    const page = pageOf(request);
    const { payouts, ...earnings } = await service.earnings(page);
    return json({
      earnings,
      payouts: payouts.slice(0, pageSize),
      page,
      has_more: payouts.length > pageSize,
    });
  });
}
export function requestPayout(request: Request) {
  return endpoint(async () => {
    mutationGuard(request);
    const service = await workflow(request);
    const { amount_minor } = payoutRequestSchema.parse(await body(request));
    return json({ payout: await service.request(amount_minor) }, 201);
  });
}
export function savePayoutAccount(request: Request) {
  return endpoint(async () => {
    mutationGuard(request);
    const service = await workflow(request);
    const input = payoutAccountSchema.parse(await body(request));
    return json({ account: await service.saveAccount(input) });
  });
}
/** For its host and for administrators. */
export function payoutStatement(request: Request, id: string) {
  return endpoint(async () => {
    const service = await workflow(request);
    const payout = await service.details(idSchema.parse(id));
    if (!payout.statement)
      throw new AppError(
        409,
        "A rejected payout has no statement.",
        "CONFLICT",
      );
    return csvAnswer(statementFile(payout), statementFileName(payout));
  });
}
export function settlements(request: Request) {
  return endpoint(async () => {
    const service = await workflow(request);
    const page = pageOf(request);
    const list = settlementListSchema.parse(
      queryOf(request).get("list") ?? undefined,
    );
    const found = await service.settlements(list, page);
    return json({
      settlements: found.slice(0, pageSize),
      page,
      has_more: found.length > pageSize,
    });
  });
}
export function decideSettlement(request: Request, id: string) {
  return endpoint(async () => {
    mutationGuard(request);
    const service = await workflow(request);
    const input = settlementSchema.parse(await body(request));
    return json({
      settlement: await service.decide(idSchema.parse(id), input),
    });
  });
}
