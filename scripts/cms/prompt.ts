import { createInterface } from "node:readline";
import { Writable } from "node:stream";

/** Asks a question in the terminal; `hidden` answers are not echoed. */
export function ask(question: string, hidden = false): Promise<string> {
  let muted = false;
  const output = new Writable({
    write(chunk, _enc, done) {
      if (!muted) process.stdout.write(chunk);
      done();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer);
    });
    muted = hidden;
  });
}

/** A message safe to print: database errors list the query's values (a PIN hash) after "params:". */
export const safeMessage = (e: unknown) => (e instanceof Error ? e.message.split(/\s*params:/)[0] : String(e));
