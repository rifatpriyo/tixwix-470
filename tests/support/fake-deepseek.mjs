// Answers in place of DeepSeek, on this computer, so that no test needs the real
// one or its key. It does not understand anything: it finds the source whose
// title shares a word with the question.
//   node tests/support/fake-deepseek.mjs <port>
import http from "node:http";
import { pathToFileURL } from "node:url";

/** `reply` gets what the site sent, and answers with the text of the model, or
    with a number for a status that is not 200. */
export async function fakeDeepSeek(reply, port = 0) {
  const calls = [];
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    if (request.method !== "POST") return response.end("ready");
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    calls.push({ body, authorization: request.headers.authorization });
    const answer = reply(body);
    const refused = typeof answer === "number";
    response.writeHead(refused ? answer : 200, {
      "Content-Type": "application/json",
    });
    response.end(
      JSON.stringify(
        refused
          ? { error: { message: "No." } }
          : { choices: [{ message: { role: "assistant", content: answer } }] },
      ),
    );
  });
  await new Promise((ready) => server.listen(port, "127.0.0.1", ready));
  return {
    calls,
    url: `http://127.0.0.1:${server.address().port}/chat/completions`,
    close: () => new Promise((closed) => server.close(closed)),
  };
}

const words = (text) => text.toLowerCase().match(/\p{L}{4,}/gu) ?? [];
function byWords({ messages }) {
  const { sources, question } = JSON.parse(messages.at(-1).content);
  const asked = words(question);
  const found = sources.find(({ title }) =>
    words(title).some((word) => asked.includes(word)),
  );
  return JSON.stringify({
    answer: found ? `It says: ${found.text}` : "That is not covered.",
    sources: found ? [found.number] : [],
    suggestion: asked.includes("refund") ? "refund" : "none",
  });
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  await fakeDeepSeek(byWords, Number(process.argv[2]));
