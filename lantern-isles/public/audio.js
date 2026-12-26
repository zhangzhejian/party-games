// 音效全部用 WebAudio 现场合成，没有音频文件
import { read, write } from "./net.js";

const KEY = "lantern-isles.muted";
let ctx = null, out = null, muted = read("localStorage", KEY) === "1";

export const isMuted = () => muted;
export function toggleMute() {
  muted = !muted;
  write("localStorage", KEY, muted ? "1" : null);
  if (!muted) play("lamp");
}

// 浏览器要求先有一次点击才能出声。触屏按下不算，抬起后的 click 才算，所以两个都听
function unlock() {
  if (!ctx) {
    ctx = new (window.AudioContext ?? window.webkitAudioContext)();
    out = ctx.createGain();
    out.gain.value = 0.5;
    out.connect(ctx.destination);
  }
  if (ctx.state !== "running") ctx.resume(); // iPhone 来电或锁屏后会停在 interrupted
}
for (const type of ["pointerdown", "click"]) window.addEventListener(type, unlock, true);

/** 一个音：频率、起始时间、时长、音量、波形、滑到的频率 */
function tone(freq, at = 0, length = 0.3, gain = 0.3, type = "sine", to = freq) {
  const t = ctx.currentTime + at, osc = ctx.createOscillator(), env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + length);
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(env).connect(out);
  osc.start(t);
  osc.stop(t + length + 0.05);
}

/** 一小段噪声，用来做木头和骰子的敲击声 */
function knock(at, freq, gain, length = 0.05) {
  const t = ctx.currentTime + at, n = Math.floor(ctx.sampleRate * length);
  const buffer = ctx.createBuffer(1, n, ctx.sampleRate), data = buffer.getChannelData(0);
  for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const src = ctx.createBufferSource(), band = ctx.createBiquadFilter(), env = ctx.createGain();
  src.buffer = buffer;
  band.type = "bandpass"; band.frequency.value = freq; band.Q.value = 2.2;
  env.gain.value = gain;
  src.connect(band).connect(env).connect(out);
  src.start(t);
}

const SOUNDS = {
  dice() { for (let i = 0; i < 9; i++) knock(i * 0.065 + Math.random() * 0.025, 1700 + Math.random() * 1500, 1.1); knock(0.68, 900, 1.6, 0.08); },
  bridge() { knock(0, 420, 2.4, 0.09); knock(0.1, 520, 1.8, 0.08); },
  lamp() { knock(0, 380, 1.6, 0.08); [784, 1175, 1568].forEach((f, i) => tone(f, 0.05 + i * 0.07, 0.9, 0.12)); },
  tower() { knock(0, 300, 2, 0.12); [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.05 + i * 0.09, 1.1, 0.13)); },
  gain() { [988, 1319].forEach((f, i) => tone(f, i * 0.07, 0.22, 0.1, "triangle")); },
  trade() { [659, 880, 659].forEach((f, i) => tone(f, i * 0.09, 0.25, 0.12, "triangle")); },
  whale() { tone(92, 0, 1.5, 0.4, "sine", 168); tone(184, 0.25, 1.3, 0.16, "sine", 118); },
  horn() { tone(147, 0, 1.2, 0.18, "sawtooth", 139); tone(220, 0.02, 1.2, 0.1, "sawtooth", 208); },
  card() { [587, 740, 880].forEach((f, i) => tone(f, i * 0.06, 0.5, 0.1)); },
  loss() { tone(330, 0, 0.35, 0.16, "triangle", 196); },
  ask() { [880, 1109].forEach((f, i) => tone(f, i * 0.13, 0.3, 0.13)); },
  turn() { [587, 880, 1175].forEach((f, i) => tone(f, i * 0.12, 0.7, 0.18)); },
  title() { [523, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.08, 0.8, 0.13, "triangle")); },
  win() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.14, 1.2, 0.18, "triangle")); },
};

export function play(name) {
  if (!muted && ctx?.state === "running") SOUNDS[name]();
}
