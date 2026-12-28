// 板块：一批厚纸板方块，正面印着插画。块内某个区域可以单独打光。
import * as THREE from "three";
import { ARTS } from "./shared/tiles.js";
import { RES, areasOf } from "./shared/areas.js";

export const THICK = 0.05; // 厚度。正面在 y = 0，桌面在 y = -THICK
const PIXELS = 512, COLS = 3, PER_SHEET = 6, REGIONS = 8;
const EDGE = 0.494; // 每块比格子略小，拼在一起看得见接缝

const sheetOf = (art) => `art/tiles-${Math.floor(art / PER_SHEET) + 1}.webp`;
const placeOf = (art) => [art % COLS, Math.floor((art % PER_SHEET) / COLS)];
/** 界面里用的单块插画，顺时针转 angle 度 */
export function tileStyle(art, angle = 0) {
  const [col, row] = placeOf(art);
  return `background-image:url(${sheetOf(art)});background-position:${col * 50}% ${row * 100}%;transform:rotate(${angle}deg)`;
}

function layers(data, size, format, type, more) {
  const t = new THREE.DataArrayTexture(data, size, size, ARTS.length);
  return Object.assign(t, { format, type, needsUpdate: true }, more);
}

/** 载入全部插画，和每幅的区域网格一起做成贴图 */
export async function loadTiles() {
  const names = [...new Set(ARTS.map((_, i) => sheetOf(i)))];
  const sheets = new Map(await Promise.all(names.map(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    return [src, img];
  })));
  const pen = Object.assign(document.createElement("canvas"), { width: PIXELS, height: PIXELS }).getContext("2d", { willReadFrequently: true });
  const pictures = new Uint8Array(PIXELS * PIXELS * 4 * ARTS.length), cells = RES * RES;
  const edges = new Uint16Array(cells * 2 * ARTS.length), ids = new Uint8Array(cells * 4 * ARTS.length);
  ARTS.forEach((_, i) => {
    const [col, row] = placeOf(i), area = areasOf(i);
    pen.drawImage(sheets.get(sheetOf(i)), col * PIXELS, row * PIXELS, PIXELS, PIXELS, 0, 0, PIXELS, PIXELS);
    pictures.set(pen.getImageData(0, 0, PIXELS, PIXELS).data, i * PIXELS * PIXELS * 4);
    ids.set(area.ids, i * cells * 4);
    for (let c = 0; c < cells; c++) {
      edges[(i * cells + c) * 2] = THREE.DataUtils.toHalfFloat(area.city[c]);
      edges[(i * cells + c) * 2 + 1] = THREE.DataUtils.toHalfFloat(area.road[c]);
    }
  });
  const smooth = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  return {
    pictures: layers(pictures, PIXELS, THREE.RGBAFormat, THREE.UnsignedByteType, {
      colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 8,
    }),
    edges: layers(edges, RES, THREE.RGFormat, THREE.HalfFloatType, smooth),
    ids: layers(ids, RES, THREE.RGBAFormat, THREE.UnsignedByteType, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }),
  };
}

/** 圆角方块，正面朝上 */
function slab() {
  const e = EDGE - 0.006, r = 0.028, s = new THREE.Shape();
  s.moveTo(-e + r, -e).lineTo(e - r, -e).quadraticCurveTo(e, -e, e, -e + r).lineTo(e, e - r).quadraticCurveTo(e, e, e - r, e)
    .lineTo(-e + r, e).quadraticCurveTo(-e, e, -e, e - r).lineTo(-e, -e + r).quadraticCurveTo(-e, -e, -e + r, -e);
  return new THREE.ExtrudeGeometry(s, { depth: THICK - 0.012, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 3 })
    .rotateX(-Math.PI / 2).translate(0, -THICK + 0.006, 0);
}

const PAINT = /* glsl */ `
uniform mediump sampler2DArray uPictures;
uniform highp sampler2DArray uEdges;
uniform mediump sampler2DArray uIds;
uniform highp sampler2D uGlow;
uniform float uTime;
varying vec2 vPlan;
varying vec2 vLook;
varying float vUp;
vec3 lit;

void paint(inout vec3 color) {
  vec2 at = clamp(vPlan, 0., 1.);
  color = texture(uPictures, vec3(at, vLook.x)).rgb;
  vec2 e = texture(uEdges, vec3(at, vLook.x)).rg; // 离城墙、路边多远，里面为正
  vec4 id = texture(uIds, vec3(at, vLook.x)) * 255.;
  float region = id.a < 254. ? id.a : e.g > 0. ? id.g : e.r > 0. ? id.r : id.b;
  if (region > 7.5) return;
  vec4 glow = texelFetch(uGlow, ivec2(int(region + .5), int(vLook.y + .5)), 0);
  if (glow.a < .004) return;
  float inside = region == id.a ? .2 - length(at - .5) * .2 : e.g > 0. ? e.g : e.r > 0. ? e.r : min(-e.r, -e.g);
  float rim = smoothstep(.045, .0, inside), wave = .5 + .5 * sin((vPlan.x + vPlan.y) * 14. - uTime * 3.);
  color = mix(color, color * 1.25 + glow.rgb * .10, glow.a);
  lit = glow.rgb * glow.a * (rim * 1.1 + .10 + .09 * wave);
}
`;

/** 一批板块，一次画完 */
export class Tiles {
  constructor({ pictures, edges, ids }, clock, capacity) {
    this.matrix = new THREE.Matrix4();
    this.glowing = new Uint8Array(REGIONS * capacity * 4);
    this.glowMap = new THREE.DataTexture(this.glowing, REGIONS, capacity, THREE.RGBAFormat);
    this.glowMap.needsUpdate = true;
    const geometry = slab();
    this.looks = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2); // 用哪幅插画、第几块
    geometry.setAttribute("aLook", this.looks);
    const material = new THREE.MeshPhysicalMaterial({ roughness: 1, specularIntensity: 0 }); // 不反光，插画才不发灰
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { uPictures: { value: pictures }, uEdges: { value: edges }, uIds: { value: ids }, uGlow: { value: this.glowMap }, uTime: clock });
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec2 aLook; varying vec2 vPlan; varying vec2 vLook; varying float vUp;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPlan = position.xz + .5; vLook = aLook; vUp = normal.y;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${PAINT}`)
        .replace("#include <map_fragment>", "lit = vec3(0.);\nif (vUp > .3) paint(diffuseColor.rgb); else diffuseColor.rgb = vec3(.52, .40, .25);")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += lit;");
    };
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.count = 0;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  set(i, art) {
    this.looks.setXY(i, art, i);
    this.looks.needsUpdate = true;
    this.mesh.count = Math.max(this.mesh.count, i + 1);
  }
  /** 第 i 块摆在 (x, z)，离桌面 h 高，从上往下看逆时针转 angle */
  pose(i, x, h, z, angle) {
    this.mesh.setMatrixAt(i, this.matrix.makeRotationY(angle).setPosition(x, h, z));
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  /** 给第 i 块的某个区域打光，strength 为 0 就是熄灭 */
  glow(i, region, color, strength) {
    this.glowing.set([color.r * 255, color.g * 255, color.b * 255, Math.max(0, Math.min(1, strength)) * 255], (i * REGIONS + region) * 4);
    this.glowMap.needsUpdate = true;
  }
  clear() {
    this.glowing.fill(0);
    this.glowMap.needsUpdate = true;
    this.mesh.count = 0;
  }
}

/** 木桌 */
export async function makeTable() {
  const map = await new THREE.TextureLoader().loadAsync("art/table.webp");
  Object.assign(map, { colorSpace: THREE.SRGBColorSpace, wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });
  map.repeat.setScalar(400 / 8);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, color: new THREE.Color(1.75, 1.5, 1.2), roughness: 0.7 }));
  mesh.position.y = -THICK;
  mesh.receiveShadow = true;
  return mesh;
}
