"use client";

import { useEffect, useRef, useState } from "react";
import { MyReviewsView } from "@/components/screens/my-reviews-view";
import { MyTicketsView } from "@/components/screens/my-tickets-view";
import { sortVisits, type OwnRating, type Visit } from "@/lib/ratings";

/** What somebody has done in the form when the screen opens. */
export type LabForm =
  "empty" | "chosen" | "wrong" | "sending" | "refused" | "sent" | "hidden";
const typed: Partial<Record<LabForm, string>> = {
  chosen: "The sound was clear up to the last row. ".repeat(23).trim(),
  sending: "slow: this one gets no answer.",
  refused: "refused: this one is not taken.",
  sent: "The sound was clear up to the last row.",
};

/** The controls answer to React, so this types as a person would. */
function type(area: HTMLTextAreaElement, text: string) {
  Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    "value",
  )!.set!.call(area, text);
  area.dispatchEvent(new Event("input", { bubbles: true }));
}
function play(form: LabForm) {
  const name =
    form === "hidden" ? /^Edit your review of .*/ : /^Write a review/;
  const buttons = [...document.querySelectorAll<HTMLElement>("[data-review]")];
  const hidden = document.querySelector("[data-slot=notice]")?.closest("li");
  (form === "hidden"
    ? hidden?.querySelector<HTMLElement>("[data-review]")
    : buttons.find((button) => name.test(button.textContent ?? ""))
  )?.click();
  const text = typed[form];
  // Each step needs what the one before it has drawn.
  requestAnimationFrame(() => {
    const dialog = document.querySelector("[role=dialog] form");
    if (text) {
      dialog?.querySelector<HTMLElement>("[value='4']")?.click();
      type(dialog!.querySelector("textarea")!, text);
    }
    if (form !== "empty" && form !== "chosen" && form !== "hidden")
      requestAnimationFrame(() =>
        (dialog as HTMLFormElement | null)?.requestSubmit(),
      );
  });
}

/** My reviews, or My tickets with "How was it?", with a form that works.
    LabFrame answers it and says what came of it. */
export function LabReviews({
  first,
  form,
  tickets,
}: {
  first: Visit[];
  form?: LabForm;
  tickets?: Omit<React.ComponentProps<typeof MyTicketsView>, "reviews">;
}) {
  const [visits, setVisits] = useState(first);
  useEffect(() => {
    const next = (event: Event) => {
      const { event_id, review } = (
        event as CustomEvent<{ event_id: string; review: OwnRating }>
      ).detail;
      setVisits((now) =>
        now.map((visit) =>
          visit.event_id === event_id
            ? {
                ...visit,
                review: {
                  ...review,
                  hidden_reason: visit.review?.hidden_reason ?? null,
                },
              }
            : visit,
        ),
      );
    };
    window.addEventListener("lab:review", next);
    return () => window.removeEventListener("lab:review", next);
  }, []);
  const started = useRef(false);
  useEffect(() => {
    if (!form || started.current) return;
    started.current = true;
    play(form);
  }, [form]);
  const name = "Nusrat Jahan";
  return tickets ? (
    <MyTicketsView
      {...tickets}
      reviews={{ visits: sortVisits(visits).waiting, name }}
    />
  ) : (
    <MyReviewsView visits={visits} name={name} />
  );
}

export type LabReportForm =
  "empty" | "wrong" | "sending" | "refused" | "sent" | "signed-out";
/** Opens "Report" on the first review of the event's page, and goes on to one of
    its states. */
export function LabReporting({
  step,
  children,
}: {
  step: LabReportForm;
  children: React.ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    [...root.current!.querySelectorAll("button")]
      .find((button) => button.textContent?.startsWith("Report"))
      ?.click();
    requestAnimationFrame(() => {
      const form =
        document.querySelector<HTMLFormElement>("[role=dialog] form");
      if (!form || step === "empty") return;
      if (step !== "wrong") {
        form.querySelector<HTMLElement>("[value=offensive]")?.click();
        form.querySelector("textarea")!.value =
          step === "sending" ? "slow" : step === "refused" ? "refused" : "";
      }
      form.requestSubmit();
    });
  }, [step]);
  return (
    <div ref={root} data-signed-in={step === "signed-out" ? undefined : ""}>
      {children}
    </div>
  );
}
