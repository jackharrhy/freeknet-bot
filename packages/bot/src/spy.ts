// Connect a listener, do NOT send a join, and just dump everything the server
// broadcasts about other players. Use to verify what positions the server
// thinks our bots are at.

const SERVER_URL = process.env.FREEKNET_URL ?? "ws://freeknet.duckdns.org:3000/ws";
const DURATION_MS = Number(process.env.DURATION_MS ?? 8000);

const ws = new WebSocket(SERVER_URL);
const seen = new Map<string, { x: number; y: number; z: number; count: number }>();

ws.addEventListener("open", () => console.log("spy connected"));
ws.addEventListener("message", (ev) => {
  const data = typeof ev.data === "string" ? ev.data : "";
  if (!data) return;
  let msg: any;
  try { msg = JSON.parse(data); } catch { return; }
  switch (msg.t) {
    case "welcome":
      console.log(`welcome, my id=${msg.id}`);
      break;
    case "chat":
      console.log(`CHAT from ${msg.id.slice(0,8)} (${msg.text.length} chars):`);
      console.log(msg.text);
      console.log("---");
      break;
    case "snapshot":
      console.log(`snapshot: ${msg.players.length} players`);
      for (const p of msg.players) {
        console.log(`  ${p.id} at (${p.x?.toFixed?.(2)}, ${(p.y ?? 0).toFixed?.(2) ?? p.y}, ${p.z?.toFixed?.(2)})`);
        seen.set(p.id, { x: p.x, y: p.y ?? 0, z: p.z, count: 0 });
      }
      break;
    case "join":
      console.log(`join: ${msg.id} at (${msg.x?.toFixed?.(2)}, ${(msg.y ?? 0)}, ${msg.z?.toFixed?.(2)})`);
      seen.set(msg.id, { x: msg.x, y: msg.y ?? 0, z: msg.z, count: 0 });
      break;
    case "update": {
      const prev = seen.get(msg.id);
      if (prev) {
        prev.count++;
        prev.x = msg.x; prev.y = msg.y ?? prev.y; prev.z = msg.z;
        if (prev.count <= 5 || prev.count % 20 === 0) {
          console.log(`update[${prev.count}] ${msg.id.slice(0,8)} -> (${msg.x?.toFixed(2)}, ${(msg.y ?? 0).toFixed?.(2) ?? msg.y}, ${msg.z?.toFixed(2)}) rotY=${msg.rotY?.toFixed?.(2)}`);
        }
      }
      break;
    }
    case "leave":
      console.log(`leave: ${msg.id}`);
      seen.delete(msg.id);
      break;
  }
});

setTimeout(() => {
  console.log(`\n--- summary after ${DURATION_MS}ms ---`);
  for (const [id, p] of seen) {
    console.log(`${id}: ${p.count} updates, last (${p.x?.toFixed?.(2)}, ${p.y?.toFixed?.(2)}, ${p.z?.toFixed?.(2)})`);
  }
  process.exit(0);
}, DURATION_MS);
