import "server-only";
import { randomInt } from "node:crypto";
import type { Viewer } from "@/lib/domain";
import { AppError } from "@/lib/errors";
import { dhakaInput } from "@/lib/events";
import type { SettlementInput } from "@/lib/payout-schemas";
import type { PayoutAccount, SettlementList } from "@/lib/payouts";
import { PayoutRepository } from "@/repositories/payouts";
import { requireRole } from "@/services/authorization";
import type { pageContext } from "@/services/context";
import { readiness } from "@/services/readiness";

/** Without 0, O, 1 and I, which are easily mixed up when read out. */
const letters = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
/** The reference of a payment, for example TWP-20261229-7K3Q9D. */
export const paymentReference = (now = new Date()) =>
  `TWP-${dhakaInput(now.toISOString()).slice(0, 10).replaceAll("-", "")}-${Array.from(
    { length: 6 },
    () => letters[randomInt(letters.length)],
  ).join("")}`;

export class PayoutService {
  constructor(
    private readonly repository: PayoutRepository,
    private readonly viewer: Viewer,
  ) {}

  earnings(page: number) {
    requireRole(this.viewer, "host");
    return this.repository.earnings(page);
  }
  /** Undefined where the database has no payout accounts, null without one. */
  account() {
    requireRole(this.viewer, "host");
    return this.repository.account();
  }
  saveAccount(account: PayoutAccount) {
    requireRole(this.viewer, "host");
    return this.repository.saveAccount(account);
  }
  /** For what the host saw on the page, and to the account they gave. */
  request(amount: number | null) {
    requireRole(this.viewer, "host");
    return this.repository.request(amount);
  }
  details(id: string) {
    const { roles } = this.viewer;
    if (!roles.includes("host") && !roles.includes("admin"))
      throw new AppError(
        403,
        "You do not have access to this action.",
        "FORBIDDEN",
      );
    return this.repository.details(id);
  }
  /** Null where the database does not add it up. */
  summary() {
    requireRole(this.viewer, "admin");
    return this.repository.summary();
  }
  settlements(list: SettlementList, page: number) {
    requireRole(this.viewer, "admin");
    return this.repository.settlements(list, page);
  }
  decide(id: string, input: SettlementInput) {
    requireRole(this.viewer, "admin");
    return this.repository.decide(
      id,
      input.action,
      input.action === "approve" ? paymentReference() : input.note,
    );
  }
}

const ready = readiness();
/** Whether the menu shows the payout pages. */
export async function showsPayouts(
  context: Awaited<ReturnType<typeof pageContext>>,
) {
  const roles = context?.viewer.roles ?? [];
  if (!context || !(roles.includes("host") || roles.includes("admin")))
    return false;
  return ready(() => new PayoutRepository(context.db).ready());
}
