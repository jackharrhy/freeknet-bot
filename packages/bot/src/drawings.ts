import { Canvas, newAvatarCanvas, polyline, spiralPoints, AVATAR_WIDTH, AVATAR_HEIGHT } from "@freeknet/png";

const W = AVATAR_WIDTH;
const H = AVATAR_HEIGHT;

type RGB = [number, number, number];

/** Five-pointed star traced as one continuous stroke. */
export function drawStar(color: RGB = [220, 30, 60]): Canvas {
  const c = newAvatarCanvas();
  const cx = W / 2;
  const cy = H / 2;
  const r = 240;
  const pts: Array<[number, number]> = [];
  // Visiting indices 0,2,4,1,3,0 in order traces a star with a single line.
  const order = [0, 2, 4, 1, 3, 0];
  for (const k of order) {
    const angle = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
    pts.push([cx + Math.cos(angle) * r, cy + Math.sin(angle) * r]);
  }
  polyline(c, pts, 10, color);
  return c;
}

/** A smiley face — outline + eyes + mouth, all as strokes. */
export function drawSmiley(color: RGB = [40, 40, 40]): Canvas {
  const c = newAvatarCanvas();
  const cx = W / 2;
  const cy = H / 2;
  // Face outline (approximate circle with a polyline)
  const segs = 60;
  const pts: Array<[number, number]> = [];
  const rad = 230;
  for (let i = 0; i <= segs; i++) {
    const t = (i / segs) * Math.PI * 2;
    pts.push([cx + Math.cos(t) * rad, cy + Math.sin(t) * rad]);
  }
  polyline(c, pts, 9, color);
  // Eyes
  c.disc(cx - 80, cy - 60, 22, color[0], color[1], color[2]);
  c.disc(cx + 80, cy - 60, 22, color[0], color[1], color[2]);
  // Mouth (arc)
  const mouth: Array<[number, number]> = [];
  for (let i = 0; i <= 20; i++) {
    const t = Math.PI * 0.15 + (i / 20) * Math.PI * 0.7;
    mouth.push([cx + Math.cos(t) * 110, cy + Math.sin(t) * 90 - 10]);
  }
  polyline(c, mouth, 10, color);
  return c;
}

/** A heart shape from a parametric curve. */
export function drawHeart(color: RGB = [230, 50, 100]): Canvas {
  const c = newAvatarCanvas();
  const cx = W / 2;
  const cy = H / 2 - 20;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= 200; i++) {
    const t = (i / 200) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    pts.push([cx + x * 14, cy - y * 14]);
  }
  polyline(c, pts, 10, color);
  return c;
}

/** A spiral drawn as one curl. */
export function drawSpiral(color: RGB = [40, 100, 220]): Canvas {
  const c = newAvatarCanvas();
  const pts = spiralPoints(W / 2, H / 2, 230, 5, 600);
  polyline(c, pts, 8, color);
  return c;
}

/** Classic stick figure: head + body + arms + legs. */
export function drawStick(color: RGB = [30, 140, 60]): Canvas {
  const c = newAvatarCanvas();
  const cx = W / 2;
  // Head
  const headY = 180;
  const headR = 60;
  const headPts: Array<[number, number]> = [];
  for (let i = 0; i <= 40; i++) {
    const t = (i / 40) * Math.PI * 2;
    headPts.push([cx + Math.cos(t) * headR, headY + Math.sin(t) * headR]);
  }
  polyline(c, headPts, 8, color);

  // Body line
  const bodyTop = headY + headR;
  const bodyBottom = bodyTop + 220;
  polyline(c, [[cx, bodyTop], [cx, bodyBottom]], 9, color);

  // Arms (T-pose-ish, slight droop)
  const armY = bodyTop + 60;
  polyline(c, [[cx - 130, armY + 30], [cx, armY], [cx + 130, armY + 30]], 9, color);

  // Legs
  polyline(c, [[cx - 90, bodyBottom + 140], [cx, bodyBottom], [cx + 90, bodyBottom + 140]], 9, color);

  // Eyes
  c.disc(cx - 22, headY - 8, 6, color[0], color[1], color[2]);
  c.disc(cx + 22, headY - 8, 6, color[0], color[1], color[2]);
  return c;
}

/** A filled red apple with a green leaf and brown stem. Fully opaque silhouette
 *  (no transparent gaps) so it survives the avatar's alphaTest cut. */
export function drawApple(): Canvas {
  const c = newAvatarCanvas();
  const cx = W / 2;
  const cy = H / 2 + 40; // shift body down so stem/leaf have room above
  const bodyR = 220;
  const red: RGB = [200, 30, 35];
  const darkRed: RGB = [150, 18, 22];
  const highlight: RGB = [255, 120, 110];
  const stem: RGB = [110, 65, 25];
  const leaf: RGB = [70, 160, 60];

  // Apple body: two overlapping circles side by side give the classic
  // double-lobed silhouette, with a third circle filling the gap.
  const lobeOffset = 70;
  c.disc(cx - lobeOffset, cy, bodyR, red[0], red[1], red[2]);
  c.disc(cx + lobeOffset, cy, bodyR, red[0], red[1], red[2]);
  c.disc(cx, cy + 30, bodyR - 10, red[0], red[1], red[2]);

  // Darker shading on the right side for depth.
  c.disc(cx + lobeOffset + 40, cy + 30, bodyR - 70, darkRed[0], darkRed[1], darkRed[2]);

  // Highlight on the upper-left.
  c.disc(cx - lobeOffset - 30, cy - 90, 50, highlight[0], highlight[1], highlight[2]);
  c.disc(cx - lobeOffset - 50, cy - 60, 30, highlight[0], highlight[1], highlight[2]);

  // Dimple between the two lobes at the top — we can't easily punch a real
  // hole, so we darken the spot instead.
  c.disc(cx, cy - bodyR + 10, 35, darkRed[0], darkRed[1], darkRed[2]);

  // Stem: a short thick line going up from the dimple.
  const stemBottom = cy - bodyR + 10;
  c.thickLine(cx, stemBottom, cx + 10, stemBottom - 90, 22, stem[0], stem[1], stem[2]);

  // Leaf: stack discs along an axis to fake an ellipse.
  const leafCx = cx + 60;
  const leafCy = stemBottom - 50;
  for (let i = -3; i <= 3; i++) {
    const t = i / 3;
    const lx = leafCx + t * 55;
    const ly = leafCy - t * 25;
    const r = 35 - Math.abs(i) * 6;
    c.disc(lx, ly, r, leaf[0], leaf[1], leaf[2]);
  }

  return c;
}

export interface BotPersona {
  name: string;
  drawing: string; // data:image/png;base64,...
  lines: string[];
}
