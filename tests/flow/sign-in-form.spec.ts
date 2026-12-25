import { expect, test } from "@playwright/test";
import { onlyTheStandIn } from "./support";

// Somebody can be faster than the page's script. Their email and password must
// not end up in the address then, nor in the history and the logs behind it.
test.beforeAll(({ request }) => onlyTheStandIn(request));

const secret = "Not-For-The-Address-1";
const email = "too.early@example.test";
for (const path of ["/login", "/register"])
  for (const [how, javaScriptEnabled] of [
    ["with the script blocked", true],
    ["without JavaScript", false],
  ] as const)
    test(`${path} keeps the password out of the address, ${how}`, async ({
      browser,
      baseURL,
    }) => {
      const context = await browser.newContext({ baseURL, javaScriptEnabled });
      const page = await context.newPage();
      await page.route(/\.js(\?|$)/, (route) => route.abort());
      const asked: string[] = [];
      page.on("request", (request) => asked.push(request.url()));
      await page.goto(path);
      const form = page
        .locator("form")
        .filter({ has: page.locator("input[type=password]") });
      if (path === "/register")
        await form.getByLabel(/name/i).first().fill("Too Early");
      await form.getByLabel("Email address").fill(email);
      for (const field of await form.locator("input[type=password]").all())
        await field.fill(secret);
      const sent = page.waitForRequest(
        (request) => request.isNavigationRequest(),
        { timeout: 10_000 },
      );
      await form.locator("button[type=submit], button:not([type])").click();
      // The form was sent, but in the body.
      expect((await sent).method()).toBe("POST");
      await page.waitForLoadState();
      for (const address of [...asked, page.url()])
        for (const part of [secret, email, encodeURIComponent(email)])
          expect(address).not.toContain(part);
      await context.close();
    });
