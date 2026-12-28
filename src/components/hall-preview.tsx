"use client";

import dynamic from "next/dynamic";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { PreviewBoundary } from "@/components/preview-boundary";
import { SeatMap } from "@/components/seat-map";
import { StadiumPlan, standsInWords } from "@/components/stadium-plan";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { RoomKind } from "@/lib/hall/kinds";
import { layoutHall } from "@/lib/hall/layout";
import { clothFor } from "@/lib/hall/palette";
import type { Inventory, Seat, Section } from "@/lib/reservations";

const Preview = dynamic(() => import("@/components/seat-preview"), {
  ssr: false,
  loading: () => <Skeleton className="h-80 rounded-xl" />,
});

/** A hall that is not on sale here: the host's own draft of it, or the one an
    administrator reviews. The map and the 3D room show the same seats, and a
    seat on the map leads to the view from it. */
export function HallPreview({
  seats,
  sections,
  prices,
  room,
  hint = "Choose a seat to look at the front from there.",
  tools,
  onSeat,
}: {
  seats: Seat[];
  sections: Section[];
  /** Every price, in the order of its colour. */
  prices: Inventory["categories"];
  room: RoomKind;
  /** What choosing a seat on the map does. */
  hint?: string;
  /** Stands beside the tabs while the map shows. */
  tools?: ReactNode;
  /** Takes the seat instead of showing the view from it. */
  onSeat?: (seat: Seat) => void;
}) {
  const [tab, setTab] = useState("map");
  const [seat, setSeat] = useState<string | null>(null);
  const looking = useRef(false);
  /** The map goes away with its seat, so the focus moves to the view. */
  const view = useCallback((node: HTMLDivElement | null) => {
    if (!node || !looking.current) return;
    looking.current = false;
    node.focus();
  }, []);
  const colors = useMemo(() => clothFor(prices.map(({ id }) => id)), [prices]);
  /** What the 3D room shows. It follows a moment later, because each new size
      builds the room again. */
  const [built, setBuilt] = useState({ seats, sections, room });
  useEffect(() => {
    const later = setTimeout(() => setBuilt({ seats, sections, room }), 300);
    return () => clearTimeout(later);
  }, [seats, sections, room]);
  return (
    <Tabs value={tab} onValueChange={setTab}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList aria-label="Ways to see the hall">
          <TabsTrigger value="map">Map</TabsTrigger>
          <TabsTrigger value="hall">3D</TabsTrigger>
        </TabsList>
        {tab === "map" && tools}
      </div>
      <TabsContent value="map" tabIndex={-1}>
        {room === "sports" && (
          <Stands seats={seats} sections={sections} colors={colors} />
        )}
        <SeatMap
          seats={seats}
          sections={sections}
          room={room}
          colors={colors}
          chosen={onSeat || !seat ? [] : [seat]}
          focus={seat}
          compact
          plan={hint}
          onFocus={(next) => setSeat(next.id)}
          onPick={(next) => {
            setSeat(next.id);
            if (onSeat) return onSeat(next);
            looking.current = true;
            setBuilt({ seats, sections, room });
            setTab("hall");
          }}
        />
      </TabsContent>
      <TabsContent value="hall" tabIndex={-1}>
        <div ref={view} tabIndex={-1} className="scroll-my-24 outline-none">
          <PreviewBoundary>
            <Preview
              seat={
                onSeat
                  ? null
                  : (built.seats.find(({ id }) => id === seat) ?? null)
              }
              seats={built.seats}
              sections={built.sections}
              room={built.room}
              categories={prices}
            />
          </PreviewBoundary>
        </div>
      </TabsContent>
    </Tabs>
  );
}
/** Where each stand of a stadium goes, as a drawing and in words. */
function Stands({
  seats,
  sections,
  colors,
}: {
  seats: Seat[];
  sections: Section[];
  colors: Map<string, string>;
}) {
  const layout = useMemo(
    () => layoutHall(seats, "sports", sections),
    [seats, sections],
  );
  return (
    <figure className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-3">
      <StadiumPlan
        layout={layout}
        colorOf={(name) =>
          colors.get(
            seats.find(({ section }) => section === name)?.category_id ?? "",
          )
        }
        className="w-52 shrink-0"
      />
      <figcaption className="max-w-sm flex-1 basis-56 text-sm">
        {standsInWords(layout)}
      </figcaption>
    </figure>
  );
}
