// Asks questions in the terminal, for commands whose answers must not reach a file or the shell history.
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

export const fail = (message) => { console.error(message); process.exit(1); };

/** Returns ask(), and close() for when the questions are over. Ctrl+C before that ends the command. */
export function openTerminal() {
  if (process.argv.length > 2) fail("Run this command with nothing after it. It asks for what it needs.");
  if (!process.stdin.isTTY) fail("Run this in a terminal window and type the answers there.");
  let hidden = false;
  let asking = true;
  const screen = new Writable({ write(chunk, _encoding, done) { if (!hidden) process.stdout.write(chunk); done(); } });
  // No history, or the up arrow would fill in the second password from the first.
  const terminal = createInterface({ input: process.stdin, output: screen, terminal: true, historySize: 0 });
  terminal.on("close", () => { if (asking) fail("\nCancelled. Nothing was changed."); });
  return {
    async ask(question, secret = false) {
      const answer = terminal.question(question);
      hidden = secret;
      const text = await answer;
      hidden = false;
      if (secret) process.stdout.write("\n");
      return text;
    },
    close() { asking = false; terminal.close(); },
  };
}
