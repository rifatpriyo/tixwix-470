import { body, endpoint, json, mutationGuard } from "@/controllers/http";
import { idSchema, pageSchema, pageSize } from "@/lib/checkout";
import { AppError } from "@/lib/errors";
import {
  invitationAnswerSchema,
  inviteSchema,
  withdrawSchema,
} from "@/lib/guest-schemas";
import { GuestRepository } from "@/repositories/guests";
import { requestContext } from "@/services/context";
import { GuestService } from "@/services/guests";

async function workflow(request: Request) {
  const context = await requestContext(request);
  if (!context)
    throw new AppError(401, "Sign in to continue.", "UNAUTHENTICATED");
  return new GuestService(new GuestRepository(context.db), context.viewer);
}

export function eventGuests(request: Request, event: string) {
  return endpoint(async () => {
    const service = await workflow(request);
    const page = pageSchema.parse(
      new URL(request.url).searchParams.get("page") ?? undefined,
    );
    const { guests, ...places } = await service.list(
      idSchema.parse(event),
      page,
    );
    return json({
      ...places,
      guests: guests.slice(0, pageSize),
      page,
      has_more: guests.length > pageSize,
    });
  });
}
export function inviteGuest(request: Request, event: string) {
  return endpoint(async () => {
    mutationGuard(request);
    const service = await workflow(request);
    const input = inviteSchema.parse(await body(request));
    return json(
      { invitation: await service.invite(idSchema.parse(event), input) },
      201,
    );
  });
}
export function withdrawInvitation(request: Request, id: string) {
  return endpoint(async () => {
    mutationGuard(request);
    const service = await workflow(request);
    withdrawSchema.parse(await body(request));
    return json({ invitation: await service.withdraw(idSchema.parse(id)) });
  });
}
export function answerInvitation(request: Request, id: string) {
  return endpoint(async () => {
    mutationGuard(request);
    const service = await workflow(request);
    const { action } = invitationAnswerSchema.parse(await body(request));
    return json({
      invitation: await service.respond(idSchema.parse(id), action),
    });
  });
}
