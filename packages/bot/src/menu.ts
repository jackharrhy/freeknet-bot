// Interactive variant picker. Prints the variants, asks for one (number or
// name), then runs bot.ts inline with that variant so Ctrl-C still works.

import { spawn } from "node:child_process";
import { VARIANTS, DEFAULT_VARIANT } from "./variants";

function printList(): { names: string[]; nameWidth: number } {
  const names = Object.keys(VARIANTS);
  const nameWidth = names.reduce((m, n) => Math.max(m, n.length), 0);
  console.log("\nAvailable variants:\n");
  names.forEach((name, i) => {
    const marker = name === DEFAULT_VARIANT ? "*" : " ";
    const num = String(i + 1).padStart(2, " ");
    console.log(`  ${marker} ${num}) ${name.padEnd(nameWidth)}  ${VARIANTS[name].description}`);
  });
  console.log(`\n  * = default. Run directly: pnpm --filter @freeknet/bot run-variant <name>\n`);
  return { names, nameWidth };
}

async function prompt(question: string): Promise<string> {
  process.stdout.write(question);
  for await (const line of console as unknown as AsyncIterable<string>) {
    return line.trim();
  }
  return "";
}

function resolveChoice(input: string, names: string[]): string | null {
  if (!input) return DEFAULT_VARIANT;
  // Numeric choice
  const n = Number(input);
  if (Number.isInteger(n) && n >= 1 && n <= names.length) {
    return names[n - 1];
  }
  // Exact name match
  if (names.includes(input)) return input;
  // Prefix match (e.g. "bad" -> "bad-apple") if unambiguous
  const matches = names.filter((n) => n.startsWith(input));
  if (matches.length === 1) return matches[0];
  return null;
}

async function main(): Promise<void> {
  const { names } = printList();

  const choice = await prompt(`Pick a variant [1-${names.length}] (default: ${DEFAULT_VARIANT}): `);
  const variant = resolveChoice(choice, names);
  if (!variant) {
    console.error(`\ndidn't recognize "${choice}". exiting.`);
    process.exit(1);
  }

  console.log(`\nlaunching ${variant}...\n`);

  // Run bot.ts inline; inherit stdio so logs show up and Ctrl-C works.
  const botScript = new URL("./bot.ts", import.meta.url).pathname;
  const child = spawn("bun", ["run", botScript, variant], { stdio: "inherit" });
  child.on("exit", (code) => process.exit(code ?? 0));
  // Forward signals so Ctrl-C cleanly shuts the child down.
  for (const sig of ["SIGINT", "SIGTERM"] as const) {
    process.on(sig, () => child.kill(sig));
  }
}

await main();
