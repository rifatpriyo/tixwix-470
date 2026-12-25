import { PayoutsNotReady } from "@/components/screens/earnings-view";
import { SettlementsView } from "@/components/screens/settlements-view";
import { pageSchema, pageSize } from "@/lib/checkout";
import { AppError } from "@/lib/errors";
import { settlementListSchema } from "@/lib/payout-schemas";
import { PayoutRepository } from "@/repositories/payouts";
import { protectedPage } from "@/services/context";
import { PayoutService } from "@/services/payouts";

export const metadata = { title: "Settlements" };

export default async function Settlements({
  searchParams,
}: {
  searchParams: Promise<{ list?: string; page?: string }>;
}) {
  const { db, viewer } = await protectedPage("admin");
  const params = await searchParams;
  const list = settlementListSchema.catch("requested").parse(params.list);
  const page = pageSchema.catch(1).parse(params.page);
  const settlements = await new PayoutService(new PayoutRepository(db), viewer)
    .settlements(list, page)
    .catch((error: unknown) => {
      if (error instanceof AppError && error.code === "PAYOUTS_UNAVAILABLE")
        return null;
      throw error;
    });
  if (!settlements)
    return (
      <PayoutsNotReady
        title="Settlements"
        back={{ href: "/admin/events", label: "Review events" }}
      />
    );
  return (
    <SettlementsView
      settlements={settlements.slice(0, pageSize)}
      list={list}
      page={page}
      more={settlements.length > pageSize}
    />
  );
}
