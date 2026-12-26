import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { WorkspaceFrame } from "@/components/workspace-frame";
import { WorkspaceNav } from "@/components/workspace-nav";
import { workspaceGroups } from "@/lib/navigation";
import { showsAftercare } from "@/services/aftercare";
import { pageContext } from "@/services/context";
import { showsPayouts } from "@/services/payouts";

async function Menu() {
  const context = await pageContext();
  return (
    context && (
      <WorkspaceNav
        groups={workspaceGroups(
          context.viewer.roles,
          ...(await Promise.all([
            showsPayouts(context),
            showsAftercare(context),
          ])),
        )}
      />
    )
  );
}

/** The layout of every private section. The menu only shows the way: every page
    checks access on its own. It waits in its own boundary, so that the page
    does not have to wait for it. */
export default function Workspace({ children }: { children: React.ReactNode }) {
  return (
    <WorkspaceFrame
      nav={
        <Suspense fallback={<Skeleton className="h-12 lg:h-60" />}>
          <Menu />
        </Suspense>
      }
    >
      {children}
    </WorkspaceFrame>
  );
}
