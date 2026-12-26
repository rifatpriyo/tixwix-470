import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { KnowledgeInput } from "@/lib/assistant-schemas";
import type { Database } from "@/lib/domain";
import { AppError, forPeople } from "@/lib/errors";
import { checkoutResult } from "@/repositories/checkout";

type Answer<T> = {
  data: T | null;
  error: { code: string; message: string } | null;
};
/** The database does not have 20270101090000_event_assistant.sql yet. */
const missing = ({ error }: Answer<unknown>) => error?.code === "PGRST202";

export const notReady = () =>
  new AppError(
    503,
    "The assistant is not available right now.",
    "ASSISTANT_UNAVAILABLE",
  );
function result<T>(answer: Answer<T>): T {
  if (missing(answer)) throw notReady();
  const { error } = answer;
  if (error?.code === "PT429" && forPeople(error.message))
    throw new AppError(429, error.message, "TOO_MANY_QUESTIONS");
  return checkoutResult(answer);
}

export class AssistantRepository {
  constructor(private readonly db: SupabaseClient<Database>) {}

  /** Whether the database knows the assistant. Null when it could not be asked.
      Asks for the entries of no event, which it refuses to everybody. */
  async ready(): Promise<boolean | null> {
    const answer = await this.db.rpc("event_knowledge", {
      p_event: "00000000-0000-0000-0000-000000000000",
    });
    if (missing(answer)) return false;
    return ["42501", "P0002"].includes(answer.error?.code ?? "") || null;
  }
  async entries(event: string) {
    return result(await this.db.rpc("event_knowledge", { p_event: event }));
  }
  async save(event: string, { id, ...entry }: KnowledgeInput) {
    return result(
      await this.db.rpc("save_knowledge", {
        p_event: event,
        p_id: id,
        p_kind: entry.kind,
        p_title: entry.title,
        p_body: entry.body,
        p_published: entry.published,
      }),
    );
  }
  async remove(event: string, id: string) {
    return result(
      await this.db.rpc("delete_knowledge", { p_event: event, p_id: id }),
    );
  }
  /** Counts the question and answers with what the database knows about it. */
  async ask(event: string, question: string) {
    return result(
      await this.db.rpc("ask_assistant", {
        p_event: event,
        p_question: question,
      }),
    );
  }
}
