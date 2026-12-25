import { spawn } from "node:child_process";

/** Runs a real command as in a terminal, and types each answer when its question appears. "\u0003" is Ctrl+C. */
export function runInTerminal(script: string, answers: string[], { args = [] as string[], tty = true, env = {} as Record<string, string> } = {}) {
  const asTerminal = "data:text/javascript,process.stdin.isTTY=true;process.stdin.setRawMode=()=>process.stdin";
  const child = spawn(process.execPath, [...(tty ? ["--import", asTerminal] : []), script, ...args], { env: { ...process.env, ...env } });
  let output = "";
  let asked = 0;
  const read = (chunk: Buffer) => {
    output += chunk.toString();
    if ((output.match(/(address|username|as you type\)|again|save it): /g) ?? []).length > asked && asked < answers.length) child.stdin.write(answers[asked++]! + (answers[asked - 1] === "\u0003" ? "" : "\r"));
  };
  child.stdout.on("data", read);
  child.stderr.on("data", read);
  return new Promise<{ status: number | null; output: string }>((resolve) => child.on("close", (status) => resolve({ status, output })));
}
