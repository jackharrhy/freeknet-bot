// Generates images/spinner.png — a placeholder for the spherical spinner.
// Avatar plane is PlaneGeometry(1.2, 1.8) world units (2:3 aspect).
// Top of the image is the top of the avatar (head). The bot will tumble in 3D,
// so the image will be seen from all angles (but always as a flat billboard
// rotated to face the camera).
//
// Replace this PNG to customize. Recommended: 500x750 RGBA with transparent
// background (the material uses alphaTest: 0.5 — fully opaque or fully cut).
//
// Usage: bun run scripts/make-spinner-placeholder.ts

import path from "node:path";
import { newAvatarCanvas, polyline, spiralPoints, AVATAR_WIDTH, AVATAR_HEIGHT } from "@freeknet/png";

const canvas = newAvatarCanvas();

const cx = AVATAR_WIDTH / 2;
const cy = AVATAR_HEIGHT / 2;

// Big purple spiral. Replace this whole image when you want a real spinner design.
const color: [number, number, number] = [80, 30, 200];
polyline(canvas, spiralPoints(cx, cy, 230, 4, 800), 14, color);

// Add a small label box at top so it's clear which way is "up".
canvas.rect(cx - 60, 40, 120, 50, 220, 220, 30);
// Letter "S" written as a filled blob — not great but signals top.
// Use three discs to fake an S shape.
canvas.disc(cx - 20, 65, 18, 30, 30, 30);
canvas.disc(cx + 20, 65, 18, 30, 30, 30);
canvas.disc(cx, 80, 16, 30, 30, 30);
canvas.disc(cx, 50, 16, 30, 30, 30);

const png = canvas.toPNG();
const out = path.resolve(import.meta.dir, "../images/spinner.png");
await Bun.write(out, png);
console.log(`wrote ${path.relative(process.cwd(), out)} (${png.length} bytes, ${AVATAR_WIDTH}x${AVATAR_HEIGHT})`);
console.log(`replace it with any PNG; recommended 500x750 (2:3) with transparent background.`);
