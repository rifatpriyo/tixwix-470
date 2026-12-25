import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/domain";
import { AppError } from "@/lib/errors";
import type { SettlementInput } from "@/lib/payout-schemas";
import type {
  Earnings,
  Payout,
  Settlement,
  SettlementList,
} from "@/lib/payouts";
import { checkoutResult } from "@/repositories/checkout";

type Answer<T> = {
  data: T | null;
  error: { code: string; message: string } | null;
};
/** The database does not have 20261229090000_host_payouts.sql yet. */
const missing = ({ error }: Answer<unknown>) => error?.code === "PGRST202";

function result<T>(answer: Answer<T>): T {
  if (missing(answer))
    throw new AppError(
      503,
      "Payouts are not ready on this site yet.",
      "PAYOUTS_UNAVAILABLE",
    );
  return checkoutResult(answer);
}

export class PayoutRepository {
  constructor(private readonly db: SupabaseClient<Database>) {}

  /** Whether the database knows payouts. Null when it could not be asked. */
  async ready(): Promise<boolean | null> {
    const answer = await this.db.rpc("platform_fee_percent");
    return missing(answer) ? false : answer.error ? null : true;
  }
  async earnings(page: number): Promise<Earnings> {
    return result(await this.db.rpc("host_earnings", { p_page: page }));
  }
  async request(): Promise<Payout> {
    return result(await this.db.rpc("request_payout"));
  }
  async settlements(list: SettlementList, page: number): Promise<Settlement[]> {
    return result(
      await this.db.rpc("settlement_queue", { p_list: list, p_page: page }),
    );
  }
  async decide(id: string, input: SettlementInput): Promise<Settlement> {
    return result(
      await this.db.rpc("decide_payout", {
        p_id: id,
        p_action: input.action,
        p_words: input.action === "approve" ? input.reference : input.note,
      }),
    );
  }
}
