import { spawn } from "node:child_process";
import { standInEnv } from "../support/stand-in-env.mjs";
import { standIn } from "./support";

/** Runs the real worker against the stand-in. It gets only these settings, so
    never the ones of .env.local, and can only send to a fake server here. */
export const runWorker = (site: string, emailPort?: number) =>
  new Promise<{ status: number | null; output: string }>((done) => {
    const worker = spawn(
      process.execPath,
      ["scripts/post-purchase-worker.mjs"],
      {
        env: {
          PATH: process.env.PATH,
          SystemRoot: process.env.SystemRoot,
          ...standInEnv(site, standIn),
          ...(emailPort && {
            TIXWIX_EMAIL_USER: "sender@people.tixwix",
            TIXWIX_EMAIL_PASSWORD: "only for the fake",
            TIXWIX_EMAIL_TEST_PORT: String(emailPort),
          }),
        } as unknown as NodeJS.ProcessEnv,
      },
    );
    let output = "";
    for (const stream of [worker.stdout, worker.stderr])
      stream.on("data", (chunk) => (output += chunk));
    worker.on("close", (status) => done({ status, output }));
  });
