// Variants — preconfigured "dances" you can run with `bun run bot.ts <name>`.
// Each one decides how many bots to spawn, what to draw them as, how they
// move, and what (if anything) they chant.

import { readFileSync } from "node:fs";
import path from "node:path";
import {
  drawApple,
  drawHeart,
  drawSmiley,
  drawSpiral,
  drawStar,
  drawStick,
  type BotPersona,
} from "./drawings";
import badAppleData from "../data/bad-apple.json" with { type: "json" };

/** Load a PNG file from disk and return a data: URL the server can accept. */
function loadPngAsDataUrl(relativePath: string): string {
  const abs = path.resolve(import.meta.dir, relativePath);
  const bytes = readFileSync(abs);
  return `data:image/png;base64,${bytes.toString("base64")}`;
}

export interface Variant {
  name: string;
  description: string;
  /** Total bot count. Personas are cycled to fill this many. */
  count: number;
  /** Pool of personas; bot i uses personas[i % personas.length]. */
  personas: BotPersona[];
  /** Orbit center in world units. */
  center: { x: number; z: number };
  /** Orbit radius in world units. Use 0 with a single bot for a stationary bot. */
  radius: number;
  /** Seconds for one full lap. */
  periodSeconds: number;
  /** Chat lines (used by "chorus" and "round-robin" modes). */
  lines: string[];
  /** "chorus"        = every bot says the same line in unison.
   *  "round-robin"   = each bot picks the next line independently on a timer.
   *  "timed-sequence"= bot 0 plays through `sequence` at fixed `frameMs` cadence,
   *                    looping if `sequenceLoop` is true. Other bots are silent. */
  chatMode: "chorus" | "round-robin" | "timed-sequence";
  /** Min/max delay between chat utterances, in ms (chorus / round-robin only). */
  chatIntervalMs: { min: number; max: number };
  /** Frames for "timed-sequence" mode. */
  sequence?: string[];
  /** Milliseconds between frames in "timed-sequence" mode. */
  frameMs?: number;
  /** Whether to loop the sequence forever. */
  sequenceLoop?: boolean;
  /** How the bot moves. Default "orbit". */
  moveMode?: "orbit" | "runaway" | "sphere";
  /** Settings for "runaway" mode — bot tracks the nearest real player and
   *  tries to maintain idealDist while staying within [minDist, maxDist]. */
  runaway?: {
    /** If the nearest player gets closer than this, the bot retreats to idealDist. */
    minDist: number;
    /** If the nearest player is farther than this, the bot approaches to idealDist. */
    maxDist: number;
    /** Preferred distance to maintain. */
    idealDist: number;
    /** With no real players in the world, slowly wander in a circle of this radius. */
    wanderRadius: number;
  };
  /** Settings for "sphere" mode — bots are placed on a Fibonacci-spiral
   *  distribution over a sphere of radius `radius`, centered at (center.x,
   *  centerY, center.z). The whole formation tumbles over time. */
  sphere?: {
    /** Y of the sphere center. */
    centerY: number;
    /** Seconds for one full yaw (around y-axis) rotation. */
    yawPeriodSeconds: number;
    /** Seconds for one full tilt (around x-axis) rotation. */
    tiltPeriodSeconds: number;
  };
  /** Optional vertical bobbing as a sine wave.
   *  y(t) = baseY + amplitude * sin(2π * t / periodSeconds + phaseOffset_i)
   *  phaseOffset_i is the bot's orbit phase by default, so neighbors bob
   *  out of step and the ring undulates as a travelling wave. */
  bob?: {
    /** Center y position. Ground is 0. */
    baseY: number;
    /** Peak deviation from baseY, in world units. */
    amplitude: number;
    /** Seconds for one full bob cycle. */
    periodSeconds: number;
    /** "synced" = all bots bob in unison.
     *  "wave" = each bot's phase is offset by its orbit phase, so the ring
     *  becomes a travelling sine wave. */
    mode: "synced" | "wave";
  };
}

// ---- persona factories ----------------------------------------------------

function starPersona(color: [number, number, number] = [220, 30, 60]): BotPersona {
  return {
    name: "star",
    drawing: drawStar(color).toDataURL(),
    lines: [], // overridden by variant
  };
}

/** HSL -> RGB (h in [0,1), s & l in [0,1]). */
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const f = (n: number): number => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

/** Build N stars with hues evenly spread around the color wheel. */
function rainbowStars(n: number): BotPersona[] {
  const out: BotPersona[] = [];
  for (let i = 0; i < n; i++) {
    const hue = i / n; // 0..1
    out.push(starPersona(hslToRgb(hue, 0.85, 0.5)));
  }
  return out;
}

function smileyPersona(): BotPersona {
  return { name: "smiley", drawing: drawSmiley().toDataURL(), lines: [] };
}

function heartPersona(): BotPersona {
  return { name: "heart", drawing: drawHeart().toDataURL(), lines: [] };
}

function spiralPersona(): BotPersona {
  return { name: "spiral", drawing: drawSpiral().toDataURL(), lines: [] };
}

function stickPersona(): BotPersona {
  return { name: "stick", drawing: drawStick().toDataURL(), lines: [] };
}

function applePersona(): BotPersona {
  return { name: "apple", drawing: drawApple().toDataURL(), lines: [] };
}

function personPersona(): BotPersona {
  return {
    name: "person",
    drawing: loadPngAsDataUrl("../images/person.png"),
    lines: [],
  };
}

function spinnerPersona(): BotPersona {
  return {
    name: "spinner",
    drawing: loadPngAsDataUrl("../images/spinner.png"),
    lines: [],
  };
}

// ---- variants -------------------------------------------------------------

export const VARIANTS: Record<string, Variant> = {
  "star-chant": {
    name: "star-chant",
    description: "40 rainbow stars orbiting, bobbing in a wave, chanting 'star / power'",
    count: 40,
    personas: rainbowStars(40),
    center: { x: 0, z: 0 },
    radius: 40,
    // At radius 40 the orbit is capped by the 4.4 u/s walk speed, so the
    // effective lap is 2π * 40 / 4.4 ≈ 57s. Set periodSeconds to match so
    // the configured target matches the clamped reality.
    periodSeconds: 57,
    lines: ["star", "power"],
    chatMode: "chorus",
    chatIntervalMs: { min: 1500, max: 1500 }, // fixed cadence — chant rhythm
    bob: { baseY: 1.5, amplitude: 1.5, periodSeconds: 4, mode: "wave" },
  },

  "rainbow-stars": {
    name: "rainbow-stars",
    description: "20 stars in different colors, chanting in unison",
    count: 20,
    // Cycle through several colors of star
    personas: [
      starPersona([220, 30, 60]),
      starPersona([240, 140, 30]),
      starPersona([230, 200, 30]),
      starPersona([60, 180, 75]),
      starPersona([40, 100, 220]),
      starPersona([150, 70, 200]),
    ],
    center: { x: 0, z: 0 },
    radius: 20,
    periodSeconds: 20,
    lines: ["star", "power"],
    chatMode: "chorus",
    chatIntervalMs: { min: 1500, max: 1500 },
  },

  "spinner-sphere": {
    name: "spinner-sphere",
    description: "10 spinner bots arranged on a tumbling 3D sphere around the origin",
    count: 10,
    personas: [spinnerPersona()],
    center: { x: 0, z: 0 },
    radius: 8, // sphere radius
    periodSeconds: 1, // unused for sphere mode
    lines: [],
    chatMode: "round-robin",
    chatIntervalMs: { min: 999_999_999, max: 999_999_999 }, // silent
    moveMode: "sphere",
    sphere: { centerY: 8, yawPeriodSeconds: 20, tiltPeriodSeconds: 35 },
  },

  "bad-apple": {
    name: "bad-apple",
    description: `1 apple bot standing still, chatting Bad Apple as ${badAppleData.frameCount} ASCII frames over ${badAppleData.totalSeconds}s`,
    count: 1,
    personas: [applePersona()],
    center: { x: 0, z: 0 },
    radius: 0, // stationary
    periodSeconds: 1, // unused at radius 0
    lines: [],
    chatMode: "timed-sequence",
    chatIntervalMs: { min: 0, max: 0 },
    sequence: badAppleData.frames,
    frameMs: badAppleData.frameMs,
    sequenceLoop: true,
  },

  "runaway": {
    name: "runaway",
    description: "10 person bots that ring around the nearest real player from a creepy distance",
    count: 10,
    personas: [personPersona()],
    center: { x: 0, z: 0 },
    radius: 0, // unused for runaway mode
    periodSeconds: 1, // unused
    lines: [],
    chatMode: "round-robin",
    chatIntervalMs: { min: 999_999_999, max: 999_999_999 }, // effectively never
    moveMode: "runaway",
    runaway: { minDist: 8, maxDist: 15, idealDist: 12, wanderRadius: 10 },
  },

  "menagerie": {
    name: "menagerie",
    description: "The original mix: 5 different shapes each with their own monologue",
    count: 5,
    personas: [
      { ...starPersona(), lines: ["i am a star", "twinkle twinkle", "five points of doom"] },
      { ...smileyPersona(), lines: ["hello :)", "have a nice day", "smile more"] },
      { ...heartPersona(), lines: ["love is the answer", "<3 <3 <3", "be kind"] },
      { ...spiralPersona(), lines: ["round and round we go", "the universe spins"] },
      { ...stickPersona(), lines: ["hi i am a guy", "just a stick", "walking around"] },
    ],
    center: { x: 0, z: 0 },
    radius: 6,
    periodSeconds: 18,
    // For round-robin, each bot uses its persona's own `lines` array (see Bot below).
    // The variant-level `lines` is unused in round-robin mode.
    lines: [],
    chatMode: "round-robin",
    chatIntervalMs: { min: 6000, max: 12_000 },
  },
};

export const DEFAULT_VARIANT = "star-chant";
