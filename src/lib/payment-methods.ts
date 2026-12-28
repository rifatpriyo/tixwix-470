export type AccountKind = "card" | "wallet" | "bank";
type Method = {
  id: string;
  kind: AccountKind;
  last4: string;
  /** What comes of paying with it, in a word or two. */
  result: string;
  /** Why it is refused, as a sentence. Null when it is approved. */
  refusal: string | null;
};
/** The test accounts of the payment step. A page sends only the id, and the
    server looks here for what comes of it. The digits are the whole number: there
    is no real account, and nowhere to type one. */
export const paymentMethods: Method[] = [
  {
    id: "card_4242",
    kind: "card",
    last4: "4242",
    result: "Approved",
    refusal: null,
  },
  {
    id: "card_0002",
    kind: "card",
    last4: "0002",
    result: "Declined by the bank",
    refusal: "The bank declined this card.",
  },
  {
    id: "wallet_0001",
    kind: "wallet",
    last4: "0001",
    result: "Approved",
    refusal: null,
  },
  {
    id: "wallet_0009",
    kind: "wallet",
    last4: "0009",
    result: "Not enough balance",
    refusal: "This wallet does not have enough balance.",
  },
  {
    id: "bank_1111",
    kind: "bank",
    last4: "1111",
    result: "Approved",
    refusal: null,
  },
];
export const paymentKinds: Record<AccountKind, string> = {
  card: "Card",
  wallet: "Mobile wallet",
  bank: "Bank account",
};
const names: Record<AccountKind, string> = {
  card: "Card",
  wallet: "Wallet",
  bank: "Bank account",
};
export const paymentMethod = (id?: string | null) =>
  paymentMethods.find((method) => method.id === id) ?? null;
/** "Card ending 4242". A payment from before the test accounts has none. */
export function methodName(id?: string | null) {
  const method = paymentMethod(id);
  return method
    ? `${names[method.kind]} ending ${method.last4}`
    : "Test payment";
}
/** The same inside a sentence. */
export const methodInText = (id?: string | null) =>
  methodName(id).replace(/^./, (letter) => letter.toLowerCase());
export const refusalOf = (id?: string | null) =>
  paymentMethod(id)?.refusal ?? "The payment was refused.";
