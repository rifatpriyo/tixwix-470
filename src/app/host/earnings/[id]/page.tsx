import { notFound } from "next/navigation";
import { PayoutView } from "@/components/screens/payout-view";
import { payoutOfPage } from "@/services/payout-page";

export const metadata = { title: "Payout" };

export default async function HostPayout({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const payout = await payoutOfPage("host", params);
  // An administrator who hosts events sees the payouts of others under
  // Settlements, not here.
  if (!payout.own) notFound();
  return (
    <PayoutView
      payout={payout}
      back={{ href: "/host/earnings", label: "Earnings" }}
    />
  );
}
