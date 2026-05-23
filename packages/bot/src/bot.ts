import type { BotPersona } from "./drawings";
import { DEFAULT_VARIANT, VARIANTS, type Variant } from "./variants";

// ---- Config ---------------------------------------------------------------

const SERVER_URL = process.env.FREEKNET_URL ?? "ws://freeknet.duckdns.org:3000/ws";
const MOVE_HZ = 10; // how often to send move messages

// The server appears to silently drop move messages that imply a horizontal
// speed greater than the player walk speed (Ha = 4.5 u/s in the client). We
// clamp every move to stay just under that limit; otherwise the bot stays
// frozen at the origin and no one sees it move.
const MAX_WALK_SPEED = 4.4; // u/s, just under the 4.5 cap for safety

// ---- Variant selection ----------------------------------------------------

const requested = process.argv[2] ?? process.env.FREEKNET_VARIANT ?? DEFAULT_VARIANT;
const variant: Variant | undefined = VARIANTS[requested];
if (!variant) {
  console.error(`unknown variant "${requested}". available:`);
  for (const v of Object.values(VARIANTS)) {
    console.error(`  ${v.name.padEnd(16)} ${v.description}`);
  }
  process.exit(1);
}

// ---- Types matching the server protocol ----------------------------------

type ServerMsg =
  | { t: "welcome"; id: string }
  | { t: "snapshot"; players: Array<{ id: string; x: number; y?: number; z: number; drawing: string }> }
  | { t: "join"; id: string; x: number; y?: number; z: number; drawing: string }
  | { t: "leave"; id: string }
  | { t: "update"; id: string; x: number; y?: number; z: number; rotY?: number }
  | { t: "chat"; id: string; text: string };

type ClientMsg =
  | { t: "join"; drawing: string }
  | { t: "move"; x: number; y: number; z: number; rotY: number }
  | { t: "chat"; text: string };

// ---- Shared world state ---------------------------------------------------

/** Positions of every player we've heard about, keyed by their server id.
 *  Our own bots' ids are also in here — runaway behavior filters them out. */
interface PlayerPos { x: number; y: number; z: number }
const world = new Map<string, PlayerPos>();
/** Set of server-issued ids that belong to OUR bots (so runaway ignores them). */
const ourBotIds = new Set<string>();

function updateWorldFromSnapshot(players: Array<{ id: string; x: number; y?: number; z: number }>): void {
  for (const p of players) world.set(p.id, { x: p.x, y: p.y ?? 0, z: p.z });
}

// ---- Shared chorus state --------------------------------------------------

/** Used in chorus mode so every bot says the same line at the same moment.
 *  We tick this from a single global timer (not per-bot) so the bots stay
 *  perfectly in sync no matter when they connected. */
let chorusIndex = 0;
const chorusListeners = new Set<(text: string) => void>();

function startChorus(v: Variant): void {
  if (v.chatMode !== "chorus" || v.lines.length === 0) return;
  const intervalMs = v.chatIntervalMs.min; // chorus uses a fixed cadence
  setInterval(() => {
    const text = v.lines[chorusIndex % v.lines.length];
    chorusIndex++;
    for (const listener of chorusListeners) listener(text);
  }, intervalMs);
}

// ---- Single bot -----------------------------------------------------------

class Bot {
  private ws: WebSocket | null = null;
  private id: string | null = null;
  private joined = false;
  private moveTimer: ReturnType<typeof setInterval> | null = null;
  private chatTimer: ReturnType<typeof setTimeout> | null = null;
  private chorusUnsubscribe: (() => void) | null = null;
  private lineIndex = 0;
  private spawnedAt = 0;
  /** Last position the server thinks we're at (clamped, not the ideal target). */
  private lastSent = { x: 0, y: 0, z: 0 };
  private lastTickAt = 0;

  /** Pre-computed unit-sphere position for "sphere" mode (set in constructor). */
  private readonly sphereUnit: { x: number; y: number; z: number };

  constructor(
    private readonly variant: Variant,
    public readonly persona: BotPersona,
    private readonly index: number,
    /** Angular offset around the orbit (radians). */
    private readonly phase: number,
    /** Total bot count for this variant — used to compute sphere positions. */
    private readonly totalCount: number,
  ) {
    // Fibonacci-spiral point on the unit sphere. Best uniform distribution
    // for N arbitrary points without expensive optimization.
    // Reference: https://stackoverflow.com/a/26127012
    const i = index;
    const n = Math.max(1, totalCount);
    const golden = Math.PI * (3 - Math.sqrt(5)); // ~2.39996, "golden angle"
    const yUnit = 1 - (i / Math.max(1, n - 1)) * 2; // y in [1, -1]
    const radiusAtY = Math.sqrt(Math.max(0, 1 - yUnit * yUnit));
    const theta = golden * i;
    this.sphereUnit = {
      x: Math.cos(theta) * radiusAtY,
      y: yUnit,
      z: Math.sin(theta) * radiusAtY,
    };
  }

  connect(): void {
    this.spawnedAt = performance.now() / 1000;
    const ws = new WebSocket(SERVER_URL);
    this.ws = ws;

    ws.addEventListener("open", () => {
      this.log("ws open");
    });

    ws.addEventListener("message", (ev) => {
      const data = typeof ev.data === "string" ? ev.data : "";
      if (!data) return;
      let msg: ServerMsg;
      try {
        msg = JSON.parse(data) as ServerMsg;
      } catch {
        return;
      }
      this.handleMessage(msg);
    });

    ws.addEventListener("close", () => {
      this.log("ws closed, reconnecting in 3s");
      this.cleanup();
      setTimeout(() => this.connect(), 3000);
    });

    ws.addEventListener("error", (err) => {
      this.log("ws error", (err as ErrorEvent).message ?? err);
    });
  }

  private handleMessage(msg: ServerMsg): void {
    switch (msg.t) {
      case "welcome": {
        this.id = msg.id;
        ourBotIds.add(msg.id);
        this.log(`welcome, id=${msg.id}`);
        this.send({ t: "join", drawing: this.persona.drawing });
        this.joined = true;
        this.startMoveLoop();
        this.startChatBehavior();
        break;
      }
      case "snapshot":
        updateWorldFromSnapshot(msg.players);
        break;
      case "join":
        world.set(msg.id, { x: msg.x, y: msg.y ?? 0, z: msg.z });
        break;
      case "update":
        world.set(msg.id, { x: msg.x, y: msg.y ?? 0, z: msg.z });
        break;
      case "leave":
        world.delete(msg.id);
        break;
      default:
        break;
    }
  }

  private startMoveLoop(): void {
    if (this.moveTimer) return;
    this.moveTimer = setInterval(() => this.tickMove(), 1000 / MOVE_HZ);
  }

  private tickMove(): void {
    if (!this.joined || this.ws?.readyState !== WebSocket.OPEN) return;
    const now = performance.now() / 1000;
    const elapsed = now - this.spawnedAt;
    const dt = this.lastTickAt === 0 ? 1 / MOVE_HZ : now - this.lastTickAt;
    this.lastTickAt = now;

    // Pick target position + facing direction based on the variant's move mode.
    let target: { x: number; y: number; z: number; faceX: number; faceZ: number };
    const mode = this.variant.moveMode ?? "orbit";
    if (mode === "runaway") {
      target = this.computeRunawayTarget(elapsed);
    } else if (mode === "sphere") {
      target = this.computeSphereTarget(elapsed);
    } else {
      target = this.computeOrbitTarget(elapsed);
    }

    // Clamp horizontal displacement to MAX_WALK_SPEED. The server silently
    // drops moves whose horizontal step exceeds the player walk speed, so we
    // glide toward the target rather than teleporting. Vertical (y) movement
    // appears unrestricted.
    const dx = target.x - this.lastSent.x;
    const dz = target.z - this.lastSent.z;
    const horizDist = Math.hypot(dx, dz);
    const maxStep = MAX_WALK_SPEED * dt;
    let x: number;
    let z: number;
    if (horizDist <= maxStep) {
      x = target.x;
      z = target.z;
    } else {
      const k = maxStep / horizDist;
      x = this.lastSent.x + dx * k;
      z = this.lastSent.z + dz * k;
    }
    const y = target.y;

    this.lastSent = { x, y, z };

    // The game uses atan2(targetX - x, targetZ - z) for billboard rotation.
    const rotY = Math.atan2(target.faceX - x, target.faceZ - z);
    this.send({ t: "move", x, y, z, rotY });
  }

  private computeOrbitTarget(elapsed: number): { x: number; y: number; z: number; faceX: number; faceZ: number } {
    const angle = this.phase + (elapsed / this.variant.periodSeconds) * Math.PI * 2;
    const x = this.variant.center.x + Math.cos(angle) * this.variant.radius;
    const z = this.variant.center.z + Math.sin(angle) * this.variant.radius;
    let y = 0;
    const bob = this.variant.bob;
    if (bob) {
      const phaseOffset = bob.mode === "wave" ? this.phase : 0;
      const t = (elapsed / bob.periodSeconds) * Math.PI * 2 + phaseOffset;
      y = bob.baseY + Math.sin(t) * bob.amplitude;
    }
    return { x, y, z, faceX: this.variant.center.x, faceZ: this.variant.center.z };
  }

  private computeSphereTarget(elapsed: number): { x: number; y: number; z: number; faceX: number; faceZ: number } {
    const cfg = this.variant.sphere;
    if (!cfg) return this.computeOrbitTarget(elapsed);

    // Tumble angles. Tilt rotates around X axis, yaw rotates around Y axis.
    const yaw = (elapsed / cfg.yawPeriodSeconds) * Math.PI * 2;
    const tilt = (elapsed / cfg.tiltPeriodSeconds) * Math.PI * 2;
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    // Start with the bot's fixed unit-sphere point.
    let { x, y, z } = this.sphereUnit;

    // Rotate around X axis by tilt: (x, y, z) -> (x, y*cosT - z*sinT, y*sinT + z*cosT)
    const y1 = y * cosT - z * sinT;
    const z1 = y * sinT + z * cosT;
    y = y1;
    z = z1;

    // Rotate around Y axis by yaw: (x, y, z) -> (x*cosY + z*sinY, y, -x*sinY + z*cosY)
    const x2 = x * cosY + z * sinY;
    const z2 = -x * sinY + z * cosY;
    x = x2;
    z = z2;

    // Scale to sphere radius and translate to world center.
    const r = this.variant.radius;
    const cx = this.variant.center.x;
    const cz = this.variant.center.z;
    const cy = cfg.centerY;
    const worldX = cx + x * r;
    const worldY = cy + y * r;
    const worldZ = cz + z * r;

    // Face outward horizontally (away from sphere center, ignoring y).
    // The game's billboardTo uses atan2(target.x - pos.x, target.z - pos.z),
    // so to face away we point at the position *opposite* the center.
    const outFaceX = worldX + (worldX - cx);
    const outFaceZ = worldZ + (worldZ - cz);

    return { x: worldX, y: worldY, z: worldZ, faceX: outFaceX, faceZ: outFaceZ };
  }

  private computeRunawayTarget(elapsed: number): { x: number; y: number; z: number; faceX: number; faceZ: number } {
    const cfg = this.variant.runaway ?? { minDist: 8, maxDist: 15, idealDist: 12, wanderRadius: 10 };
    const mePos = this.lastSent;

    // Pick the nearest non-bot player.
    let nearest: { id: string; pos: PlayerPos; dist: number } | null = null;
    for (const [id, pos] of world) {
      if (ourBotIds.has(id)) continue;
      const d = Math.hypot(pos.x - mePos.x, pos.z - mePos.z);
      if (!nearest || d < nearest.dist) nearest = { id, pos, dist: d };
    }

    if (!nearest) {
      // No real players → slow wander around origin within wanderRadius.
      // Each bot gets its own phase so they don't all sit on top of each other.
      const r = cfg.wanderRadius;
      const t = elapsed * 0.1 + this.phase; // very slow lissajous, per-bot phase
      return {
        x: Math.cos(t) * r,
        y: 0,
        z: Math.sin(t * 0.7) * r,
        faceX: 0,
        faceZ: 0,
      };
    }

    const { pos: target, dist } = nearest;

    // With multiple bots, spread them around the target so they don't stack
    // at the same point. Bot i gets angular slot `this.phase` (assigned at
    // spawn time as i / count * 2π). The "away" angle from the target is
    // each bot's own slot, biased slightly toward the current away direction
    // so the ring rotates with the player rather than being world-axis-locked.
    let ax = mePos.x - target.x;
    let az = mePos.z - target.z;
    const len = Math.hypot(ax, az) || 1;
    ax /= len;
    az /= len;
    const currentAngle = Math.atan2(ax, az);
    // Each bot's preferred angle: its phase offset, anchored to the current
    // away direction so the formation glides with the player.
    const slotAngle = currentAngle + this.phase;
    const dirX = Math.sin(slotAngle);
    const dirZ = Math.cos(slotAngle);

    // Desired distance to target. If too close → move out to idealDist.
    // If too far → move in to idealDist. If in range → drift toward idealDist
    // slowly (small step) so we settle.
    let desiredDist: number;
    if (dist < cfg.minDist) desiredDist = cfg.idealDist;
    else if (dist > cfg.maxDist) desiredDist = cfg.idealDist;
    else desiredDist = dist + (cfg.idealDist - dist) * 0.3;

    const x = target.x + dirX * desiredDist;
    const z = target.z + dirZ * desiredDist;
    // Always face the tracked player.
    return { x, y: 0, z, faceX: target.x, faceZ: target.z };
  }

  private startChatBehavior(): void {
    if (this.variant.chatMode === "chorus") {
      // Subscribe to the global chorus tick.
      const listener = (text: string) => this.say(text);
      chorusListeners.add(listener);
      this.chorusUnsubscribe = () => chorusListeners.delete(listener);
    } else if (this.variant.chatMode === "timed-sequence") {
      // Only bot 0 plays the sequence; other bots stay silent.
      if (this.index === 0) this.startTimedSequence();
    } else {
      this.scheduleNextRoundRobinChat();
    }
  }

  private startTimedSequence(): void {
    const { sequence, frameMs, sequenceLoop } = this.variant;
    if (!sequence || sequence.length === 0 || !frameMs) {
      this.log("timed-sequence variant missing sequence/frameMs");
      return;
    }
    let frame = 0;
    this.chatTimer = setInterval(() => {
      if (!this.joined || this.ws?.readyState !== WebSocket.OPEN) return;
      if (frame >= sequence.length) {
        if (!sequenceLoop) {
          if (this.chatTimer) {
            clearInterval(this.chatTimer);
            this.chatTimer = null;
          }
          return;
        }
        frame = 0;
      }
      this.say(sequence[frame]);
      frame++;
    }, frameMs);
  }

  private scheduleNextRoundRobinChat(): void {
    const { min, max } = this.variant.chatIntervalMs;
    const delay = min + Math.random() * (max - min);
    this.chatTimer = setTimeout(() => {
      const lines = this.persona.lines;
      if (lines.length > 0) {
        const text = lines[this.lineIndex % lines.length];
        this.lineIndex++;
        this.say(text);
      }
      this.scheduleNextRoundRobinChat();
    }, delay);
  }

  private say(text: string): void {
    if (!this.joined || this.ws?.readyState !== WebSocket.OPEN) return;
    this.send({ t: "chat", text });
  }

  private send(msg: ClientMsg): void {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(msg));
  }

  private cleanup(): void {
    this.joined = false;
    if (this.id) ourBotIds.delete(this.id);
    this.id = null;
    this.lastSent = { x: 0, y: 0, z: 0 };
    this.lastTickAt = 0;
    if (this.moveTimer) {
      clearInterval(this.moveTimer);
      this.moveTimer = null;
    }
    if (this.chatTimer) {
      clearTimeout(this.chatTimer);
      this.chatTimer = null;
    }
    if (this.chorusUnsubscribe) {
      this.chorusUnsubscribe();
      this.chorusUnsubscribe = null;
    }
  }

  shutdown(): void {
    this.cleanup();
    this.ws?.close();
    this.ws = null;
  }

  private log(...args: unknown[]): void {
    console.log(`[${this.persona.name}#${this.index}]`, ...args);
  }
}

// ---- Run ------------------------------------------------------------------

console.log(`variant: ${variant.name} — ${variant.description}`);
console.log(
  `spawning ${variant.count} bots, radius=${variant.radius}, period=${variant.periodSeconds}s`,
);

const bots: Bot[] = [];
for (let i = 0; i < variant.count; i++) {
  const persona = variant.personas[i % variant.personas.length];
  const phase = (i / variant.count) * Math.PI * 2;
  bots.push(new Bot(variant, persona, i, phase, variant.count));
}

console.log(`connecting to ${SERVER_URL}`);
for (const bot of bots) bot.connect();

// Start chorus driver (no-op for round-robin variants)
startChorus(variant);

if (variant.chatMode === "chorus") {
  // Log chants centrally so we don't spam 20 lines per tick
  const intervalMs = variant.chatIntervalMs.min;
  setInterval(() => {
    const idx = (chorusIndex - 1 + variant.lines.length) % variant.lines.length;
    if (chorusListeners.size > 0) {
      console.log(`[chorus] ${variant.lines[idx]} (x${chorusListeners.size})`);
    }
  }, intervalMs);
}

const shutdown = () => {
  console.log("shutting down...");
  for (const bot of bots) bot.shutdown();
  setTimeout(() => process.exit(0), 200);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
