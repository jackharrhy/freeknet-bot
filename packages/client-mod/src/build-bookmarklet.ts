// Reads upload-avatar.js, strips comments + extra whitespace, URL-encodes,
// and prints a single javascript: URL you can save as a bookmark.

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const SRC = path.resolve(import.meta.dir, "upload-avatar.js");
const OUT = path.resolve(import.meta.dir, "..", "upload-avatar.bookmarklet.txt");

let code = readFileSync(SRC, "utf8");

// Strip /* ... */ block comments first.
code = code.replace(/\/\*[\s\S]*?\*\//g, "");

// Strip // line comments while preserving strings. Walk char by char so we
// don't mangle `//` that appears inside string literals.
const stripped: string[] = [];
let inStr: string | null = null; // '"' | "'" | "`" | null
for (let i = 0; i < code.length; i++) {
  const c = code[i];
  const prev = code[i - 1];
  if (inStr) {
    stripped.push(c);
    if (c === inStr && prev !== "\\") inStr = null;
    continue;
  }
  if (c === '"' || c === "'" || c === "`") {
    inStr = c;
    stripped.push(c);
    continue;
  }
  if (c === "/" && code[i + 1] === "/") {
    // Skip to end of line.
    while (i < code.length && code[i] !== "\n") i++;
    stripped.push("\n");
    continue;
  }
  stripped.push(c);
}
code = stripped.join("");

// Collapse whitespace.
code = code.replace(/\s+/g, " ").trim();

const bookmarklet = `javascript:${encodeURIComponent(code)}`;

writeFileSync(OUT, bookmarklet);
console.log(`wrote ${OUT}`);
console.log(`size: ${bookmarklet.length} chars`);
console.log("");
console.log("--- bookmarklet (copy entire next line into a bookmark's URL field) ---");
console.log(bookmarklet);
