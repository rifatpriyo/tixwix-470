import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  methodName,
  paymentKinds,
  paymentMethods,
  type AccountKind,
} from "@/lib/payment-methods";
import { cn } from "@/lib/utils";

/** A drawn card, wallet or bank. Ours, and like no real brand. */
export function AccountTile({
  kind,
  className,
}: {
  kind: AccountKind;
  className?: string;
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 56 36"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn(
        "h-9 w-14 shrink-0 rounded-md border border-input bg-secondary text-primary",
        className,
      )}
    >
      {kind === "card" ? (
        <>
          <rect x="7" y="9" width="9" height="7" rx="1.5" />
          <path d="M7 12.5h9M11.5 9v7" strokeWidth="1" />
          <path d="M7 26h5M15 26h5M23 26h5M31 26h9" />
        </>
      ) : kind === "wallet" ? (
        <>
          <path d="M16 12.5V11a2 2 0 0 1 2-2h17v3.5" />
          <rect x="16" y="12.5" width="24" height="15" rx="2.5" />
          <path d="M40 17.5h-5.5a2.5 2.5 0 0 0 0 5H40" />
        </>
      ) : (
        <>
          <path d="M17 14.5 28 8l11 6.5z" />
          <path d="M20 18v6M25.3 18v6M30.7 18v6M36 18v6M17 27.5h22" />
        </>
      )}
    </svg>
  );
}

const kinds = Object.keys(paymentKinds) as AccountKind[];
const of = (kind: AccountKind) =>
  paymentMethods.filter((method) => method.kind === kind);
/** The account that is chosen when the step opens: one that is approved. */
export const firstMethod = paymentMethods[0].id;

/** Three ways to pay, each with its test accounts, as a checkout shows the ones
    it knows. There is no field here, so nobody can type a real number. */
export function PaymentMethods({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (id: string) => void;
  disabled: boolean;
}) {
  const kind = paymentMethods.find(({ id }) => id === value)!.kind;
  return (
    <Tabs
      value={kind}
      onValueChange={(next) => onChange(of(next as AccountKind)[0].id)}
    >
      <TabsList aria-label="Ways to pay" className="flex w-full">
        {kinds.map((kind) => (
          <TabsTrigger
            key={kind}
            value={kind}
            disabled={disabled}
            className="min-w-0 flex-1 px-2 max-sm:h-14 max-sm:whitespace-normal"
          >
            {paymentKinds[kind]}
          </TabsTrigger>
        ))}
      </TabsList>
      {kinds.map((kind) => (
        <TabsContent key={kind} value={kind} tabIndex={-1}>
          <fieldset disabled={disabled} className="space-y-2">
            <legend className="mb-2 text-sm text-muted-foreground">
              Choose a test account. There is no number to type.
            </legend>
            {of(kind).map((method) => (
              <label
                key={method.id}
                className="flex min-h-16 cursor-pointer items-center gap-4 rounded-lg border border-input px-4 py-3 transition-colors hover:bg-accent has-checked:border-primary has-checked:bg-secondary"
              >
                <Checkbox
                  type="radio"
                  name="method"
                  value={method.id}
                  checked={value === method.id}
                  onChange={() => onChange(method.id)}
                />
                <AccountTile kind={kind} className="bg-card" />
                <span className="min-w-0 tabular-nums">
                  <span className="block font-medium">
                    {methodName(method.id)}
                  </span>
                  <span className="subtle block">{method.result}</span>
                </span>
              </label>
            ))}
          </fieldset>
        </TabsContent>
      ))}
    </Tabs>
  );
}
