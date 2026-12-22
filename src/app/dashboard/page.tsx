import { DashboardView } from "@/components/screens/dashboard-view";
import { ApplicationRepository } from "@/repositories/applications";
import { accountHome } from "@/services/account-home";
import { protectedPage } from "@/services/context";

export const metadata = { title: "My account" };

export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const context = await protectedPage();
  const { viewer, accounts, db } = context;
  // eslint-disable-next-line react-hooks/purity -- rendered once, on the server.
  const now = Date.now();
  const [profile, applications, home, params] = await Promise.all([
    accounts.profile(viewer.id),
    new ApplicationRepository(db).own(viewer.id),
    accountHome(context, now),
    searchParams,
  ]);
  return (
    <DashboardView
      viewer={viewer}
      profile={profile}
      latest={applications[0]}
      home={home}
      now={now}
      denied={params.notice === "access"}
    />
  );
}
