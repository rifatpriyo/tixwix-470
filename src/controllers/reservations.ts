import { z } from "zod";
import { body, endpoint, json, mutationGuard } from "@/controllers/http";
import { requestContext } from "@/services/context";
import { requireViewer } from "@/services/authorization";
import { ReservationService } from "@/services/reservations";
import { ReservationRepository } from "@/repositories/reservations";
import { publicEvents } from "@/services/events";
import { checkoutSchema, seatingSchema } from "@/lib/reservations";
import { layoutSchema } from "@/lib/seating";
import { AppError } from "@/lib/errors";
const uuid = z.string().uuid();
async function workflow(request: Request) {
  const context = await requestContext(request);
  requireViewer(context?.viewer ?? null);
  return new ReservationService(
    new ReservationRepository(context!.db),
    context!.viewer,
  );
}
/** Asked as somebody who is signed out. Only a session that nobody finds that
    way, which can be one of a private event, is asked for once more as the
    person who is here. */
export function availability(request: Request, session: string) {
  return endpoint(async () => {
    const id = uuid.parse(session);
    try {
      return json(
        await new ReservationRepository(publicEvents().db).availability(id),
      );
    } catch (error) {
      if (!(error instanceof AppError) || error.status !== 404) throw error;
      const context = await requestContext(request);
      if (!context) throw error;
      return json(await new ReservationRepository(context.db).availability(id));
    }
  });
}
export function createReservation(request: Request) {
  return endpoint(async () => {
    mutationGuard(request);
    const service = await workflow(request);
    return json(
      {
        reservation: await service.create(
          checkoutSchema.parse(await body(request)),
        ),
      },
      201,
    );
  });
}
export function reservation(request: Request, id: string, release = false) {
  return endpoint(async () => {
    if (release) mutationGuard(request);
    return json({
      reservation: await (await workflow(request)).get(uuid.parse(id), release),
    });
  });
}
const seatingSaved =
  "Seating saved. Refresh the event and submit it for review.";
export function seatingLayout(request: Request, event: string) {
  return endpoint(async () =>
    json({
      seating: await (await workflow(request)).layout(uuid.parse(event)),
    }),
  );
}
/** Takes a whole hall as `layout`, or one section in the older form. */
export function assignSeating(request: Request, event: string) {
  return endpoint(async () => {
    mutationGuard(request);
    const service = await workflow(request);
    const id = uuid.parse(event);
    const input = await body(request);
    if (typeof input === "object" && input && "layout" in input)
      return json({
        message: seatingSaved,
        seating: await service.saveLayout(id, layoutSchema.parse(input)),
      });
    await service.seating(id, seatingSchema.parse(input));
    return json({ message: seatingSaved });
  });
}
