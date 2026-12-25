"use client";

import { useEffect, useState } from "react";
import { AdminReviewsView } from "@/components/screens/admin-reviews-view";
import type { CaseList, RatingCase } from "@/lib/ratings";

/** Reported reviews with buttons that work: what LabFrame answers changes the
    list, as the database would. */
export function LabCases({
  first,
  list,
}: {
  first: RatingCase[];
  list: CaseList;
}) {
  const [cases, setCases] = useState(first);
  useEffect(() => {
    const next = (event: Event) => {
      const change = (event as CustomEvent<Partial<RatingCase>>).detail;
      setCases((now) =>
        change.version
          ? now.map((one) =>
              one.id === change.id
                ? { ...one, ...change, updated_at: new Date().toISOString() }
                : one,
            )
          : now.filter(({ id }) => id !== change.id),
      );
    };
    window.addEventListener("lab:case", next);
    return () => window.removeEventListener("lab:case", next);
  }, []);
  return <AdminReviewsView cases={cases} list={list} />;
}
