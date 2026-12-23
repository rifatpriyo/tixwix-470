import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

/** Every fault axe finds on the page, of any severity, in a readable form. */
export async function faults(page: Page, without: string[] = []) {
  const { violations } = await new AxeBuilder({ page })
    // The development server's own button.
    .exclude("nextjs-portal")
    .disableRules(without)
    .analyze();
  return violations.flatMap(({ id, impact, nodes }) =>
    nodes.map(({ target, failureSummary }) => ({
      id,
      impact,
      target: target.join(" "),
      failureSummary,
    })),
  );
}
