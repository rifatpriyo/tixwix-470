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
  const earnings = await new PayoutService(new PayoutRepository(db), viewer)
    .earnings(page)
    .catch((error: unknown) => {
      if (error instanceof AppError && error.code === "PAYOUTS_UNAVAILABLE")
        return null;
      throw error;
    });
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
      page={page}
      more={earnings.payouts.length > pageSize}
    />
  );
}
