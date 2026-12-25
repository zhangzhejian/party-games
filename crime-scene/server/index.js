import { createApp, lanUrls } from "./app.js";

const port = Number(process.env.PORT ?? 8790);
const { http } = createApp();

http.on("error", (e) => {
  console.error(e.code === "EADDRINUSE" ? `端口 ${port} 已被占用，可用 PORT=${port + 1} npm start 换端口` : e);
  process.exit(1);
});
http.listen(port, "0.0.0.0", () => {
  console.log(`\n犯罪现场已启动\n  本机：http://localhost:${port}`);
  for (const url of lanUrls(port)) console.log(`  局域网：${url}`);
  console.log("\n在这台电脑上打开本机地址，页面里有二维码，其他人用手机扫码加入。\n");
});
