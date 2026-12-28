import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/domain";
import { AppError } from "@/lib/errors";
import type {
  Earnings,
  Payout,
  PayoutAccount,
  PayoutDetails,
  Settlement,
  SettlementList,
  SettlementSummary,
} from "@/lib/payouts";
import { checkoutResult } from "@/repositories/checkout";

type Answer<T> = {
  data: T | null;
  error: { code: string; message: string } | null;
};
/** The database does not have 20261229090000_host_payouts.sql yet, or for the
    newer functions 20270103090000_payments_and_payouts.sql. */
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
  async account(): Promise<PayoutAccount | null | undefined> {
    const answer = await this.db.rpc("payout_account");
    return missing(answer) ? undefined : result(answer).account;
  }
  async saveAccount(account: PayoutAccount): Promise<PayoutAccount | null> {
    return result(
      await this.db.rpc("save_payout_account", {
        p_kind: account.kind,
        p_holder: account.holder,
        p_provider: account.provider,
        p_last4: account.last4,
      }),
    ).account;
  }
  async request(amount: number | null): Promise<Payout> {
    // The function refuses no amount as well as a wrong one.
    const answer = await this.db.rpc("request_payout_to_account", {
      p_amount: amount,
    });
    return result(
      missing(answer) ? await this.db.rpc("request_payout") : answer,
    );
  }
  async details(id: string): Promise<PayoutDetails> {
    return result(await this.db.rpc("payout_details", { p_id: id }));
  }
  async summary(): Promise<SettlementSummary | null> {
    const answer = await this.db.rpc("settlement_summary");
    return missing(answer) ? null : result(answer);
  }
  async settlements(list: SettlementList, page: number): Promise<Settlement[]> {
    return result(
      await this.db.rpc("settlement_queue", { p_list: list, p_page: page }),
    );
  }
  /** The words are the payment's reference, or the note of a rejection. */
  async decide(
    id: string,
    action: "approve" | "reject",
    words: string,
  ): Promise<Settlement> {
    return result(
      await this.db.rpc("decide_payout", {
        p_id: id,
        p_action: action,
        p_words: words,
      }),
    );
  }
}
