// A mail server on this computer that takes every email and sends none on, so
// that no test needs Gmail or an account there.
import net from "node:net";

export async function fakeSmtp() {
  /** What arrived, as it was sent. */
  const emails = [];
  const server = net.createServer((socket) => {
    let buffer = "";
    let to = [];
    let reading = false;
    const say = (line) => socket.write(`${line}\r\n`);
    socket.on("error", () => {});
    socket.on("data", (chunk) => {
      buffer += chunk;
      for (;;) {
        const end = reading ? "\r\n.\r\n" : "\r\n";
        const at = buffer.indexOf(end);
        if (at < 0) return;
        const part = buffer.slice(0, at);
        buffer = buffer.slice(at + end.length);
        if (reading) {
          reading = false;
          emails.push({ to, source: part.replace(/^\.\./gm, ".") });
          to = [];
          say("250 Taken");
        } else if (/^EHLO/i.test(part)) {
          say("250-fake");
          say("250 AUTH PLAIN");
        } else if (/^AUTH PLAIN/i.test(part)) say("235 Hello");
        else if (/^RCPT TO:/i.test(part)) {
          to.push(part.match(/<(.*)>/)[1]);
          say("250 Ok");
        } else if (/^DATA/i.test(part)) {
          reading = true;
          say("354 Go on");
        } else if (/^QUIT/i.test(part)) socket.end("221 Bye\r\n");
        else say("250 Ok");
      }
    });
    say("220 fake");
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  return {
    emails,
    port: server.address().port,
    close: () => new Promise((closed) => server.close(closed)),
  };
}
