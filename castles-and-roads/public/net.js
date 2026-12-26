// 和服务器的连接：断线自动重连，刷新或锁屏回来后找回原来的座位
const TOKEN = "castles-and-roads.token";
const NAME = "castles-and-roads.name";
const REPLACED = 4001;

// 无痕模式或禁用 cookie 时，访问存储可能直接抛错
export const read = (key, kind = "localStorage") => { try { return window[kind].getItem(key); } catch { return null; } };
export const write = (key, value, kind = "localStorage") => {
  try { value === null ? window[kind].removeItem(key) : window[kind].setItem(key, value); } catch { /* 存不了就算了 */ }
};

export const net = {
  status: "connecting", // connecting | online | offline | replaced
  state: null, // 最近一次收到的桌面
  error: null,
};

let changed = () => {}, peeked = () => {};
/** 内容有变化时调用 f，别人比划板块时调用 g。要在模块加载时就挂上：消息可能赶在首帧渲染之前到 */
export const listen = (f, g) => { changed = f; peeked = g; };

// 同一个标签页刷新：直接拿回座位。新开的标签页：座位正被别处使用时先问一声。
let token = read(TOKEN, "sessionStorage");
let force = Boolean(token);
if (!token) token = read(TOKEN);

let ws = null, openedAt = 0, tries = 0, retry = 0, lastSeen = 0, errorTimer = 0;

export const send = (m) => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); };
export const act = (a, more = {}) => send({ t: "act", a, ...more });

function remember(value) {
  token = value;
  force = Boolean(value);
  write(TOKEN, value, "sessionStorage");
  write(TOKEN, value);
}

function open() {
  clearTimeout(retry);
  openedAt = Date.now();
  if (ws) {
    ws.onopen = ws.onmessage = ws.onclose = null; // 半死的旧连接可能很久才触发 close，不等它
    ws.close();
  }
  ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}`);
  ws.onopen = () => { tries = 0; lastSeen = Date.now(); send({ t: "hello", token, force }); };
  ws.onmessage = (e) => { lastSeen = Date.now(); receive(JSON.parse(e.data)); };
  ws.onclose = (e) => {
    net.status = e.code === REPLACED ? "replaced" : "offline";
    changed();
    if (net.status === "offline") retry = setTimeout(open, Math.min(3000, 300 * 2 ** tries++));
  };
}

function receive(m) {
  if (m.t === "pong") return;
  if (m.t === "peek") return peeked(m);
  net.status = "online";
  if (m.t === "joined") return remember(m.token);
  if (m.t === "state") {
    if (!m.me && !m.busy && token) remember(null); // 服务器不认识这个座位了：重启过，或者被移出
    net.state = m;
  }
  if (m.t === "error") {
    net.error = m.text;
    clearTimeout(errorTimer);
    errorTimer = setTimeout(() => { net.error = null; changed(); }, 3500);
  }
  changed();
}

export const savedName = () => read(NAME) ?? "";
export function join(name) {
  write(NAME, name);
  send({ t: "join", name });
}
export function claim(id, name) {
  write(NAME, name);
  send({ t: "claim", id, name });
}
/** 从别的标签页或设备手里拿回座位 */
export function takeBack() {
  force = true;
  if (net.status === "replaced") return open();
  send({ t: "hello", token, force });
}

// 手机锁屏回来时，连接看着还开着、其实已经断了：问一声，两秒没回应就重连
function probe() {
  if (document.hidden || net.status === "replaced") return;
  if (ws.readyState === WebSocket.CONNECTING && Date.now() - openedAt < 4000) return;
  if (ws.readyState !== WebSocket.OPEN) return open();
  const asked = Date.now();
  send({ t: "ping" });
  setTimeout(() => {
    if (lastSeen >= asked || net.status === "replaced") return;
    net.status = "offline";
    changed();
    open();
  }, 2000);
}
// 跳去别的网页时，浏览器会把这一页冻结存着，连接却还活着，别人就会一直等。所以离开时主动断开
window.addEventListener("pagehide", () => ws.close());
window.addEventListener("pageshow", (e) => { if (e.persisted) probe(); });
document.addEventListener("visibilitychange", probe);
window.addEventListener("online", probe);
setInterval(probe, 5000);
export const connect = open;
