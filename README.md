# party-games

适合朋友聚会的网页小游戏合集。一台电脑启动，同一局域网的人用浏览器打开就能玩。

| 游戏 | 简介 | 人数 | 设备 |
| --- | --- | --- | --- |
| [余烬酒馆](ember-bluff/) | 暗出牌、识破谎言，单人或局域网同桌 | 1–4（AI 补位） | 手机或电脑 |
| [天台伪鸽](pigeon-rooftop/) | 混进鸽群，找出其他伪鸽，活到最后 | 1–12（AI 补位） | 电脑 + 鼠标键盘 |
| [犯罪现场](crime-scene/) | 一人主持，只能用提示板给线索；其他人边聊边找出藏在中间的凶手。主持人也可以交给 AI | 3–12（只有 3 人时由 AI 主持） | 手机或电脑，可投到电视 |
| [城堡与道路](castles-and-roads/) | 轮流拼板块，放小人占城市、道路、修道院和草地来得分。规则照《卡卡颂》基础版 | 2–6（AI 补位） | 手机或电脑，可投到电视 |
| [雾屿灯火](lantern-isles/) | 掷骰子得资源，和朋友交易，抢地方修路盖房子，先到 10 分获胜。地图每局随机，规则照《卡坦岛》基础版 | 2–6（AI 补位） | 手机或电脑 |

每个游戏是一个独立目录，有自己的依赖和说明：

```sh
git clone https://github.com/zhangzhejian/party-games.git
cd party-games/pigeon-rooftop   # 换成想玩的游戏目录
npm install
npm start
```

## 把所有游戏放在一个地址里

[botplay](arcade/) 是一个局域网游戏平台：大家打开同一个地址，在首页挑游戏，点进去就能玩。

```sh
cd party-games
for d in arcade pigeon-rooftop crime-scene castles-and-roads lantern-isles ember-bluff; do (cd $d && npm install); done
cd arcade
PORT=8000 npm start             # 打开 http://localhost:8000
```

装到一台常开的 Mac 上，或者上架新游戏，见 [arcade/README.md](arcade/README.md)。
