"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import { Field } from "@/components/field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Label } from "@/components/ui/label";
import { RecordTable } from "@/components/ui/record-table";
import { Select } from "@/components/ui/select";
import {
  afterPromo,
  promoCampaignSchema,
  promoState,
  type PromoCampaign,
} from "@/lib/checkout";
import { mutate } from "@/lib/client-api";
import { bdt, dhakaDay, dhakaInput, dhakaTime } from "@/lib/events";

function toMinor(value: string) {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return NaN;
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
const states = {
  running: ["success", "Running"],
  scheduled: ["outline", "Scheduled"],
  ended: ["secondary", "Ended"],
  off: ["secondary", "Switched off"],
} as const;
/** In plain words, by field of the form. */
const problems: Record<string, string> = {
  code: "Use 3 to 32 letters, digits, hyphens or underscores.",
  starts_at: "Enter the date and time it starts.",
  ends_at: "Enter an end that comes after the start.",
  minimum_subtotal: "Enter an amount in BDT, or 0.",
  usage_limit: "Enter a whole number above 0, or leave it blank.",
  per_customer_limit: "Enter a whole number above 0, or leave it blank.",
};

function CampaignForm({
  eventId,
  campaign,
  price,
  onDone,
}: {
  eventId: string;
  campaign?: PromoCampaign;
  /** The dearest ticket, for an example of what is left to pay. */
  price: number | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const [kind, setKind] = useState(campaign?.kind ?? "fixed");
  const [value, setValue] = useState(
    campaign
      ? String(campaign.value / (campaign.kind === "fixed" ? 100 : 1))
      : "",
  );
  const [busy, setBusy] = useState(false);
  const [refreshing, refresh] = useTransition();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [wrong, setWrong] = useState<Record<string, string>>({});
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const locked = busy || refreshing;
  const fixed = kind === "fixed";
  const discount = fixed ? toMinor(value) : Number(value);
  const example =
    price && value && discount > 0 && (fixed || discount <= 100)
      ? afterPromo({ kind, value: discount }, price)
      : null;

  // "Edit" sits far above this form, so go to it.
  useEffect(() => {
    if (campaign) heading.current?.focus();
  }, [campaign?.id]); // eslint-disable-line react-hooks/exhaustive-deps -- only another campaign moves the focus.
  useEffect(() => {
    if (Object.keys(wrong).length)
      form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [wrong]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = event.currentTarget;
    const data = new FormData(target);
    const field = (name: string) => String(data.get(name) ?? "").trim();
    const limit = (name: string) => (field(name) ? Number(field(name)) : null);
    const proposed = promoCampaignSchema.safeParse({
      code: field("code"),
      kind,
      value: fixed ? toMinor(field("value")) : Number(field("value")),
      starts_at: `${field("starts_at")}:00+06:00`,
      ends_at: `${field("ends_at")}:00+06:00`,
      minimum_subtotal_minor: toMinor(field("minimum_subtotal")),
      usage_limit: limit("usage_limit"),
      per_customer_limit: limit("per_customer_limit"),
      enabled: data.has("enabled"),
    });
    setMessage("");
    setError("");
    setWrong({});
    if (!proposed.success) {
      setWrong(
        Object.fromEntries(
          proposed.error.issues.map(({ path }) => {
            const name = String(path[0]).replace(/_minor$/, "");
            return [
              name,
              problems[name] ??
                (fixed
                  ? "Enter an amount in BDT above 0."
                  : "Enter a whole percentage from 1 to 100."),
            ];
          }),
        ),
      );
      setError("Check the highlighted fields.");
      return;
    }
    setBusy(true);
    try {
      const result = await mutate(`/api/manage/events/${eventId}/promos`, {
        id: campaign?.id ?? null,
        version: campaign?.version ?? null,
        campaign: proposed.data,
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      if (!campaign) {
        target.reset();
        setKind("fixed");
        setValue("");
      }
      setMessage(`Saved ${proposed.data.code}.`);
      refresh(() => router.refresh());
    } catch {
      setError("Could not reach TixWix. Try again.");
    } finally {
      setBusy(false);
    }
  }
  const help = (name: string) => (wrong[name] ? [wrong[name]] : undefined);

  return (
    <section aria-labelledby="campaign" className="border-t pt-8">
      <h2
        id="campaign"
        ref={heading}
        tabIndex={-1}
        className="text-2xl outline-none"
      >
        {campaign ? `Edit ${campaign.code}` : "Create a campaign"}
      </h2>
      <form
        ref={form}
        noValidate
        className="mt-5 space-y-6"
        onSubmit={submit}
        onChange={(event) => {
          const { name } = event.target as unknown as HTMLInputElement;
          setMessage("");
          setWrong((all) =>
            all[name]
              ? Object.fromEntries(
                  Object.entries(all).filter(([field]) => field !== name),
                )
              : all,
          );
        }}
      >
        <fieldset
          disabled={locked}
          className="grid min-w-0 gap-5 @lg:grid-cols-2 @3xl:grid-cols-4"
        >
          <legend className="sr-only">Campaign</legend>
          <Field
            name="code"
            label="Promo code"
            defaultValue={campaign?.code}
            autoComplete="off"
            autoCapitalize="characters"
            maxLength={32}
            required
            error={help("code")}
            hint="Customers type it at checkout."
          />
          <div className="space-y-2">
            <Label htmlFor="kind">Discount type</Label>
            <Select
              id="kind"
              value={kind}
              onChange={(event) =>
                setKind(event.target.value === "percent" ? "percent" : "fixed")
              }
            >
              <option value="fixed">Fixed BDT amount</option>
              <option value="percent">Percentage</option>
            </Select>
          </div>
          <Field
            name="value"
            label={fixed ? "Discount (BDT)" : "Discount (%)"}
            type="number"
            inputMode="decimal"
            min={fixed ? "0.01" : 1}
            step={fixed ? "0.01" : 1}
            max={fixed ? 200000000 : 100}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            required
            error={help("value")}
            hint={
              example !== null &&
              `An order of ${bdt(price)} becomes ${example ? bdt(example) : "free"}.`
            }
          />
          <Field
            name="minimum_subtotal"
            label="Minimum subtotal (BDT)"
            type="number"
            inputMode="decimal"
            min={0}
            max={200000000}
            step="0.01"
            defaultValue={(campaign?.minimum_subtotal_minor ?? 0) / 100}
            required
            error={help("minimum_subtotal")}
          />
          <Field
            name="starts_at"
            label="Starts (Asia/Dhaka)"
            type="datetime-local"
            defaultValue={dhakaInput(campaign?.starts_at)}
            required
            error={help("starts_at")}
          />
          <Field
            name="ends_at"
            label="Ends (Asia/Dhaka)"
            type="datetime-local"
            defaultValue={dhakaInput(campaign?.ends_at)}
            required
            error={help("ends_at")}
          />
          <Field
            name="usage_limit"
            label="Total usage limit"
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            defaultValue={campaign?.usage_limit ?? undefined}
            error={help("usage_limit")}
            hint="Blank means no limit."
          />
          <Field
            name="per_customer_limit"
            label="Limit per customer"
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            defaultValue={campaign?.per_customer_limit ?? undefined}
            error={help("per_customer_limit")}
            hint="Blank means no limit."
          />
          <label className="flex min-h-11 items-center gap-2.5 text-sm font-medium @lg:col-span-full">
            <input
              name="enabled"
              type="checkbox"
              className="size-5 accent-primary"
              defaultChecked={campaign?.enabled ?? true}
            />
            Campaign enabled
          </label>
        </fieldset>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <Button disabled={locked}>
            {busy ? "Saving…" : "Save campaign"}
          </Button>
          {campaign && (
            <Button
              type="button"
              variant="outline"
              disabled={locked}
              onClick={onDone}
            >
              {message ? "Create another" : "Stop editing"}
            </Button>
          )}
          <p
            role="status"
            className={
              error ? "text-sm text-destructive" : "text-sm font-medium"
            }
          >
            {error || message}
          </p>
        </div>
      </form>
    </section>
  );
}

export function PromoManager({
  eventId,
  campaigns,
  price,
  now,
}: {
  eventId: string;
  campaigns: PromoCampaign[];
  price: number | null;
  now: number;
}) {
  const [selected, setSelected] = useState<string>();
  const edited = campaigns.find((campaign) => campaign.id === selected);
  return (
    <div className="space-y-10">
      <section aria-labelledby="campaigns">
        <h2 id="campaigns" className="mb-3 text-2xl">
          Campaigns
        </h2>
        {campaigns.length ? (
          <RecordTable
            label="Campaigns"
            rows={campaigns}
            rowKey={(campaign) => campaign.id}
            columns={[
              {
                name: "Code",
                cell: ({ code }) => (
                  <span className="font-semibold">{code}</span>
                ),
              },
              {
                name: "Discount",
                cell: (c) => (
                  <span className="tabular-nums">
                    {c.kind === "fixed" ? bdt(c.value) : `${c.value}%`} off
                    {c.minimum_subtotal_minor > 0 && (
                      <span className="block text-muted-foreground">
                        from {bdt(c.minimum_subtotal_minor)}
                      </span>
                    )}
                  </span>
                ),
              },
              {
                name: "Runs (Asia/Dhaka)",
                cell: (c) => (
                  <span className="tabular-nums">
                    {dhakaDay(c.starts_at)}, {dhakaTime(c.starts_at)} to{" "}
                    {dhakaDay(c.ends_at)}, {dhakaTime(c.ends_at)}
                  </span>
                ),
              },
              {
                name: "Uses allowed",
                cell: (c) => (
                  <span className="tabular-nums">
                    {c.usage_limit ?? "No limit"}
                    <span className="block text-muted-foreground">
                      {c.per_customer_limit
                        ? `${c.per_customer_limit} per customer`
                        : "Any number per customer"}
                    </span>
                  </span>
                ),
              },
              {
                name: "State",
                cell: (c) => {
                  const [variant, label] = states[promoState(c, now)];
                  return <Badge variant={variant}>{label}</Badge>;
                },
              },
              {
                name: "Change",
                quiet: true,
                end: true,
                cell: (c) => (
                  <Button
                    variant="outline"
                    size="sm"
                    className="max-md:min-h-11"
                    aria-pressed={c.id === selected}
                    aria-label={`Edit ${c.code}`}
                    onClick={() => setSelected(c.id)}
                  >
                    Edit
                  </Button>
                ),
              },
            ]}
          />
        ) : (
          <EmptyState
            className="py-8"
            title="No promo campaigns yet"
            description="A code gives customers a discount at checkout. Create the first one below."
          />
        )}
      </section>
      <CampaignForm
        key={edited?.id ?? "new"}
        eventId={eventId}
        campaign={edited}
        price={price}
        onDone={() => setSelected(undefined)}
      />
    </div>
  );
}
