// Minimal PNG encoder. Takes raw RGBA pixel data and returns a PNG-encoded
// Uint8Array. Uses node:zlib for the IDAT stream — PNG requires zlib-wrapped
// deflate (RFC 1950, leading 0x78), and Bun.deflateSync emits raw deflate
// (RFC 1951) so we can't use that here.

import { deflateSync } from "node:zlib";

/** Canonical avatar canvas size the freeknet client expects (2:3 plane). */
export const AVATAR_WIDTH = 500;
export const AVATAR_HEIGHT = 750;

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// CRC32 table (RFC 1952)
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const length = data.length;
  const out = new Uint8Array(8 + length + 4);
  const view = new DataView(out.buffer);
  view.setUint32(0, length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  // CRC is over type + data
  const crcInput = new Uint8Array(4 + length);
  for (let i = 0; i < 4; i++) crcInput[i] = out[4 + i];
  crcInput.set(data, 4);
  view.setUint32(8 + length, crc32(crcInput), false);
  return out;
}

/**
 * Encode RGBA pixels (width*height*4 bytes, row-major, top-to-bottom) into a PNG.
 */
export function encodePNG(width: number, height: number, rgba: Uint8Array): Uint8Array {
  if (rgba.length !== width * height * 4) {
    throw new Error(`pixel buffer length ${rgba.length} != ${width * height * 4}`);
  }

  // Build raw image data with filter byte (0 = None) prepended to each row.
  const raw = new Uint8Array((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const srcOffset = y * width * 4;
    const dstOffset = y * (width * 4 + 1);
    raw[dstOffset] = 0; // filter: None
    raw.set(rgba.subarray(srcOffset, srcOffset + width * 4), dstOffset + 1);
  }

  const compressed = new Uint8Array(deflateSync(raw)); // zlib stream (with header & adler32)

  // IHDR (13 bytes)
  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const ihdrChunk = chunk("IHDR", ihdr);
  const idatChunk = chunk("IDAT", compressed);
  const iendChunk = chunk("IEND", new Uint8Array(0));

  const out = new Uint8Array(
    PNG_SIGNATURE.length + ihdrChunk.length + idatChunk.length + iendChunk.length
  );
  let off = 0;
  out.set(PNG_SIGNATURE, off); off += PNG_SIGNATURE.length;
  out.set(ihdrChunk, off); off += ihdrChunk.length;
  out.set(idatChunk, off); off += idatChunk.length;
  out.set(iendChunk, off); off += iendChunk.length;
  return out;
}

/**
 * Tiny in-memory RGBA canvas with the few drawing primitives we need.
 * Origin is top-left, y grows downward (PNG order).
 */
export class Canvas {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.pixels = new Uint8Array(width * height * 4); // starts transparent black
  }

  clear(r: number, g: number, b: number, a = 255): void {
    for (let i = 0; i < this.pixels.length; i += 4) {
      this.pixels[i] = r;
      this.pixels[i + 1] = g;
      this.pixels[i + 2] = b;
      this.pixels[i + 3] = a;
    }
  }

  setPixel(x: number, y: number, r: number, g: number, b: number, a = 255): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const i = (y * this.width + x) * 4;
    this.pixels[i] = r;
    this.pixels[i + 1] = g;
    this.pixels[i + 2] = b;
    this.pixels[i + 3] = a;
  }

  /** Filled disc, no antialiasing. */
  disc(cx: number, cy: number, radius: number, r: number, g: number, b: number, a = 255): void {
    const r2 = radius * radius;
    const x0 = Math.max(0, Math.floor(cx - radius));
    const x1 = Math.min(this.width - 1, Math.ceil(cx + radius));
    const y0 = Math.max(0, Math.floor(cy - radius));
    const y1 = Math.min(this.height - 1, Math.ceil(cy + radius));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= r2) this.setPixel(x, y, r, g, b, a);
      }
    }
  }

  /** Bresenham line with thickness implemented by stamping discs. */
  thickLine(x0: number, y0: number, x1: number, y1: number, thickness: number, r: number, g: number, b: number, a = 255): void {
    const radius = thickness / 2;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(dist));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      this.disc(x0 + dx * t, y0 + dy * t, radius, r, g, b, a);
    }
  }

  rect(x: number, y: number, w: number, h: number, r: number, g: number, b: number, a = 255): void {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.width, Math.floor(x + w));
    const y1 = Math.min(this.height, Math.floor(y + h));
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) {
        this.setPixel(xx, yy, r, g, b, a);
      }
    }
  }

  toPNG(): Uint8Array {
    return encodePNG(this.width, this.height, this.pixels);
  }

  toDataURL(): string {
    const png = this.toPNG();
    // Convert to base64 via Buffer (Bun supports node Buffer globally)
    const b64 = Buffer.from(png).toString("base64");
    return `data:image/png;base64,${b64}`;
  }
}

/** Make an empty (fully transparent) avatar-sized canvas. The avatar material
 *  uses alphaTest: 0.5, so only pixels we explicitly draw will be visible. */
export function newAvatarCanvas(): Canvas {
  const c = new Canvas(AVATAR_WIDTH, AVATAR_HEIGHT);
  c.clear(0, 0, 0, 0);
  return c;
}

/** Stroke a polyline by stamping thick segments between consecutive points. */
export function polyline(
  c: Canvas,
  points: Array<[number, number]>,
  thickness: number,
  color: [number, number, number],
): void {
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    c.thickLine(x0, y0, x1, y1, thickness, color[0], color[1], color[2]);
  }
}

/** Sample a 2D spiral as a polyline. Shared by drawSpiral and the spinner
 *  placeholder so the spiral math lives in one place. */
export function spiralPoints(
  cx: number,
  cy: number,
  rMax: number,
  turns: number,
  steps: number,
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = t * turns * 2 * Math.PI;
    const r = t * rMax;
    out.push([cx + Math.cos(angle) * r, cy + Math.sin(angle) * r]);
  }
  return out;
}

