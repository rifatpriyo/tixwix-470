"use client";

import { useRouter } from "next/navigation";
import {
  useId,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import { MixerHorizontalIcon } from "@radix-ui/react-icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { categories } from "@/lib/events";
import { cn } from "@/lib/utils";

type Params = Record<string, string | undefined>;
type Props = {
  path: string;
  /** What the visitor typed, kept even when it is not valid. */
  params: Params;
  /** Price and availability need the newer database function. */
  full: boolean;
};

function Item({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
    </div>
  );
}

/** A plain GET form. With JavaScript it moves without a full page load and
    leaves empty fields out of the address. */
function FilterForm({
  path,
  params,
  full,
  className,
  onDone,
}: Props & { className: string; onDone?: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = new URLSearchParams();
    for (const [name, value] of new FormData(event.currentTarget))
      if (typeof value === "string" && value.trim())
        query.set(name, value.trim());
    // A typed date replaces the quick date that was there.
    if (query.get("date")) query.delete("when");
    startTransition(() => {
      router.push(query.size ? `${path}?${query}` : path);
      onDone?.();
    });
  }
  return (
    <form
      action={path}
      onSubmit={submit}
      aria-label="Filter events"
      className={className}
    >
      <Item label="Search by title" className="lg:col-span-2">
        {(id) => (
          <Input
            id={id}
            name="q"
            defaultValue={params.q}
            maxLength={160}
            enterKeyHint="search"
          />
        )}
      </Item>
      <Item label="Category">
        {(id) => (
          <Select id={id} name="category" defaultValue={params.category}>
            <option value="">All categories</option>
            {categories.map((category) => (
              <option key={category} value={category}>
                {category[0].toUpperCase() + category.slice(1)}
              </option>
            ))}
          </Select>
        )}
      </Item>
      <Item label="Location (city)">
        {(id) => (
          <Input
            id={id}
            name="location"
            defaultValue={params.location}
            maxLength={100}
          />
        )}
      </Item>
      <Item label="Date (Asia/Dhaka)">
        {(id) => (
          <Input id={id} name="date" type="date" defaultValue={params.date} />
        )}
      </Item>
      {full && (
        <>
          <Item label="Lowest price (BDT)">
            {(id) => (
              <Input
                id={id}
                name="min"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                placeholder="Any"
                defaultValue={params.min}
              />
            )}
          </Item>
          <Item label="Highest price (BDT)">
            {(id) => (
              <Input
                id={id}
                name="max"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                placeholder="Any"
                defaultValue={params.max}
              />
            )}
          </Item>
          <label className="flex min-h-11 items-center gap-2.5 self-end text-sm font-medium">
            <input
              type="checkbox"
              name="available"
              value="1"
              defaultChecked={params.available === "1"}
              className="size-5 accent-primary"
            />
            Tickets available
          </label>
        </>
      )}
      {/* The links outside this form own these two. */}
      {params.when && <input type="hidden" name="when" value={params.when} />}
      {params.sort && <input type="hidden" name="sort" value={params.sort} />}
      <Button
        type="submit"
        className={cn("self-end", full && "lg:col-span-2")}
        disabled={pending}
      >
        {pending ? "Searching…" : "Search events"}
      </Button>
    </form>
  );
}

export function ExploreFilters({
  active,
  ...props
}: Props & { active: number }) {
  const [open, setOpen] = useState(false);
  // New results mean new defaults, also after Back or a removed chip.
  const key = JSON.stringify(props.params);
  return (
    <>
      {/* One copy at a time, so a label always names one field. */}
      {!open && (
        <FilterForm
          key={key}
          {...props}
          className={cn(
            "grid gap-4 rounded-xl border bg-card p-4 max-md:[@media(scripting:enabled)]:hidden sm:grid-cols-3 sm:p-5",
            props.full ? "lg:grid-cols-5" : "lg:grid-cols-6",
          )}
        />
      )}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button variant="outline" className="needs-script w-full md:hidden">
            <MixerHorizontalIcon />
            Filters{active > 0 && ` (${active})`}
          </Button>
        </SheetTrigger>
        <SheetContent
          side="bottom"
          aria-describedby={undefined}
          // Focus on the first field would open a phone's keyboard.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus();
          }}
        >
          <SheetTitle className="px-5 pt-5 text-2xl">Filters</SheetTitle>
          <FilterForm
            key={key}
            {...props}
            className="grid gap-4 p-5"
            onDone={() => setOpen(false)}
          />
        </SheetContent>
      </Sheet>
    </>
  );
}
