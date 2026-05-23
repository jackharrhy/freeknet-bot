// Dumps each bot's drawing as a PNG into ./previews/ so you can eyeball them
// before pointing the bots at the server.

import { mkdir } from "node:fs/promises";
import path from "node:path";
import { drawStar, drawSmiley, drawHeart, drawSpiral, drawStick, drawApple } from "./drawings";

const items: Array<[string, () => { toPNG(): Uint8Array }]> = [
  ["star", drawStar],
  ["smiley", drawSmiley],
  ["heart", drawHeart],
  ["spiral", drawSpiral],
  ["stick", drawStick],
  ["apple", drawApple],
];

const outDir = path.resolve(import.meta.dir, "../previews");
await mkdir(outDir, { recursive: true });
for (const [name, make] of items) {
  const png = make().toPNG();
  const file = path.join(outDir, `${name}.png`);
  await Bun.write(file, png);
  console.log(`wrote ${path.relative(process.cwd(), file)} (${png.length} bytes)`);
}
