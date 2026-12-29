import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Suspense } from "react";
import "@fontsource/geist/400.css";
import "@fontsource/geist/500.css";
import "@fontsource/geist/600.css";
import "@fontsource/geist/700.css";
// Split by script, and globals.css puts a smaller file in place of the Bangla
// one. Browsers fetch it only on pages that contain Bangla text.
import "@fontsource-variable/anek-bangla/wdth.css";
import "./globals.css";
import { AssistantButton } from "@/components/assistant-button";
import { Footer } from "@/components/footer";
import { Navigation } from "@/components/navigation";
import { appOrigin } from "@/lib/config";
import { parseTheme, themeColor, themeCookie } from "@/lib/theme";
import { siteHasAssistant } from "@/services/assistant";

export const metadata: Metadata = {
  // Share images need a whole address.
  metadataBase: new URL(appOrigin("http://localhost:3000")),
  title: {
    default: "TixWix | Tickets for events in Bangladesh",
    template: "%s | TixWix",
  },
  description:
    "Discover upcoming events in Dhaka and beyond, or create and publish your next event as an approved organizer.",
};
const currentTheme = async () =>
  parseTheme((await cookies()).get(themeCookie)?.value);
export async function generateViewport(): Promise<Viewport> {
  return { themeColor: themeColor[await currentTheme()] };
}
/** No page waits for it. */
const Assistant = async () => (await siteHasAssistant()) && <AssistantButton />;
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const theme = await currentTheme();
  return (
    <html lang="en" data-theme={theme}>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="fixed top-3 left-4 z-60 -translate-y-20 rounded-md bg-primary px-4 py-3 font-medium text-primary-foreground focus:translate-y-0"
        >
          Skip to content
        </a>
        <Navigation theme={theme} />
        <main id="main" className="flex-1">
          {children}
        </main>
        <Footer />
        <Suspense>
          <Assistant />
        </Suspense>
      </body>
    </html>
  );
}
