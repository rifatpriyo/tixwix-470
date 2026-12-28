import {
  EarningsView,
  PayoutsNotReady,
} from "@/components/screens/earnings-view";
import { pageSchema, pageSize } from "@/lib/checkout";
import { AppError } from "@/lib/errors";
import { PayoutRepository } from "@/repositories/payouts";
import { protectedPage } from "@/services/context";
import { PayoutService } from "@/services/payouts";

export const metadata = { title: "Earnings" };

export default async function HostEarnings({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { db, viewer } = await protectedPage("host");
  const page = pageSchema.catch(1).parse((await searchParams).page);
  const service = new PayoutService(new PayoutRepository(db), viewer);
  const [earnings, account] = await Promise.all([
    service.earnings(page).catch((error: unknown) => {
      if (error instanceof AppError && error.code === "PAYOUTS_UNAVAILABLE")
        return null;
      throw error;
    }),
    service.account(),
  ]);
  if (!earnings)
    return (
      <PayoutsNotReady
        title="Earnings"
        back={{ href: "/host", label: "Back to your events" }}
      />
    );
  return (
    <EarningsView
      earnings={{ ...earnings, payouts: earnings.payouts.slice(0, pageSize) }}
      account={account}
      page={page}
      more={earnings.payouts.length > pageSize}
    />
  );
}
