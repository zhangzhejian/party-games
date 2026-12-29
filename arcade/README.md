# botplay

局域网小游戏平台。一台常开的电脑跑着它，同一个 Wi-Fi 下的手机和电脑打开一个地址，就能看到所有游戏、谁在玩什么，点进去直接玩。不用安装，也不用注册。

- 首页按人数、分类、文字找游戏，有人在玩的排在最上面，可以直接加入
- 每个游戏有介绍、画面、玩法和二维码
- 在一个游戏里填过的名字，换个游戏不用再填
- 游戏各跑一个进程，崩溃后自动拉起，不影响别的游戏

## 在自己电脑上打开

平台需要 Node 16.17 以上，含卡坦的合集建议使用 Node 22 以上。平台和要上架的游戏都先在各自的文件夹里 `npm install`，然后：

```bash
cd arcade
PORT=8000 npm start
```

打开 <http://localhost:8000>。上一级文件夹里带 `game.json` 的都会自动上架。不写 `PORT` 就用 80 端口，地址里不用再写端口号。

## 上架一个游戏

1. 游戏文件夹放到和 `arcade` 同一级。文件夹名就是网址，例如 `lantern-isles` 对应 `/lantern-isles/`，只能用小写字母、数字和短横线。
2. 写 `game.json`：

   ```json
   {
     "name": "卡坦",
     "slogan": "掷骰子、换资源、抢地盘",
     "players": [1, 4],
     "start": "server.js",
     "devices": ["手机", "电脑"],
     "tags": ["桌游", "策略"],
     "added": "2026-12-26",
     "intro": "一两句话的介绍。",
     "howto": [["怎么开始", "……"], ["怎么赢", "……"]]
   }
   ```

   必填的只有 `name` 和 `players`。`devices` 里没有“手机”，手机上就不给开始按钮。启动文件不是 `server/index.js` 的话，加一项 `start`。
3. 配图放进 `store/`：`icon.webp` 方图（512×512）、`wide.webp` 横图（1280×720）、`shot-1.webp` 起是游戏画面（1280×720，可以没有）。
   封面都是同一种 3D 积木玩具画风。出图时把下面这段放在前面，后面再写主体；方图写明 square、主体占八成，横图写明 landscape 16:9。

   > 3D render in the look of a thumbnail for a kids-friendly block-building game platform: chunky toy figures with cube-like heads and simple blocky limbs, smooth matte plastic, big expressive simple faces, very saturated colours, strong key light with bright rim light, soft shadows, shallow depth of field, dramatic low camera angle, energetic pose. Original character designs only, do not copy any existing character or brand. No text, no letters, no numbers, no logo, no border, no frame.
4. 游戏的服务端用这几个环境变量：

   | 变量 | 用途 |
   | --- | --- |
   | `PORT`、`HOST` | 监听的端口和地址 |
   | `LAN_SUFFIX` | 邀请地址里 IP 后面的部分，例如 `/lantern-isles`。邀请地址写成 `` `http://${ip}${process.env.LAN_SUFFIX ?? `:${port}`}` `` |

5. 游戏的网页全部用相对路径，因为它不在网站根目录。实时连接写成 `new WebSocket(new URL(".", location.href).href.replace("http", "ws"))`。

运行中的数据写到 `data/`，部署时不会覆盖这个文件夹。只想在某台电脑上给游戏带环境变量，就写在那台电脑的 `arcade/data/env.json` 里，按游戏分，例如 `{ "crime-scene": { "AI_HOST": "codex" } }`，改完重启平台。

## 装到一台常开的 Mac 上

对方要开着“远程登录”，装了 Node。在这台电脑上运行：

```bash
./deploy.sh 用户名@主机名
```

它会把平台和所有上架的游戏同步过去，装好依赖，注册成登录后自动运行的服务，用 80 端口。目标记在 `data/target` 里，以后更新直接 `./deploy.sh`：

- 只重启有改动的游戏。平台自己改了才全部重启。
- 重启会清空房间，所以有人在玩时不更新；加 `--force` 照样更新。
- 下架游戏：在那台 Mac 上删掉它的文件夹，再运行一次 `launchctl kill HUP gui/$(id -u)/local.arcade`。

在那台 Mac 上：

```bash
tail -f ~/Library/Logs/arcade.log                       # 看日志
launchctl kickstart -k gui/$(id -u)/local.arcade        # 重启
launchctl bootout gui/$(id -u)/local.arcade             # 停掉，下次登录还会启动
```

## 限制

- 只给局域网用，没有账号和密码，能连上这台电脑的人都能玩。不要把端口开放到公网。
- 卡坦支持多桌并行，其他游戏同时只有一桌。
- 电脑重启后要有人登录桌面，平台才会启动。
- 页面打不开时，先确认连的是同一个 Wi-Fi。Mac 和 iPhone 上，Safari 以外的浏览器第一次会问能不能访问本地网络，要点允许。
- “在玩”数的是打开着游戏页面的设备。“玩过”数的是打开次数，同一台设备半小时内只算一次。

## 测试

```bash
npm test
```

标志里的数字用了 Archivo Black，汉字用了 Noto Sans SC，都是 SIL Open Font License 字体，已转成图形。
