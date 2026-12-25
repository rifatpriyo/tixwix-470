import "server-only";
import type { Viewer } from "@/lib/domain";
import type { SettlementInput } from "@/lib/payout-schemas";
import type { SettlementList } from "@/lib/payouts";
import { PayoutRepository } from "@/repositories/payouts";
import { requireRole } from "@/services/authorization";
import type { pageContext } from "@/services/context";

export class PayoutService {
  constructor(
    private readonly repository: PayoutRepository,
    private readonly viewer: Viewer,
  ) {}

  earnings(page: number) {
    requireRole(this.viewer, "host");
    return this.repository.earnings(page);
  }
  request() {
    requireRole(this.viewer, "host");
    return this.repository.request();
  }
  settlements(list: SettlementList, page: number) {
    requireRole(this.viewer, "admin");
    return this.repository.settlements(list, page);
  }
  decide(id: string, input: SettlementInput) {
    requireRole(this.viewer, "admin");
    return this.repository.decide(id, input);
  }
}

let ready = false;
/** After "no", ask again in a minute, so that applying the migration needs no
    restart. */
let askAgainAt = 0;
/** Whether the menu shows the payout pages. Every page has a menu, so a "yes" is
    remembered. */
export async function showsPayouts(
  context: Awaited<ReturnType<typeof pageContext>>,
) {
  const roles = context?.viewer.roles ?? [];
  if (!context || !(roles.includes("host") || roles.includes("admin")))
    return false;
  if (!ready && Date.now() >= askAgainAt) {
    const answer = await new PayoutRepository(context.db)
      .ready()
      .catch(() => null);
    ready = answer === true;
    if (answer === false) askAgainAt = Date.now() + 60_000;
  }
  return ready;
}
