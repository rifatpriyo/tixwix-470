import { HostApplicationView } from "@/components/screens/host-application-view";
import { ApplicationRepository } from "@/repositories/applications";
import { ApplicationService } from "@/services/applications";
import { protectedPage } from "@/services/context";

export const metadata = { title: "Host application" };

export default async function HostApplicationPage() {
  const { db, viewer } = await protectedPage();
  const { application, applications, reviews } = await new ApplicationService(
    new ApplicationRepository(db),
    viewer,
  ).own();
  return (
    <HostApplicationView
      email={viewer.email}
      approved={
        viewer.roles.includes("host") || application?.status === "approved"
      }
      application={application}
      applications={applications}
      reviews={reviews}
    />
  );
}
