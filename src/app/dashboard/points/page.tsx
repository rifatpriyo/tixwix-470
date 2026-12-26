import { AftercareNotReady } from "@/components/screens/aftercare-not-ready";
import { PointsView } from "@/components/screens/points-view";
import { pageSchema, pageSize } from "@/lib/checkout";
import { AftercareRepository } from "@/repositories/aftercare";
import { AftercareService, unlessMissing } from "@/services/aftercare";
import { protectedPage } from "@/services/context";

export const metadata = { title: "My points" };

export default async function MyPoints({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { db, viewer } = await protectedPage("customer");
  const page = pageSchema.catch(1).parse((await searchParams).page);
  const points = await unlessMissing(
    new AftercareService(new AftercareRepository(db), viewer).myPoints(page),
  );
  if (!points)
    return (
      <AftercareNotReady
        title="My points"
        what="Points"
        back={{ href: "/dashboard", label: "Back to your account" }}
      />
    );
  return (
    <PointsView
      points={{ ...points, entries: points.entries.slice(0, pageSize) }}
      page={page}
      more={points.entries.length > pageSize}
    />
  );
}
