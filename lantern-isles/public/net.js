// 和服务器的连接：断线自动重连，刷新或锁屏回来后找回原来的座位
const TOKEN = "lantern-isles.token";
const NAME = "lantern-isles.name";
const REPLACED = 4001;

// 无痕模式或禁用 cookie 时，访问存储可能直接抛错
export const read = (kind, key) => { try { return window[kind].getItem(key); } catch { return null; } };
export const write = (kind, key, value) => {
  try { value === null ? window[kind].removeItem(key) : window[kind].setItem(key, value); } catch { /* 存不了就算了 */ }
};

export const net = { status: "connecting" }; // connecting | online | offline | replaced
let handle = () => {};
/** 收到消息或连接状态变化时调用 f(消息) */
export const onMessage = (f) => { handle = f; };

// 同一个标签页刷新：直接拿回座位。新开的标签页：座位正被别处使用时先问一声。
let token = read("sessionStorage", TOKEN);
let force = Boolean(token);
if (!token) token = read("localStorage", TOKEN);

let ws = null, openedAt = 0, tries = 0, retry = 0, lastSeen = 0;

export const send = (m) => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); };
export const act = (a, m) => send({ t: "act", a, ...m });

function remember(value) {
  token = value;
  force = Boolean(value);
  write("sessionStorage", TOKEN, value);
  write("localStorage", TOKEN, value);
}

function setStatus(status) {
  net.status = status;
  handle({ t: "status" });
}

export function connect() {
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
    setStatus(e.code === REPLACED ? "replaced" : "offline");
    if (net.status === "offline") retry = setTimeout(connect, Math.min(3000, 300 * 2 ** tries++));
  };
}

function receive(m) {
  if (m.t === "pong") return;
  if (net.status !== "online") net.status = "online";
  if (m.t === "joined") return remember(m.token);
  if (m.t === "state" && !m.me && !m.busy && token) remember(null); // 服务器不认识这个座位了：重启过，或者被移出
  handle(m);
}

export const savedName = () => read("localStorage", NAME) ?? "";
export function join(name) {
  write("localStorage", NAME, name);
  send({ t: "join", name });
}
export function claim(id, name) {
  if (name) write("localStorage", NAME, name);
  send({ t: "claim", id, name });
}
/** 从别的标签页或设备手里拿回座位 */
export function takeBack() {
  force = true;
  if (net.status === "replaced") return connect();
  send({ t: "hello", token, force });
}

// 手机锁屏回来时，连接看着还开着、其实已经断了：问一声，两秒没回应就重连
function probe() {
  if (document.hidden || net.status === "replaced" || !ws) return;
  if (ws.readyState === WebSocket.CONNECTING && Date.now() - openedAt < 4000) return;
  if (ws.readyState !== WebSocket.OPEN) return connect();
  const asked = Date.now();
  send({ t: "ping" });
  setTimeout(() => {
    if (lastSeen >= asked || net.status === "replaced") return;
    setStatus("offline");
    connect();
  }, 2000);
}
document.addEventListener("visibilitychange", probe);
window.addEventListener("online", probe);
setInterval(probe, 5000);
