import { body, endpoint, json, mutationGuard } from "@/controllers/http";
import { checkoutPointsSchema, idSchema } from "@/lib/checkout";
import {
  answerSchema,
  continueComplaintSchema,
  decideComplaintSchema,
  openComplaintSchema,
} from "@/lib/complaint-schemas";
import { AppError } from "@/lib/errors";
import { AftercareRepository } from "@/repositories/aftercare";
import { AftercareService } from "@/services/aftercare";
import { requestContext } from "@/services/context";

/** Every request here changes something, and is about one booking or one case. */
const change = (
  request: Request,
  id: string,
  work: (
    service: AftercareService,
    id: string,
    input: unknown,
  ) => Promise<object>,
  status = 200,
) =>
  endpoint(async () => {
    mutationGuard(request);
    const context = await requestContext(request);
    if (!context)
      throw new AppError(401, "Sign in to continue.", "UNAUTHENTICATED");
    const service = new AftercareService(
      new AftercareRepository(context.db),
      context.viewer,
    );
    return json(
      await work(service, idSchema.parse(id), await body(request)),
      status,
    );
  });

export const checkoutPoints = (request: Request, booking: string) =>
  change(request, booking, async (service, id, input) => ({
    reservation: await service.applyPoints(
      id,
      checkoutPointsSchema.parse(input).points,
    ),
  }));
export const openComplaint = (request: Request, booking: string) =>
  change(
    request,
    booking,
    async (service, id, input) => ({
      complaint: await service.openComplaint(
        id,
        openComplaintSchema.parse(input),
      ),
    }),
    201,
  );
export const continueComplaint = (request: Request, complaint: string) =>
  change(request, complaint, async (service, id, input) => ({
    complaint: await service.continueComplaint(
      id,
      continueComplaintSchema.parse(input),
    ),
  }));
export const answerComplaint = (request: Request, complaint: string) =>
  change(request, complaint, async (service, id, input) => ({
    complaint: await service.answerComplaint(
      id,
      answerSchema.parse(input).body,
    ),
  }));
export const decideComplaint = (request: Request, complaint: string) =>
  change(request, complaint, async (service, id, input) => ({
    complaint: await service.decideComplaint(
      id,
      decideComplaintSchema.parse(input),
    ),
  }));
