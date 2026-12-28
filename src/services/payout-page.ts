import "server-only";
import { notFound } from "next/navigation";
import { idSchema } from "@/lib/checkout";
import type { Role } from "@/lib/domain";
import { AppError } from "@/lib/errors";
import { PayoutRepository } from "@/repositories/payouts";
import { protectedPage } from "@/services/context";
import { PayoutService } from "@/services/payouts";

/** The payout of a page's address, or the page that says there is none. */
export async function payoutOfPage(
  role: Role,
  params: Promise<{ id: string }>,
) {
  const { db, viewer } = await protectedPage(role);
  const parsed = idSchema.safeParse((await params).id);
  if (!parsed.success) notFound();
  return new PayoutService(new PayoutRepository(db), viewer)
    .details(parsed.data)
    .catch((error: unknown) => {
      if (
        error instanceof AppError &&
        (error.status === 404 || error.code === "PAYOUTS_UNAVAILABLE")
      )
        notFound();
      throw error;
    });
}
