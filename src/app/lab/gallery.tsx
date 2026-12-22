"use client";

import { useState } from "react";
import {
  ArrowRightIcon,
  CalendarIcon,
  MagnifyingGlassIcon,
} from "@radix-ui/react-icons";
import ErrorPage from "@/app/error";
import { AccountMenu, MobileMenu } from "@/components/account-menu";
import { DoorResult } from "@/components/door-result";
import { Field } from "@/components/field";
import { HouseLights } from "@/components/house-lights";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { Select } from "@/components/ui/select";
import type { Outcome } from "@/lib/check-in";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Stepper } from "@/components/ui/stepper";
import { StubCard } from "@/components/ui/stub-card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ToastProvider, useToast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import WorkspaceError from "@/components/workspace-error";
import { categories } from "@/lib/events";
import type { Role } from "@/lib/domain";

const tones = ["info", "success", "warning", "danger"] as const;
const swatches = [
  "background",
  "surface",
  "raised",
  "field",
  "foreground",
  "muted-foreground",
  "action",
  "urgent",
  "danger",
  "border",
  "border-strong",
];

function Group({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const id = `lab-${title.toLowerCase().replaceAll(" ", "-")}`;
  return (
    <section aria-labelledby={id} className="space-y-4">
      <h2 id={id} className="text-3xl">
        {title}
      </h2>
      {children}
    </section>
  );
}
const Row = ({ children }: { children: React.ReactNode }) => (
  <div className="flex flex-wrap items-center gap-3">{children}</div>
);

function Toasts() {
  const show = useToast();
  return (
    <Row>
      {tones.map((tone) => (
        <Button
          key={tone}
          variant="outline"
          onClick={() =>
            show({
              tone,
              title: `A ${tone} message`,
              description: "It leaves after six seconds, or when dismissed.",
            })
          }
        >
          Show {tone} toast
        </Button>
      ))}
    </Row>
  );
}

export function ErrorState() {
  return <ErrorPage retry={() => {}} />;
}
/** Every answer at the door, each the size of a phone. */
export function DoorResultStates() {
  const states: [Outcome, string][] = [
    ["accepted", "12 let in on this device"],
    ["already_checked_in", "Let in: 18:52, 9 minutes ago."],
    ["wrong_session", "You are checking Fri 25 Dec, 19:00."],
    [
      "invalid",
      "It may be for another event, paid back, or waiting for its owner to accept a new date.",
    ],
    [
      "unchecked",
      "No answer came back. Check the connection, then try again before you let anyone in.",
    ],
  ];
  return (
    <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {states.map(([outcome, detail]) => (
        <li
          key={outcome}
          data-theme="dark"
          className="relative h-[40rem] overflow-hidden rounded-xl border border-input [container-type:size]"
        >
          <DoorResult
            still
            outcome={outcome}
            place={
              outcome === "accepted"
                ? { label: "Balcony B7", category: "Balcony seat" }
                : outcome === "already_checked_in"
                  ? { label: "Standing floor", category: null }
                  : null
            }
            detail={<p>{detail}</p>}
            next={outcome === "unchecked" ? "Skip this ticket" : "Next ticket"}
            onContinue={() => {}}
            onRetry={outcome === "unchecked" ? () => {} : undefined}
          />
        </li>
      ))}
    </ul>
  );
}
export function WorkspaceErrorState() {
  return <WorkspaceError retry={() => {}} />;
}
export function AccountMenuStates() {
  const states: [string, Role[]][] = [
    ["Customer", ["customer"]],
    ["Host", ["customer", "host"]],
    ["Admin", ["customer", "admin"]],
    ["All roles", ["customer", "host", "admin"]],
  ];
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {states.map(([title, roles]) => {
        const viewer = {
          email: `${title.toLowerCase().replace(" ", ".")}@example.com`,
          roles,
        };
        return (
          <section key={title} className="panel" aria-label={title}>
            <h2 className="mb-4 text-xl">{title}</h2>
            <Row>
              <AccountMenu viewer={viewer} />
              <MobileMenu viewer={viewer} theme="dark" />
            </Row>
          </section>
        );
      })}
      <section className="panel" aria-label="Visitor">
        <h2 className="mb-4 text-xl">Visitor</h2>
        <MobileMenu viewer={null} theme="dark" />
      </section>
    </div>
  );
}

export function Gallery() {
  const [step, setStep] = useState(1);
  return (
    <ToastProvider>
      <Group title="Colour">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {swatches.map((name) => (
            <li key={name} className="text-xs text-muted-foreground">
              <span
                className="mb-1.5 block h-14 rounded-md border"
                style={{ background: `var(--${name})` }}
              />
              {name}
            </li>
          ))}
        </ul>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {categories.map((category) => (
            <li
              key={category}
              data-category={category}
              className="rounded-md border border-event/50 p-3 font-medium text-event capitalize"
            >
              {category}
            </li>
          ))}
        </ul>
      </Group>
      <Group title="Type">
        <p className="page-title">Something live, close to home</p>
        <p className="page-title" lang="bn">
          আজ রাতে মঞ্চে আলো জ্বলবে
        </p>
        <h3 className="text-2xl">
          A card heading <span lang="bn">ও বাংলা শিরোনাম</span>
        </h3>
        <p className="max-w-xl">
          Body text uses Geist. Doors open at 18:30 and the first set begins an
          hour later. <span lang="bn">বাংলা লেখা একই সারিতে পড়া যায়।</span>
        </p>
        <p className="subtle">Supporting text for dates, venues and hints.</p>
        <a href="#lab-type" className="text-link">
          A text link
        </a>
      </Group>
      <Group title="Buttons">
        {(
          [
            "default",
            "outline",
            "secondary",
            "ghost",
            "destructive",
            "link",
          ] as const
        ).map((variant) => (
          <Row key={variant}>
            <Button variant={variant}>Get tickets</Button>
            <Button variant={variant}>
              Continue <ArrowRightIcon />
            </Button>
            <Button variant={variant} size="lg">
              Large
            </Button>
            <Button variant={variant} size="sm">
              Small
            </Button>
            <Button variant={variant} size="icon" aria-label="Search the lab">
              <MagnifyingGlassIcon />
            </Button>
            <Button variant={variant} disabled>
              Disabled
            </Button>
          </Row>
        ))}
      </Group>
      <Group title="Fields">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            name="lab-title"
            label="Event title"
            placeholder="What is it called?"
            hint="Up to 160 characters."
          />
          <Field
            name="lab-invalid"
            label="Ticket price (BDT)"
            defaultValue="-20"
            error={["Enter zero or more."]}
          />
          <Field name="lab-date" label="Date" type="date" />
          <Field
            name="lab-locked"
            label="Locked"
            defaultValue="Read only"
            disabled
          />
          <div className="space-y-2">
            <Label htmlFor="lab-select">Category</Label>
            <Select id="lab-select">
              <option>All categories</option>
              <option>Concert</option>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="lab-select-off">Category, disabled</Label>
            <Select id="lab-select-off" disabled>
              <option>Concert</option>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="lab-file">Poster image</Label>
            <Input id="lab-file" type="file" className="py-1.5" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="lab-text">Description</Label>
            <Textarea id="lab-text" placeholder="Tell people what to expect" />
          </div>
        </div>
      </Group>
      <Group title="Badges and notices">
        <Row>
          {(
            [
              "default",
              "secondary",
              "outline",
              "success",
              "warning",
              "destructive",
              "urgent",
            ] as const
          ).map((variant) => (
            <Badge key={variant} variant={variant}>
              {variant}
            </Badge>
          ))}
          {categories.map((category) => (
            <Badge key={category} variant="event" data-category={category}>
              {category}
            </Badge>
          ))}
        </Row>
        <div className="grid gap-3 sm:grid-cols-2">
          {tones.map((tone) => (
            <Notice key={tone} tone={tone}>
              <p className="font-semibold capitalize">{tone}</p>
              <p>One plain sentence that says what happened.</p>
            </Notice>
          ))}
        </div>
      </Group>
      <Group title="Cards and stubs">
        <div className="grid items-start gap-5 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle>Plain card</CardTitle>
              <p className="subtle">A header, some content and a footer.</p>
            </CardHeader>
            <CardContent>Content sits here.</CardContent>
            <CardFooter>
              <Button size="sm">Action</Button>
            </CardFooter>
          </Card>
          <Card interactive asChild>
            <a href="#lab-cards-and-stubs" className="block p-6">
              <span className="text-xl font-semibold">Interactive card</span>
              <span className="subtle mt-2 block">
                The whole card is a link.
              </span>
            </a>
          </Card>
          <StubCard
            tail={
              <div className="flex items-baseline justify-between">
                <span>Total</span>
                <span className="text-2xl font-semibold tabular-nums">
                  BDT 2,750
                </span>
              </div>
            }
          >
            <h3 className="text-2xl">Monsoon Static</h3>
            <p className="subtle mt-1">Hall seats D5 and D6</p>
          </StubCard>
        </div>
      </Group>
      <Group title="Overlays">
        <Row>
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline">Open dialog</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogTitle>Release these seats?</DialogTitle>
              <DialogDescription>
                D5 and D6 go back on sale straight away.
              </DialogDescription>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="outline">Keep them</Button>
                </DialogClose>
                <DialogClose asChild>
                  <Button variant="destructive">Release seats</Button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          {(["right", "bottom"] as const).map((side) => (
            <Sheet key={side}>
              <SheetTrigger asChild>
                <Button variant="outline">Open {side} sheet</Button>
              </SheetTrigger>
              <SheetContent side={side} className="gap-3 p-6">
                <SheetTitle className="text-2xl">Filters</SheetTitle>
                <SheetDescription className="subtle">
                  A sheet for phones and side panels.
                </SheetDescription>
                <Field name={`lab-city-${side}`} label="City" />
              </SheetContent>
            </Sheet>
          ))}
          <Tooltip content="Row D, about 9 metres from the stage">
            <Button variant="outline">Tooltip on hover or focus</Button>
          </Tooltip>
          <HouseLights initial="dark" />
        </Row>
        <Toasts />
      </Group>
      <Group title="Tabs and steps">
        <Tabs defaultValue="map">
          <TabsList aria-label="Seat views">
            <TabsTrigger value="hall">Hall</TabsTrigger>
            <TabsTrigger value="map">Map</TabsTrigger>
            <TabsTrigger value="off" disabled>
              Disabled
            </TabsTrigger>
          </TabsList>
          <TabsContent value="hall">The 3D hall goes here.</TabsContent>
          <TabsContent value="map">The seat map goes here.</TabsContent>
        </Tabs>
        <Stepper
          steps={["Seats", "Review and pay", "Tickets"]}
          current={step}
        />
        <Button
          size="sm"
          variant="outline"
          onClick={() => setStep((step + 1) % 4)}
        >
          Next step
        </Button>
      </Group>
      <Group title="Empty and loading">
        <div className="grid gap-5 md:grid-cols-2">
          <EmptyState
            heading="h3"
            icon={<CalendarIcon />}
            title="No tickets yet"
            description="Tickets you buy appear here."
          >
            <Button>Explore events</Button>
          </EmptyState>
          <div className="space-y-4 rounded-xl border p-5">
            <Skeleton className="h-40" />
            <Skeleton className="h-6 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        </div>
      </Group>
    </ToastProvider>
  );
}
