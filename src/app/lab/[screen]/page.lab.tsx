import { notFound } from "next/navigation";
import { LabFrame } from "../lab-frame";
import { screens } from "../screens";

export const metadata = { title: "Design lab" };

export default async function LabScreen({
  params,
  searchParams,
}: {
  params: Promise<{ screen: string }>;
  searchParams: Promise<{ slug?: string }>;
}) {
  const { screen } = await params;
  if (!Object.hasOwn(screens, screen)) notFound();
  return (
    <LabFrame>{screens[screen].render((await searchParams).slug)}</LabFrame>
  );
}
