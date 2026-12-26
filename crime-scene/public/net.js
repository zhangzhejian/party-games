// 和服务器的连接：断线自动重连，刷新或锁屏回来后找回原来的座位
const TOKEN = "crime-scene.token";
const NAME = "crime-scene.name";
const REPLACED = 4001;

// 无痕模式或禁用 cookie 时，访问存储可能直接抛错
const read = (kind, key) => { try { return window[kind].getItem(key); } catch { return null; } };
const write = (kind, key, value) => {
  try { value === null ? window[kind].removeItem(key) : window[kind].setItem(key, value); } catch { /* 存不了就算了 */ }
};

export const net = {
  status: "connecting", // connecting | online | offline | replaced
  state: null, // 已入座时的牌局内容
  door: null, // 还没加入时的内容
  at: 0, // 收到 state 的时间，用来算倒计时
  error: null,
};

let emit = () => {};
/** 内容有变化时调用 f。要在模块加载时就挂上：刷新很快时，消息可能赶在首帧渲染之前到 */
export const onChange = (f) => { emit = f; };

// 同一个标签页刷新：直接拿回座位。新开的标签页：座位正被别处使用时先问一声。
let token = read("sessionStorage", TOKEN);
let force = Boolean(token);
if (!token) token = read("localStorage", TOKEN);

let ws = null, openedAt = 0, tries = 0, retry = 0, lastSeen = 0, errorTimer = 0, boot = null;

export const send = (m) => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); };

function remember(value) {
  token = value;
  force = Boolean(value);
  write("sessionStorage", TOKEN, value);
  write("localStorage", TOKEN, value);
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
    emit();
    if (net.status === "offline") retry = setTimeout(open, Math.min(3000, 300 * 2 ** tries++));
  };
}

function receive(m) {
  if (m.t === "pong") return;
  if (m.t === "boot") {
    if (boot && m.id !== boot) location.reload(); // 服务器重启过，可能换了新版，整页重新加载
    boot = m.id;
    return;
  }
  net.status = "online";
  if (m.t === "joined") return remember(m.token);
  if (m.t === "state") Object.assign(net, { state: m, door: null, at: Date.now() });
  if (m.t === "door") {
    if (!m.busy && token) remember(null); // 服务器不认识这个座位了：重启过，或者被移出
    Object.assign(net, { state: null, door: m });
  }
  if (m.t === "error") {
    net.error = m.text;
    clearTimeout(errorTimer);
    errorTimer = setTimeout(() => { net.error = null; emit(); }, 3500);
  }
  emit();
}

export const savedName = () => read("localStorage", NAME) ?? "";
export function join(name, as) {
  write("localStorage", NAME, name);
  send({ t: "join", name, as, boot });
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
    emit();
    open();
  }, 2000);
}
document.addEventListener("visibilitychange", probe);
window.addEventListener("online", probe);
setInterval(probe, 5000);
open();
