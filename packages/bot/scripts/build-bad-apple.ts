// One-shot script: read the unzipped Bad Apple ASCII frames from disk,
// downsample each to fit in a single chat message (<=120 chars including
// newlines), and emit a single JSON file the runtime bot can load.
//
// Usage:
//   bun run scripts/build-bad-apple.ts <input-frames-dir> [output-json]
// e.g.
//   bun run scripts/build-bad-apple.ts /tmp/badapple/ASCIIframes

import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const SRC_DIR = process.argv[2];
const OUT_FILE = process.argv[3] ?? path.resolve(import.meta.dir, "../data/bad-apple.json");
const TOTAL_SECONDS = 219; // matches the original script
// Output dimensions. 14 cols * 8 rows + 7 newlines = 119 chars (<=120 limit).
const OUT_W = 14;
const OUT_H = 8;
// Sample every N-th frame to get to a reasonable playback rate.
// The source has 6572 frames over 219s ≈ 30fps. Step=6 gives ~5fps.
const STEP = 6;

if (!SRC_DIR) {
  console.error("usage: bun run scripts/build-bad-apple.ts <input-frames-dir> [output-json]");
  process.exit(1);
}

// Source character palette ordered light -> dark. Anything else (incl space)
// counts as "off". Found in the source frames: ' .-:=+*#%@' (some variations).
const DARKNESS: Record<string, number> = {
  " ": 0,
  ".": 0.1,
  "-": 0.15,
  ":": 0.2,
  "=": 0.3,
  "+": 0.4,
  "*": 0.55,
  "#": 0.7,
  "%": 0.85,
  "@": 1.0,
};

// Output palette, light -> dark (8 levels).
const OUT_CHARS = [" ", ".", ":", "+", "*", "#", "%", "@"];

function darkness(ch: string): number {
  return DARKNESS[ch] ?? 0;
}

function downsample(frame: string): string {
  // Parse to a 2D array of darkness values.
  const lines = frame.split("\n").filter((l) => l.length > 0);
  const inH = lines.length;
  const inW = lines.reduce((m, l) => Math.max(m, l.length), 0);
  if (inH === 0 || inW === 0) return " ".repeat(OUT_W * OUT_H).match(/.{1,14}/g)!.join("\n");

  const rowBlock = inH / OUT_H;
  const colBlock = inW / OUT_W;
  const outLines: string[] = [];
  for (let oy = 0; oy < OUT_H; oy++) {
    let row = "";
    for (let ox = 0; ox < OUT_W; ox++) {
      // Average darkness over this source block.
      const y0 = Math.floor(oy * rowBlock);
      const y1 = Math.max(y0 + 1, Math.floor((oy + 1) * rowBlock));
      const x0 = Math.floor(ox * colBlock);
      const x1 = Math.max(x0 + 1, Math.floor((ox + 1) * colBlock));
      let sum = 0;
      let count = 0;
      for (let y = y0; y < y1 && y < inH; y++) {
        const line = lines[y];
        for (let x = x0; x < x1 && x < line.length; x++) {
          sum += darkness(line[x]);
          count++;
        }
      }
      const avg = count > 0 ? sum / count : 0;
      const idx = Math.min(OUT_CHARS.length - 1, Math.round(avg * (OUT_CHARS.length - 1)));
      row += OUT_CHARS[idx];
    }
    outLines.push(row);
  }
  return outLines.join("\n");
}

async function main(): Promise<void> {
  const allFiles = (await readdir(SRC_DIR)).filter((f) => f.endsWith(".txt")).sort();
  console.log(`found ${allFiles.length} source frames in ${SRC_DIR}`);

  const sampled: string[] = [];
  for (let i = 0; i < allFiles.length; i += STEP) {
    sampled.push(allFiles[i]);
  }
  console.log(`sampling every ${STEP} -> ${sampled.length} output frames`);

  const frames: string[] = [];
  let maxLen = 0;
  for (let i = 0; i < sampled.length; i++) {
    const text = await readFile(path.join(SRC_DIR, sampled[i]), "utf8");
    const out = downsample(text);
    if (out.length > 120) {
      throw new Error(`frame ${i} encoded length ${out.length} exceeds 120`);
    }
    if (out.length > maxLen) maxLen = out.length;
    frames.push(out);
    if (i % 200 === 0) {
      console.log(`  ${i}/${sampled.length} (max len so far: ${maxLen})`);
    }
  }

  const frameMs = (TOTAL_SECONDS * 1000) / frames.length;
  const out = {
    width: OUT_W,
    height: OUT_H,
    totalSeconds: TOTAL_SECONDS,
    frameMs,
    frameCount: frames.length,
    frames,
  };
  await writeFile(OUT_FILE, JSON.stringify(out));
  console.log(
    `wrote ${OUT_FILE}: ${frames.length} frames, ${frameMs.toFixed(1)}ms per frame, ` +
      `max frame length ${maxLen} chars`,
  );

  console.log("\nsample frame (middle of video):");
  console.log(frames[Math.floor(frames.length / 2)]);
}

await main();
