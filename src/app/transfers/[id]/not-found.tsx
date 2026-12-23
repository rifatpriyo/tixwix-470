import { OfferMissing } from "@/components/screens/offer-closed-view";
import { pageContext } from "@/services/context";

export default async function MissingOffer() {
  return <OfferMissing email={(await pageContext())?.viewer.email ?? ""} />;
}
