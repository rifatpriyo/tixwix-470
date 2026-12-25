import { Badge } from "@/components/ui/badge";
import type { PayoutState } from "@/lib/payouts";

const states = {
  requested: ["outline", "Requested"],
  approved: ["success", "Approved"],
  rejected: ["warning", "Rejected"],
} as const;
export const PayoutBadge = ({ state }: { state: PayoutState }) => (
  <Badge variant={states[state][0]}>{states[state][1]}</Badge>
);
