import { body, endpoint, json, mutationGuard } from "@/controllers/http";
import {
  deleteKnowledgeSchema,
  questionSchema,
  saveKnowledgeSchema,
} from "@/lib/assistant-schemas";
import { idSchema } from "@/lib/checkout";
import { AppError } from "@/lib/errors";
import { AssistantService } from "@/services/assistant";
import { requestContext } from "@/services/context";
import { visibleEvent } from "@/services/visible-event";

async function workflow(request: Request) {
  mutationGuard(request);
  const context = await requestContext(request);
  if (!context)
    throw new AppError(401, "Sign in to continue.", "UNAUTHENTICATED");
  return { context, service: new AssistantService(context) };
}

/** Without a slug the question comes from a page that is about no event. */
export function askAssistant(request: Request, slug?: string) {
  return endpoint(async () => {
    const { context, service } = await workflow(request);
    const input = questionSchema.parse(await body(request));
    if (slug === undefined) return json(await service.ask(null, input));
    const found = await visibleEvent(slug, async () => context);
    if (!found) throw new AppError(404, "Event unavailable.", "NOT_FOUND");
    return json(await service.ask(found.event, input));
  });
}
export function saveKnowledge(request: Request, event: string) {
  return endpoint(async () => {
    const { service } = await workflow(request);
    const input = saveKnowledgeSchema.parse(await body(request));
    return json(
      { entry: await service.save(idSchema.parse(event), input) },
      input.id ? 200 : 201,
    );
  });
}
export function deleteKnowledge(request: Request, event: string, id: string) {
  return endpoint(async () => {
    const { service } = await workflow(request);
    deleteKnowledgeSchema.parse(await body(request));
    return json({
      deleted: await service.remove(idSchema.parse(event), idSchema.parse(id)),
    });
  });
}
