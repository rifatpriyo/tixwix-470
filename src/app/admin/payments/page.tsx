import { PaymentsView } from "@/components/screens/payments-view";
import { pageSchema, pageSize } from "@/lib/checkout";
import { CheckoutRepository } from "@/repositories/checkout";
import { CheckoutService } from "@/services/checkout";
import { protectedPage } from "@/services/context";

export const metadata = { title: "Payment reconciliation" };

export default async function Payments({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { db, viewer } = await protectedPage("admin");
  const page = pageSchema.catch(1).parse((await searchParams).page);
  const entries = await new CheckoutService(
    new CheckoutRepository(db),
    viewer,
  ).reconciliation(page);
  return (
    <PaymentsView
      entries={entries.slice(0, pageSize)}
      page={page}
      more={entries.length > pageSize}
    />
  );
}
