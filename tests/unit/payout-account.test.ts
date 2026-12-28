import { expect, it } from "vitest";
import { payoutAccountSchema } from "@/lib/payout-schemas";

const account = {
  kind: "bank",
  holder: "Tin Roof Collective",
  provider: "City Bank",
  last4: "4821",
};

it("refuses more than the last 4 digits of an account, wherever they are typed", () => {
  expect(payoutAccountSchema.parse(account)).toEqual(account);
  for (const wrong of [
    { last4: "24821" },
    { last4: "1234567890124821" },
    { last4: "482" },
    { last4: "48 21" },
    { holder: "Tin Roof 01712345678" },
    { provider: "City Bank 1234-5678-4821" },
  ])
    expect(
      payoutAccountSchema.safeParse({ ...account, ...wrong }).success,
      JSON.stringify(wrong),
    ).toBe(false);
});
