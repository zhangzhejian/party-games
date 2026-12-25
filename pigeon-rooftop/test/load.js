// 12 个真实 WebSocket 客户端对运行中的服务器压测：node test/load.js [ws地址] [秒数]
import { WebSocket } from "ws";
const url = process.argv[2] ?? "ws://127.0.0.1:8777", secs = Number(process.argv[3] ?? 20);
const stats = [];
for (let i = 0; i < 12; i++) {
  const s = { snaps: 0, bytes: 0, gap: 0, last: 0, moved: 0 };
  stats.push(s);
  const ws = new WebSocket(url);
  ws.on("open", () => ws.send(JSON.stringify({ t: "join", name: `压测${i}` })));
  ws.on("message", (raw) => {
    const d = JSON.parse(raw);
    if (d.t === "lobby" && d.host === d.you && d.players.length === 12 && d.phase === "lobby") ws.send('{"t":"start"}');
    if (d.t !== "s") return;
    const now = performance.now();
    if (s.last) s.gap = Math.max(s.gap, now - s.last);
    s.last = now; s.snaps++; s.bytes += raw.length;
    if (d.me.seq) s.moved = d.me.seq;
  });
  let q = 0;
  setInterval(() => ws.readyState === 1 && ws.send(JSON.stringify({ t: "i", q: ++q, k: 1, y: q / 90 + i, p: 0, r: 0 })), 1000 / 60);
}
setTimeout(() => {
  for (const s of stats) console.log(`${(s.snaps / secs).toFixed(1)} 快照/秒  ${(s.bytes / secs / 1024).toFixed(0)} KB/s  最大间隔 ${s.gap.toFixed(0)}ms  已确认输入 ${s.moved}`);
  process.exit(stats.every((s) => s.snaps > secs * 20 && s.moved > 0) ? 0 : 1);
}, secs * 1000);
