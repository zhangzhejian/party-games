// 声音全部现场合成：鲁特琴拨弦、木头、厚纸板和钟。背景音乐是随机走动的中世纪调式，没有固定曲子。
import { read, write } from "./net.js";

const KEY = "castles-and-roads.sound";
const MODES = ["full", "effects", "off"]; // 有音乐、只有音效、静音
export const sound = { mode: MODES.includes(read(KEY)) ? read(KEY) : "full" };

const SCALE = [0, 2, 3, 5, 7, 9, 10]; // D 多利亚调式
const note = (n) => 146.83 * 2 ** ((SCALE[((n % 7) + 7) % 7] + 12 * Math.floor(n / 7)) / 12);
let ctx = null, out = null, hall = null, music = null, next = 0, step = 7, beat = 0;

/** 浏览器要求先有一次点击或按键才能出声 */
function wake() {
  if (ctx) return void ctx.resume();
  ctx = new AudioContext();
  out = new GainNode(ctx, { gain: 0.75 });
  out.connect(new DynamicsCompressorNode(ctx)).connect(ctx.destination);
  const size = ctx.sampleRate * 1.8, tail = new AudioBuffer({ length: size, numberOfChannels: 2, sampleRate: ctx.sampleRate });
  for (let c = 0; c < 2; c++) tail.getChannelData(c).forEach((_, i, d) => { d[i] = (Math.random() * 2 - 1) * (1 - i / size) ** 3.2; });
  hall = new GainNode(ctx, { gain: 0.26 });
  hall.connect(new ConvolverNode(ctx, { buffer: tail })).connect(out);
  music = new GainNode(ctx, { gain: 0.4 });
  music.connect(out);
  music.connect(hall);
  next = ctx.currentTime + 0.6;
  setInterval(compose, 400);
}
for (const kind of ["pointerdown", "keydown"]) addEventListener(kind, wake, { capture: true });

const strings = new Map();
/** 拨弦：一小段噪声在弦上来回反射，越来越柔 */
function pluck(freq, at, gain, to = [out, hall]) {
  const key = Math.round(freq);
  if (!strings.has(key)) {
    const rate = ctx.sampleRate, period = Math.round(rate / freq), buffer = new AudioBuffer({ length: Math.round(rate * 1.8), sampleRate: rate }), d = buffer.getChannelData(0);
    let soft = 0;
    for (let i = 0; i < period; i++) d[i] = soft += (Math.random() * 2 - 1 - soft) * 0.6;
    for (let i = period; i < d.length; i++) d[i] = (d[i - period] * 0.5 + d[i - period + (i > period ? -1 : 0)] * 0.5) * 0.994;
    strings.set(key, buffer);
  }
  const src = new AudioBufferSourceNode(ctx, { buffer: strings.get(key) }), g = new GainNode(ctx, { gain });
  src.connect(g);
  for (const node of to) g.connect(node);
  src.start(at);
}
function tone(freq, at, len, gain, slide = 1) {
  const o = new OscillatorNode(ctx, { frequency: freq }), g = new GainNode(ctx, { gain: 0 });
  o.frequency.exponentialRampToValueAtTime(freq * slide, at + len);
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(out);
  g.connect(hall);
  o.start(at);
  o.stop(at + len);
}
function knock(at, freq, len, gain) {
  const n = Math.round(ctx.sampleRate * len), buffer = new AudioBuffer({ length: n, sampleRate: ctx.sampleRate });
  buffer.getChannelData(0).forEach((_, i, d) => { d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 4; });
  const src = new AudioBufferSourceNode(ctx, { buffer }), f = new BiquadFilterNode(ctx, { type: "bandpass", frequency: freq, Q: 1.1 });
  src.connect(f).connect(new GainNode(ctx, { gain })).connect(out);
  src.start(at);
}

const EFFECTS = {
  hold: (t) => knock(t, 2300, 0.04, 0.35),
  turn: (t) => { knock(t, 1700, 0.05, 0.4); knock(t + 0.05, 2100, 0.04, 0.25); },
  place: (t) => { tone(140, t, 0.14, 0.5, 0.5); knock(t, 800, 0.09, 1.1); knock(t + 0.02, 2600, 0.05, 0.4); }, // 厚纸板落在木桌上
  meeple: (t) => { tone(880, t, 0.09, 0.16, 0.8); tone(1490, t, 0.05, 0.08, 0.8); knock(t, 1900, 0.04, 0.7); }, // 木头轻敲
  mine: (t) => [7, 11, 14].forEach((n, i) => pluck(note(n), t + i * 0.12, 0.5)),
  score: (t, n) => { for (let i = 0; i < Math.min(8, 2 + Math.floor(n / 2)); i++) pluck(note(7 + i), t + i * 0.08, 0.42); },
  bell: (t) => { for (const [k, g, len] of [[1, 0.2, 2.8], [2, 0.12, 2.2], [2.4, 0.1, 1.6], [3, 0.06, 1.2], [4.5, 0.04, 0.8]]) tone(293.7 * k, t, len, g); },
  over: (t) => {
    [7, 11, 14, 13, 12, 11, 14].forEach((n, i) => pluck(note(n), t + i * 0.2, 0.5));
    for (const n of [0, 4, 7, 14]) pluck(note(n), t + 1.5, 0.45);
  },
};
export function play(name, detail = 0) {
  if (ctx && sound.mode !== "off") EFFECTS[name](ctx.currentTime + 0.005, detail);
}

/** 背景音乐：六八拍，低音弹空五度，上面的旋律随意走。每弹 6 小节歇 2 小节 */
function compose() {
  if (sound.mode !== "full" || document.hidden) { next = ctx.currentTime + 0.4; return; }
  for (; next < ctx.currentTime + 0.9; next += 0.24, beat++) {
    const at = beat % 6, bar = Math.floor(beat / 6) % 8;
    if (at === 0) pluck(note(bar % 2 ? -3 : 0), next, 0.3, [music]);
    if (at === 3 && Math.random() < 0.7) pluck(note(4), next, 0.16, [music]);
    if (bar > 5) continue;
    if (at % 3 && Math.random() < 0.55) continue; // 强拍总要弹，弱拍时有时无
    step = Math.max(5, Math.min(15, step + [-2, -1, -1, 1, 1, 2][Math.floor(Math.random() * 6)]));
    if (bar === 5 && at === 3) step = 7; // 句尾回到主音
    pluck(note(step), next, at === 0 ? 0.28 : 0.2, [music]);
  }
}

export function nextMode() {
  sound.mode = MODES[(MODES.indexOf(sound.mode) + 1) % MODES.length];
  write(KEY, sound.mode);
}
