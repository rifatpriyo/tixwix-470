import { expect, test } from "@playwright/test";

// A synthetic camera with permission granted, so only the site's own response
// header can refuse it. check-in.spec.ts replaces getUserMedia and cannot
// notice a policy that blocks the real one.
test.use({
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  },
});
test("the real Permissions-Policy header lets TixWix pages open a camera", async ({
  page,
}) => {
  // Hosts arrive at /check-in by client-side navigation, which keeps the policy
  // of the page they loaded first. Every page has to allow it.
  for (const path of ["/", "/events", "/login"]) {
    const response = await page.goto(path);
    const policy = response!.headers()["permissions-policy"];
    expect(policy).toContain("camera=(self)");
    expect(policy).toContain("microphone=()");
    expect(
      await page.evaluate(async () => {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: true,
        });
        const kinds = stream.getTracks().map((track) => track.kind);
        stream.getTracks().forEach((track) => track.stop());
        return kinds;
      }),
    ).toEqual(["video"]);
  }
});
