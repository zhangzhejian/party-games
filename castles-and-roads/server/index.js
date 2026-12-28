import { createApp, lanUrls } from "./app.js";

const port = Number(process.env.PORT ?? 8820);
const { http } = createApp();

http.on("error", (e) => {
  console.error(e.code === "EADDRINUSE" ? `端口 ${port} 已被占用，可用 PORT=${port + 1} npm start 换端口` : e);
  process.exit(1);
});
http.listen(port, process.env.HOST ?? "0.0.0.0", () => {
  console.log(`\n城堡与道路已启动\n  本机：http://localhost:${port}`);
  for (const url of lanUrls(port)) console.log(`  局域网：${url}`);
  console.log("\n同一 Wi-Fi 下的手机和电脑用浏览器打开局域网地址就能加入，页面里也有二维码。\n");
});
