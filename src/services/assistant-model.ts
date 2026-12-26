import "server-only";
import { notReady } from "@/repositories/assistant";

// The only file that knows which company answers. Another provider needs another
// askModel, and another name in src/lib/assistant.ts for the note on the page.

/** Without a key there is no assistant anywhere on the site. */
export const modelConfigured = () => !!process.env.DEEPSEEK_API_KEY;

/** Sends instructions and one message, and answers with the text that comes
    back. It should be JSON, but nobody has checked that yet. */
export async function askModel(
  instructions: string,
  message: string,
  signal: AbortSignal,
): Promise<string> {
  const url =
    process.env.DEEPSEEK_API_URL || "https://api.deepseek.com/chat/completions";
  let reply: Response;
  let answer: { choices?: { message?: { content?: unknown } }[] };
  try {
    reply = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.DEEPSEEK_MODEL || "deepseek-flash",
        // It thinks unless it is told not to.
        thinking: { type: "disabled" },
        response_format: { type: "json_object" },
        max_tokens: 700,
        messages: [
          { role: "system", content: instructions },
          { role: "user", content: message },
        ],
      }),
      cache: "no-store",
      signal,
    });
    if (reply.ok) answer = await reply.json();
  } catch (error) {
    // Too slow, or not reached. The name says which, and holds nothing else.
    console.error(
      "The assistant's model did not answer",
      error instanceof Error ? error.name : "UnknownError",
    );
    throw notReady();
  }
  if (!reply.ok) {
    // 401 is a wrong key, 402 no credit, 429 too many requests.
    console.error("The assistant's model refused", reply.status);
    throw notReady();
  }
  const content = answer!.choices?.[0]?.message?.content;
  return typeof content === "string" ? content : "";
}
