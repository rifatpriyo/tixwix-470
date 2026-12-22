import { protectedPage } from "@/services/context";
import { ApplicationRepository } from "@/repositories/applications";
import { DashboardView } from "@/components/screens/dashboard-view";
export const metadata = { title: "My account" };
export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const { viewer, accounts, db } = await protectedPage();
  const [profile, applications, params] = await Promise.all([
    accounts.profile(viewer.id),
    new ApplicationRepository(db).own(viewer.id),
    searchParams,
  ]);
  return (
    <DashboardView
      viewer={viewer}
      profile={profile}
      latest={applications[0]}
      denied={params.notice === "access"}
    />
  );
}
