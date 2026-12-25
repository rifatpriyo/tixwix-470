import "server-only";
import { EventRepository } from "@/repositories/events";
import type { requestContext } from "@/services/context";
import { publicEvents } from "@/services/events";

type Context = Awaited<ReturnType<typeof requestContext>>;

/** A published event that this visitor may see, and the way to read more of it.
    A public one is always read as somebody who is signed out. Only when there is
    none does the visitor's own sign-in count: it opens a private event to its
    guests, its host and administrators. The database decides both times. */
export async function visibleEvent(
  slug: string,
  context: () => Promise<Context>,
) {
  const everybody = publicEvents();
  const event = await everybody.find(slug, true);
  if (event) return { event, repository: everybody };
  const own = await context();
  if (!own) return null;
  const repository = new EventRepository(own.db);
  const found = await repository.find(slug, true);
  return found && { event: found, repository };
}
