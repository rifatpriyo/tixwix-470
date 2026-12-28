import { PayoutView } from "@/components/screens/payout-view";
import { payoutOfPage } from "@/services/payout-page";

export const metadata = { title: "Payout" };

export default async function AdminPayout({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <PayoutView
      payout={await payoutOfPage("admin", params)}
      back={{ href: "/admin/settlements", label: "Settlements" }}
    />
  );
}
