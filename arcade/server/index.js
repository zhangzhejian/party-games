import { fileURLToPath } from "node:url";
import { createApp, lanIps } from "./app.js";
import { Hub } from "./hub.js";

const port = Number(process.env.PORT ?? 80);
const tail = port === 80 ? "" : `:${port}`;
const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const hub = new Hub({
  root: process.env.GAMES_DIR ?? here("../.."),
  data: process.env.DATA_DIR ?? here("../data"),
  suffix: (id) => `${tail}/${id}`,
});

process.on("exit", () => hub.close());
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(0));
process.on("SIGHUP", () => hub.reload()); // 部署脚本换完文件后发来，只重启变了的游戏

const http = createApp(hub, { port });
http.on("error", (e) => {
  console.error({ EADDRINUSE: `端口 ${port} 已被占用`, EACCES: `没有权限使用端口 ${port}` }[e.code] ?? e, "\n换个端口：PORT=8000 npm start");
  process.exit(1);
});
http.listen(port, async () => { // 不写地址，IPv4 和 IPv6 都能连，.local 地址两种都会用到
  await hub.reload();
  console.log(`\nbotplay已启动，共 ${hub.games.size} 款游戏\n  本机：http://localhost${tail}`);
  for (const ip of lanIps()) console.log(`  局域网：http://${ip}${tail}`);
  console.log("");
});
