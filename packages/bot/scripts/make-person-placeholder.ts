// Generates images/person.png — a placeholder "person" silhouette to swap
// out with a funny PNG. Demonstrates the expected orientation and dimensions
// so a manual replacement still aligns with the avatar plane.
//
// Avatar plane is PlaneGeometry(1.2, 1.8) in world units (2:3 aspect).
// The client reads any size image and stretches it onto that plane.
// Image coordinates: (0,0) is top-left, top of image = top of avatar (head).
// Material uses alphaTest: 0.5, so transparent pixels are cut out (no partial
// transparency).
//
// Usage: bun run scripts/make-person-placeholder.ts

import path from "node:path";
import { newAvatarCanvas, AVATAR_WIDTH, AVATAR_HEIGHT } from "@freeknet/png";

const canvas = newAvatarCanvas();
const W = AVATAR_WIDTH;

// Colors
const skin: [number, number, number] = [230, 195, 165];
const shirt: [number, number, number] = [70, 110, 180];
const pants: [number, number, number] = [60, 60, 80];
const hair: [number, number, number] = [60, 40, 30];
const shoe: [number, number, number] = [30, 30, 30];

const cx = W / 2;

// Head (top of image — UV maps to top of avatar)
const headY = 130;
const headR = 75;
canvas.disc(cx, headY, headR, skin[0], skin[1], skin[2]);
// Hair: cap covering top half of head
for (let y = headY - headR - 10; y < headY; y++) {
  for (let x = cx - headR; x < cx + headR; x++) {
    const dx = x - cx;
    const dy = y - headY;
    if (dx * dx + dy * dy <= headR * headR && dy < -5) {
      canvas.setPixel(x, y, hair[0], hair[1], hair[2]);
    }
  }
}
// Eyes
canvas.disc(cx - 22, headY - 5, 5, 30, 30, 30);
canvas.disc(cx + 22, headY - 5, 5, 30, 30, 30);

// Torso: filled rectangle
const torsoTop = headY + headR + 5;
const torsoBottom = torsoTop + 240;
const torsoHalfW = 95;
canvas.rect(cx - torsoHalfW, torsoTop, torsoHalfW * 2, torsoBottom - torsoTop, shirt[0], shirt[1], shirt[2]);

// Arms
const armTop = torsoTop + 10;
const armBottom = torsoBottom - 30;
const armW = 35;
canvas.rect(cx - torsoHalfW - armW, armTop, armW, armBottom - armTop, shirt[0], shirt[1], shirt[2]);
canvas.rect(cx + torsoHalfW, armTop, armW, armBottom - armTop, shirt[0], shirt[1], shirt[2]);
// Hands
canvas.disc(cx - torsoHalfW - armW / 2, armBottom + 10, 22, skin[0], skin[1], skin[2]);
canvas.disc(cx + torsoHalfW + armW / 2, armBottom + 10, 22, skin[0], skin[1], skin[2]);

// Pants: filled rectangles for each leg
const pantsTop = torsoBottom;
const pantsBottom = pantsTop + 220;
const legW = 60;
canvas.rect(cx - torsoHalfW + 5, pantsTop, legW, pantsBottom - pantsTop, pants[0], pants[1], pants[2]);
canvas.rect(cx + torsoHalfW - 5 - legW, pantsTop, legW, pantsBottom - pantsTop, pants[0], pants[1], pants[2]);

// Shoes (bottom of image — UV maps to feet, ground level)
const shoeY = pantsBottom;
const shoeH = 30;
canvas.rect(cx - torsoHalfW, shoeY, legW + 10, shoeH, shoe[0], shoe[1], shoe[2]);
canvas.rect(cx + torsoHalfW - legW - 10, shoeY, legW + 10, shoeH, shoe[0], shoe[1], shoe[2]);

const png = canvas.toPNG();
const out = path.resolve(import.meta.dir, "../images/person.png");
await Bun.write(out, png);
console.log(`wrote ${path.relative(process.cwd(), out)} (${png.length} bytes, ${W}x${AVATAR_HEIGHT})`);
console.log(`replace it with any PNG; recommended 500x750 (2:3) with transparent background.`);
console.log(`top of image = head, bottom = feet.`);
