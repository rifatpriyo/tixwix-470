import { body, endpoint, json, mutationGuard } from "@/controllers/http";
import { idSchema, pageSchema, pageSize } from "@/lib/checkout";
import { AppError } from "@/lib/errors";
import { offerSchema, transferActionSchema } from "@/lib/transfer-schemas";
import { TransferRepository } from "@/repositories/transfers";
import { requestContext } from "@/services/context";
import { TransferService } from "@/services/transfers";

async function workflow(request: Request) {
  const context = await requestContext(request);
  if (!context)
    throw new AppError(401, "Sign in to continue.", "UNAUTHENTICATED");
  return new TransferService(
    new TransferRepository(context.db),
    context.viewer,
  );
}

export function offerTicket(request: Request, ticket: string) {
  return endpoint(async () => {
    mutationGuard(request);
    const service = await workflow(request);
    const { email } = offerSchema.parse(await body(request));
    return json(
      { transfer: await service.offer(idSchema.parse(ticket), email) },
      201,
    );
  });
}

export function receivedTickets(request: Request) {
  return endpoint(async () => {
    const service = await workflow(request);
    const page = pageSchema.parse(
      new URL(request.url).searchParams.get("page") ?? undefined,
    );
    const { offers, tickets } = await service.received(page);
    return json({
      offers,
      tickets: tickets.slice(0, pageSize),
      page,
      has_more: tickets.length > pageSize,
    });
  });
}

export function getTransfer(request: Request, id: string) {
  return endpoint(async () => {
    const service = await workflow(request);
    return json({ transfer: await service.find(idSchema.parse(id)) });
  });
}

export function answerTransfer(request: Request, id: string) {
  return endpoint(async () => {
    mutationGuard(request);
    const service = await workflow(request);
    const { action } = transferActionSchema.parse(await body(request));
    return json({
      transfer: await service.respond(idSchema.parse(id), action),
    });
  });
}
