// Hero: real 3D plants and bettas (built in Blender from the supplied photos) in front of the living water plate.
//   assets/img/water.webp           - underwater plate (surface, sun, rays, dark bed): animated backdrop, shown once
//   assets/models/hero-plants.glb   - soil, grass, stalks, photo-textured leaves and lily pads
//   assets/models/betta1/2.glb      - 3D bettas: rounded bodies + thin curling fins, textured from the photos
// Story: betta 1 swims in and blows the word "Dream" in bubbles, betta 2 blows "Aquarium"; then they drift apart
// and wander slowly, pausing with their fins moving. Plants sway; scrolling glides the camera into the tank.
// (Earlier versions: js/hero-3d.js.)
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";

const canvas = document.getElementById("tank");
const loaderEl = document.getElementById("loader");
const heroEl = document.getElementById("hero");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const isSmall = matchMedia("(max-width: 760px)").matches;

const WATER_ASPECT = 848 / 1264;
const SUN_UV = new THREE.Vector2(0.399, 0.03);
const BED = new THREE.Color(0x020c0e);            // same as --bg in style.css
// The two title lines come from the page's <h1>, so editing the heading changes the bubbles too.
function titleWords() {
  const words = (document.getElementById("heroTitle")?.textContent || "Dream Aquarium").trim().split(/\s+/);
  let cut = 1, best = Infinity;                      // the split that makes the two lines closest in length
  for (let i = 1; i <= words.length; i++) {
    const longest = Math.max(words.slice(0, i).join(" ").length, words.slice(i).join(" ").length);
    if (longest < best) { best = longest; cut = i; }
  }
  return [words.slice(0, cut).join(" "), words.slice(cut).join(" ")];
}
const TITLE_Y = { line1: 0.77, fish: 0.46 };       // screen heights from the bottom: title lines, and where the bettas meet

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
} catch (e) {
  loaderEl.classList.add("done");
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.autoClear = false;

const U = {
  uTime: { value: 0 },
  uAspect: { value: 1 },
  uMouse: { value: new THREE.Vector2(-9, -9) },       // screen space (x 0..aspect, y 0..1 up)
  uMouse3: { value: new THREE.Vector3(99, 99, 99) },  // plants' local space
  uMouseStrength: { value: 0 },
  uParallax: { value: new THREE.Vector2() },
  uScroll: { value: 0 },
};

// ================= backdrop: the water photo (screen space) =================
const bgScene = new THREE.Scene();
const screenCam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
const NOISE = `
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }`;

function waterMaterial(map) {
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  return new THREE.ShaderMaterial({
    depthWrite: false, depthTest: false,
    uniforms: { ...U, uMap: { value: map }, uSun: { value: SUN_UV }, uImgAspect: { value: WATER_ASPECT }, uBed: { value: BED } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D uMap; uniform vec2 uSun; uniform float uImgAspect; uniform vec3 uBed;
      uniform float uTime, uAspect, uMouseStrength, uScroll; uniform vec2 uMouse, uParallax;
      ${NOISE}
      vec3 plate(vec2 q, float bias){ return texture2D(uMap, vec2(clamp(q.x, 0.0, 1.0), 1.0 - q.y), bias).rgb; }
      void main(){
        float t = uTime;
        vec2 s = vec2(vUv.x * uAspect, 1.0 - vUv.y);
        float zoom = 1.04 + uScroll * 0.1;
        float cx = uAspect * 0.5;
        vec2 p = vec2((s.x - cx) / (zoom * uImgAspect) + 0.5, (s.y - 0.5) / zoom + 0.5 + uScroll * 0.12);
        p += uParallax * vec2(-0.008, 0.005);
        float surf = 1.0 - smoothstep(0.08, 0.3, p.y);
        vec2 w = vec2(
          sin(p.y * 70.0 + t * 1.7 + sin(p.x * 9.0 + t * 0.6) * 2.0) * 0.0045 + (fbm(p * vec2(6.0, 18.0) + vec2(t * 0.15, t * 0.4)) - 0.5) * 0.012,
          sin(p.x * 34.0 - t * 1.3) * 0.0025 + (fbm(p * vec2(10.0, 14.0) - t * 0.25) - 0.5) * 0.006);
        vec2 sc = vec2(vUv.x * uAspect, vUv.y);
        float md = length(sc - uMouse);
        w += normalize(sc - uMouse + 1e-4) * sin(md * 60.0 - t * 6.0) * exp(-md * 6.0) * 0.004 * uMouseStrength * surf;
        vec2 q = p + w * surf + w * 0.12 * (1.0 - surf);
        vec3 inner = plate(q, 0.0);
        vec3 edgeL = (plate(vec2(0.02, q.y), 5.0) + plate(vec2(0.07, q.y), 5.0) + plate(vec2(0.13, q.y), 5.0)) / 3.0;
        vec3 edgeR = (plate(vec2(0.87, q.y), 5.0) + plate(vec2(0.93, q.y), 5.0) + plate(vec2(0.98, q.y), 5.0)) / 3.0;
        vec3 outer = q.x < 0.5 ? edgeL : edgeR;
        float past = q.x < 0.5 ? -q.x : q.x - 1.0;
        float sideShine = fbm(vec2(s.x * 2.4 + t * 0.08, p.y * 22.0 - t * 0.35)) * fbm(vec2(s.x * 6.0 - t * 0.1, p.y * 8.0));
        outer *= 0.82 + surf * (sideShine - 0.25) * 0.9;
        vec3 col = mix(inner, outer, smoothstep(-0.2, -0.01, past));
        col *= 1.0 + surf * (fbm(q * vec2(14.0, 40.0) + vec2(t * 0.3, -t * 0.9)) - 0.45) * 0.5;
        vec2 sd = (p - uSun) * vec2(uImgAspect, 1.0);
        float r = length(sd), ang = atan(sd.y, sd.x);
        float star = pow(abs(sin(ang * 9.0 + t * 0.05)), 40.0) + pow(abs(sin(ang * 13.0 - t * 0.04 + 1.0)), 60.0) * 0.6;
        col += vec3(1.0, 0.97, 0.85) * (exp(-r * 30.0) * (0.22 + 0.12 * sin(t * 1.3)) + exp(-r * 6.0) * 0.07 + star * exp(-r * 14.0) * 0.12);
        float fan = atan(p.x - uSun.x, (p.y - uSun.y) * 1.4);
        float shafts = fbm(vec2(fan * 9.0 + t * 0.06, t * 0.08)) * fbm(vec2(fan * 23.0 - t * 0.09, 3.0));
        col += vec3(0.25, 0.55, 0.5) * shafts * exp(-abs(fan) * 2.4) * (1.0 - smoothstep(0.3, 0.95, p.y)) * smoothstep(0.18, 0.32, p.y) * 0.55;
        col *= 1.0 - smoothstep(0.55, 1.6, abs(s.x - cx) / uAspect * 2.0) * 0.35;
        col = mix(col, uBed, smoothstep(0.8, 0.98, s.y));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

function makeSpecks(n) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) { pos[i * 3] = Math.random(); pos[i * 3 + 1] = Math.random(); seed[i] = Math.random(); }
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  return new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    uniforms: { ...U, uPx: { value: 1 } },
    vertexShader: `
      attribute float aSeed; uniform float uTime, uAspect, uPx; uniform vec2 uParallax; varying float vA;
      void main(){
        vec2 p = position.xy;
        p.y = fract(p.y + uTime * (0.006 + aSeed * 0.01));
        p.x += sin(uTime * 0.3 + aSeed * 40.0) * 0.01;
        p += uParallax * (0.004 + aSeed * 0.01);
        vA = (0.25 + 0.75 * aSeed) * smoothstep(0.12, 0.3, p.y) * smoothstep(1.0, 0.6, p.y);
        gl_PointSize = (1.0 + aSeed * 2.2) * uPx;
        gl_Position = projectionMatrix * viewMatrix * vec4(p.x * uAspect, p.y, 0.0, 1.0);
      }`,
    fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.75, 0.95, 0.9) * smoothstep(0.5, 0.0, d) * vA * 0.6, 1.0); }`,
  }));
}

// ================= 3D tank =================
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 40);
// plants are centred and low in the frame (roots near the bottom), open water above for the title
const cam = { x: 0, y: 0.9, z: 5.9, tx: 0, ty: 1.55, tz: 0 };

scene.add(new THREE.HemisphereLight(0x9ad8cc, 0x0b0f0c, 1.15));
const sun = new THREE.DirectionalLight(0xfff4dc, 2.4); sun.position.set(-0.6, 6, 2.5); scene.add(sun);
const rim = new THREE.DirectionalLight(0x8fe0d0, 1.4); rim.position.set(0.5, 3, -4); scene.add(rim);
const fishFill = new THREE.DirectionalLight(0xffffff, 0.7); fishFill.position.set(0, 1, 6); scene.add(fishFill);

const CAUSTIC = `
  vec2 cHash(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
  float cVor(vec2 p, float t){
    vec2 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y)); vec2 o = 0.5 + 0.45 * sin(t + 6.2831 * cHash(i + g));
      float d = length(g + o - f);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
    }
    return d2 - d1;
  }
  float caustic(vec3 p, float t){ return pow(1.0 - smoothstep(0.0, 0.16, cVor(p.xz * 2.2 + p.y * 0.4, t * 0.7)), 2.5); }`;

function patchPlant(material, { leaf }) {
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: U.uTime, uMouse3: U.uMouse3, uMouseStrength: U.uMouseStrength });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>
        attribute vec3 _root; attribute float _bend;
        uniform float uTime, uMouseStrength; uniform vec3 uMouse3;
        varying vec3 vW;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        float bb = min(_bend * _bend, 2.5);
        float ph = _root.z;
        transformed.x += (sin(uTime * 0.9 + ph + _bend * 1.5) * 0.045 + sin(uTime * 0.5 + _root.x * 2.0) * 0.03) * bb;
        transformed.z += cos(uTime * 0.7 + ph * 1.3 + _bend) * 0.03 * bb;
        vec2 dm = vec2(_root.x - uMouse3.x, (position.y - uMouse3.y) * 0.8);
        float near = exp(-dot(dm, dm) * 5.0) * uMouseStrength;
        transformed.x += sin(uTime * 6.0 + _bend * 9.0 + ph) * 0.025 * bb * near;
        transformed.z += cos(uTime * 5.0 + _bend * 7.0 + ph) * 0.02 * bb * near;`)
      .replace("#include <project_vertex>", `#include <project_vertex>
        vW = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
        uniform float uTime; varying vec3 vW;
        ${CAUSTIC}`)
      .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
        ${leaf ? "if (vW.y < 0.2) discard;   // no lily pads on the bed (they read as stones)" : ""}`)
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>
        float lit = smoothstep(-0.05, 0.6, vW.y);
        gl_FragColor.rgb *= mix(${leaf ? "0.6" : "0.5"}, 1.0, lit);
        gl_FragColor.rgb += diffuseColor.rgb * caustic(vW, uTime) * 0.35 * lit;
        ${leaf ? `gl_FragColor.rgb += diffuseColor.rgb * vec3(0.55, 0.75, 0.35) * 0.25 * lit;` : `
          // grass stays visible right down to the soil; only the very base dips into the dark bed
          gl_FragColor.rgb = mix(vec3(0.008, 0.047, 0.055) * 0.6, gl_FragColor.rgb, smoothstep(-0.05, 0.07, vW.y));`}`);
  };
  material.customProgramCacheKey = () => "plant" + leaf;
}

// soil: near-black, only just visible, fading out around the plants so it melts into the dark bed
function patchSoil(material) {
  material.transparent = true;
  material.depthWrite = false;
  material.color.setRGB(0.18, 0.17, 0.16);
  material.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vL;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvL = position;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vL;")
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>
        float r = length(vec2(vL.x / 1.75, (vL.z + 0.1) / 0.75));
        gl_FragColor.a *= 1.0 - smoothstep(0.65, 1.0, r);`);
  };
  material.customProgramCacheKey = () => "soil";
}

function patchFish(material, u) {
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: U.uTime, uPhase: u.phase, uEffort: u.effort, uFinPhase: u.finPhase });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>
        attribute float _body; uniform float uPhase, uEffort, uFinPhase; varying vec3 vW; varying float vFin;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        float a = clamp((0.42 - position.x) / 1.0, 0.0, 1.0);          // 0 at the head -> 1 at the tail tip
        float fin = 1.0 - _body;
        vFin = fin;
        // body: a gentle travelling wave, stronger when swimming
        transformed.z += sin(uPhase - a * 4.0) * 0.05 * pow(a, 1.7) * (0.4 + uEffort * 1.2);
        // long fins billow slowly all the time (even when hovering), like a betta's veil
        transformed.z += sin(uFinPhase + position.y * 6.0 + a * 4.5) * 0.04 * fin * (0.3 + a);
        transformed.y += sin(uFinPhase * 0.7 + a * 5.0 + position.x * 3.0) * 0.018 * fin * a;
        transformed.x += sin(uFinPhase * 0.9 + position.y * 5.0) * 0.01 * fin * a;`)
      .replace("#include <project_vertex>", `#include <project_vertex>
        vW = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
        uniform float uTime; varying vec3 vW; varying float vFin;
        ${CAUSTIC}`)
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>
        vec3 V = normalize(cameraPosition - vW);
        float fres = pow(1.0 - abs(dot(normalize(vNormal), V)), 3.0);
        // iridescent sheen on the scales, light glowing through the thin fins, caustic shimmer
        gl_FragColor.rgb += vec3(0.5, 0.75, 1.0) * fres * 0.22 * (1.0 - vFin);
        gl_FragColor.rgb += diffuseColor.rgb * 0.35 * vFin;
        gl_FragColor.rgb += diffuseColor.rgb * caustic(vW, uTime) * 0.2;`);
  };
  material.customProgramCacheKey = () => "betta";
}

// ================= bubble title =================
// "Dream" / "Aquarium" sampled from text into bubble targets; bubbles leave the fish's mouth and settle into the letters.
const overlay = new THREE.Scene();
const bubbles = { points: null, n: 0, data: [], words: [] };

async function buildTitle() {
  try { await document.fonts.load('600 200px "Fraunces"'); } catch (e) { /* fall back to Georgia */ }
  const step = isSmall ? 7 : 6;
  const all = [];
  titleWords().forEach((word, wi) => {
    const c = document.createElement("canvas"); const g = c.getContext("2d");
    const fs = 200;
    g.font = `600 ${fs}px Fraunces, Georgia, serif`;
    const w = Math.ceil(g.measureText(word).width) + 20, h = Math.ceil(fs * 1.25);
    c.width = w; c.height = h;
    g.font = `600 ${fs}px Fraunces, Georgia, serif`; g.fillStyle = "#fff"; g.textBaseline = "middle";
    g.fillText(word, 10, h / 2);
    const px = g.getImageData(0, 0, w, h).data;
    const pts = [];
    for (let y = 0; y < h; y += step) for (let x = (y / step) % 2 ? step / 2 : 0; x < w; x += step) {
      if (px[(y * w + Math.floor(x)) * 4 + 3] > 140) pts.push([x / w, 1 - y / h]);
    }
    bubbles.words.push({ word, aspect: w / h, pts: pts.length, canvas: c });
    pts.forEach((p) => all.push({ word: wi, u: p[0], v: p[1] }));
  });
  const n = all.length;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute("aSize", new THREE.BufferAttribute(new Float32Array(n), 1));
  g.setAttribute("aAlpha", new THREE.BufferAttribute(new Float32Array(n), 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false,
    uniforms: { uPx: { value: renderer.getPixelRatio() } },
    vertexShader: `
      attribute float aSize, aAlpha; uniform float uPx; varying float vA;
      void main(){ vA = aAlpha; gl_PointSize = aSize * uPx; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying float vA;
      void main(){
        vec2 c = gl_PointCoord - 0.5; float d = length(c);
        if (d > 0.5) discard;
        // a bubble: clear middle, bright rim, a small highlight
        float rim = smoothstep(0.5, 0.42, d) * (0.25 + 0.75 * smoothstep(0.2, 0.46, d));
        float hi = smoothstep(0.16, 0.0, length(c - vec2(-0.16, 0.16)));
        vec3 col = mix(vec3(0.72, 0.95, 0.95), vec3(1.0), hi);
        gl_FragColor = vec4(col, min(1.0, rim * 1.05 + hi + 0.12) * vA);
      }`,
  });
  bubbles.points = new THREE.Points(g, m);
  bubbles.points.frustumCulled = false;
  overlay.add(bubbles.points);
  // once the bubbles have gathered, the letters turn solid white (same canvas the bubbles were sampled from)
  bubbles.solidAlpha = { value: 0 };
  bubbles.solid = bubbles.words.map((w) => {
    const t = new THREE.CanvasTexture(w.canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0), new THREE.MeshBasicMaterial({
      map: t, transparent: true, depthTest: false, depthWrite: false, opacity: 0, toneMapped: false }));
    mesh.renderOrder = 2;
    overlay.add(mesh);
    return mesh;
  });
  bubbles.n = n;
  bubbles.data = all.map((b) => ({ ...b, state: 0, t0: 0, dur: rnd(1.4, 2.4), size: rnd(0.55, 1.15),
    from: new THREE.Vector2(), ctrl: new THREE.Vector2(), ph: Math.random() * 6.28, pushX: 0, pushY: 0 }));
  layoutTitle();
}

// where each word sits on screen (screen units: x 0..aspect, y 0..1 up)
function layoutTitle() {
  if (!bubbles.n) return;
  const A = U.uAspect.value;
  const widest = Math.max(...bubbles.words.map((w) => w.aspect));
  const lineH = Math.min(isSmall ? 0.11 : 0.18, (A * 0.92) / widest);   // long titles shrink to fit the screen
  const ys = [TITLE_Y.line1, TITLE_Y.line1 - lineH * 0.74];          // tight leading between the two words
  bubbles.layout = bubbles.words.map((w, i) => {
    const h = lineH, wd = h * w.aspect;
    return { x0: A / 2 - wd / 2, y0: ys[i] - h / 2, w: wd, h };
  });
  bubbles.pxPerUnit = canvas.clientHeight;
  if (bubbles.solid) bubbles.solid.forEach((m, i) => { const L = bubbles.layout[i]; m.position.set(L.x0, L.y0, 0); m.scale.set(L.w, L.h, 1); });
  const step = isSmall ? 7 : 6;
  bubbles.baseSize = Math.max(3, (lineH * canvas.clientHeight) / (250 / step) * 1.15);
}
function targetOf(b) {
  const L = bubbles.layout[b.word];
  return [L.x0 + b.u * L.w, L.y0 + b.v * L.h];
}

// ================= load =================
const manager = new THREE.LoadingManager();
const draco = new DRACOLoader(manager).setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/");
const gltf = new GLTFLoader(manager).setDRACOLoader(draco);
const texLoader = new THREE.TextureLoader(manager);
const loadTex = (url) => new Promise((res, rej) => texLoader.load(url, (t) => { t.colorSpace = THREE.SRGBColorSpace; res(t); }, undefined, rej));
const rnd = (a, b) => a + Math.random() * (b - a);

let plants = null, specks = null, startTime = 0;
const fishes = [];

Promise.all([loadTex("assets/img/water.webp"), gltf.loadAsync("assets/models/hero-plants.glb"),
             gltf.loadAsync("assets/models/betta1.glb"), gltf.loadAsync("assets/models/betta2.glb"), buildTitle()])
  .then(([waterTex, plantsG, b1, b2]) => {
    const water = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0), waterMaterial(waterTex));
    water.userData.fill = true;
    bgScene.add(water);
    specks = makeSpecks(isSmall ? 70 : 150); bgScene.add(specks);

    plants = plantsG.scene;
    plants.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      m.side = THREE.DoubleSide;
      if (/leaf/i.test(m.name)) {
        m.transparent = false; m.alphaTest = 0.45; m.alphaToCoverage = true; m.roughness = 0.5;
        if (m.map) m.map.anisotropy = 4;
        patchPlant(m, { leaf: true });
      } else if (/stem/i.test(m.name)) {
        patchPlant(m, { leaf: false });
      } else {
        o.visible = false;      // the soil slab read as a floating rock; the dark bed of the water plate is the ground
      }
    });
    scene.add(plants);

    [[b1, 0], [b2, 1]].forEach(([g, i]) => {
      const mesh = g.scene.getObjectByProperty("isMesh", true);
      const u = { phase: { value: 0 }, effort: { value: 0 }, finPhase: { value: Math.random() * 6 } };
      const m = mesh.material;
      // closed shell: draw only the outside, so the inside of the body can never show when it turns
      m.side = THREE.FrontSide; m.transparent = false; m.alphaTest = 0.3; m.alphaToCoverage = true; m.roughness = 0.3;
      patchFish(m, u);
      const holder = new THREE.Group(); holder.add(g.scene); scene.add(holder);
      fishes.push({ i, holder, u, size: isSmall ? 0.42 : 0.56,
        pos: new THREE.Vector3(i === 0 ? -3.4 : 3.4, 1.7, 0.9), vel: new THREE.Vector3(),
        target: new THREE.Vector3(), yaw: i === 0 ? 0 : Math.PI, mode: "start", timer: 0, flee: 0, phase: Math.random() * 6,
        emitted: 0, word: i });
    });

    window.__hero = { scene, camera, plants, fishes, bubbles };
    resize();
    startTime = U.uTime.value;
    loaderEl.classList.add("done");
    canvas.classList.add("ready");
  })
  .catch((err) => { console.error("Hero failed to load", err); loaderEl.classList.add("done"); });

// ================= screen <-> world helpers =================
const raycaster = new THREE.Raycaster(), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector2();
function screenToWorld(sx, sy, z, out) {
  const A = U.uAspect.value;
  raycaster.setFromCamera(tmp2.set((sx / A) * 2 - 1, sy * 2 - 1), camera);
  return raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -z), out);
}
function worldToScreen(v, out) {
  tmp.copy(v).project(camera);
  return out.set((tmp.x + 1) / 2 * U.uAspect.value, (tmp.y + 1) / 2);
}

// ================= fish behaviour =================
// script: enter -> stop beside its word -> blow the word -> drift away (opposite directions) -> wander with pauses
const FISH_Z = 0.9;
const MOUTH = new THREE.Vector3(0.5, -0.03, 0);
function standPoint(f) {
  // both bettas meet at the centre below the title, facing each other, mouths clearly visible
  const A = U.uAspect.value;
  const gap = isSmall ? 0.13 : 0.19;
  return screenToWorld(A / 2 + (f.i === 0 ? -gap : gap), TITLE_Y.fish, FISH_Z, new THREE.Vector3());
}
function wanderTarget(f) {
  const A = U.uAspect.value;
  screenToWorld(rnd(0.08, 0.92) * A, rnd(0.18, 0.55), rnd(0.2, 1.2), f.target);
  f.timer = rnd(6, 11);
}
const mouth = new THREE.Vector3(), mouthS = new THREE.Vector2();
function updateFish(dt, t) {
  const since = t - startTime;
  for (const f of fishes) {
    let speed = 0.1, hover = false;
    switch (f.mode) {
      case "start":   // both bettas are already at the centre, facing each other, when the page appears
        f.pos.copy(standPoint(f)); f.target.copy(f.pos); f.vel.set(0, 0, 0);
        f.yaw = f.yawGoal = f.i === 0 ? 0 : Math.PI;
        f.mode = "ready"; f.timer = 0;
        break;
      case "ready":   // hover a moment, then both start blowing together
        hover = true; f.timer += dt;
        if (since > 0.8) { f.mode = "blow"; f.timer = 0; }
        break;
      case "blow": {
        hover = true;
        f.target.copy(f.pos);
        f.yawGoal = f.i === 0 ? 0 : Math.PI;
        f.timer += dt;
        // both fish breathe out their share of the bubbles at the same time; the bubbles are released in
        // random order, so the whole title forms together rather than letter by letter
        const list = bubbles.order[f.i];
        const total = list.length;
        const rate = total / (reduceMotion ? 1.5 : 3.4);
        const due = Math.min(total, Math.floor(Math.max(0, f.timer - 0.6) * rate));
        if (due > f.emitted) {
          f.holder.localToWorld(mouth.copy(MOUTH));
          worldToScreen(mouth, mouthS);
          for (let k = f.emitted; k < due; k++) {
            const b = bubbles.data[list[k]];
            const [tx, ty] = targetOf(b);
            b.state = 1; b.t0 = t; b.from.copy(mouthS);
            // first drift up out of the mouth, then glide into place
            b.ctrl.set(mouthS.x + (tx - mouthS.x) * 0.25 + rnd(-0.03, 0.03), mouthS.y + (ty - mouthS.y) * 0.55 + rnd(0.02, 0.08));
          }
          f.emitted = due;
        }
        if (f.emitted >= total && f.timer > total / rate + 2.2) {
          f.mode = "depart";      // swim apart in opposite directions
          screenToWorld(f.i === 0 ? 0.13 * U.uAspect.value : 0.87 * U.uAspect.value, f.i === 0 ? 0.36 : 0.3, FISH_Z, f.target);
        }
        break;
      }
      case "depart":
        speed = 0.12;
        if (f.pos.distanceTo(f.target) < 0.1) { f.mode = "pause"; f.timer = rnd(2, 4); }
        break;
      case "pause":
        hover = true; f.timer -= dt;
        if (f.timer <= 0) { f.mode = "wander"; wanderTarget(f); }
        break;
      case "wander":
        speed = 0.11;
        f.timer -= dt;
        if (f.pos.distanceTo(f.target) < 0.1 || f.timer <= 0) { f.mode = "pause"; f.timer = rnd(2.5, 6); }
        break;
    }
    // shy: dart off when the cursor comes very close (only once the title is written)
    if (f.mode === "wander" || f.mode === "pause") {
      raycaster.setFromCamera(ndc, camera);
      const r = raycaster.ray;
      r.closestPointToPoint(f.pos, tmp);
      if (U.uMouseStrength.value > 0.3 && f.pos.distanceTo(tmp) < 0.35 && f.flee <= 0) {
        const away = f.pos.clone().sub(tmp).setY(0).normalize();
        f.target.copy(f.pos).addScaledVector(away, 1.2); f.target.y = THREE.MathUtils.clamp(f.target.y, 0.6, 2.4);
        f.mode = "wander"; f.timer = 6; f.flee = 1.2;
      }
    }
    f.flee = Math.max(0, f.flee - dt);
    if (f.flee > 0) speed = 0.7;

    const want = tmp.subVectors(f.target, f.pos);
    const dist = want.length();
    if (hover || f.mode === "wait") want.set(0, 0, 0);
    else want.setLength(Math.min(speed, dist * 0.6 + 0.01) * (reduceMotion ? 0.6 : 1));

    // heading: bettas mostly show their side; turns are slow and swing through the front
    if (!hover && want.lengthSq() > 1e-5) {
      const dir = Math.sign(want.x || 1);
      f.yawGoal = (dir > 0 ? 0 : Math.PI) + THREE.MathUtils.clamp(-want.z * 2, -0.5, 0.5) * dir;
    }
    let dy = (f.yawGoal ?? f.yaw) - f.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    f.yaw += dy * Math.min(1, dt * (f.flee > 0 ? 3 : 1.1));
    want.multiplyScalar(0.3 + 0.7 * Math.max(0, Math.cos(dy)));
    f.vel.lerp(want, Math.min(1, dt * (f.flee > 0 ? 3 : 0.9)));
    f.pos.addScaledVector(f.vel, dt);

    const effort = THREE.MathUtils.clamp(f.vel.length() / 0.4, 0, 1);
    f.phase += dt * (2.2 + effort * 8 + Math.abs(dy) * 2.5);
    f.u.finPhase.value += dt * (1.6 + effort * 2);
    const h = f.holder;
    h.position.copy(f.pos);
    h.position.y += Math.sin(t * 0.7 + f.i * 2) * 0.018;            // hovering bob
    h.rotation.set(Math.sin(t * 0.5 + f.i) * 0.04, f.yaw, THREE.MathUtils.clamp(f.vel.y * 1.2, -0.3, 0.3) - dy * 0.12);
    h.scale.setScalar(f.size);
    f.u.phase.value = f.phase; f.u.effort.value = effort;
  }
}

// ================= bubbles update =================
function updateBubbles(dt, t) {
  if (!bubbles.n) return;
  const P = bubbles.points.geometry.attributes.position.array;
  const S = bubbles.points.geometry.attributes.aSize.array;
  const Al = bubbles.points.geometry.attributes.aAlpha.array;
  const fade = 1 - THREE.MathUtils.clamp(U.uScroll.value * 2.2, 0, 1);
  const lift = U.uScroll.value * 0.35;
  const m = U.uMouse.value, ms = U.uMouseStrength.value;
  // when every bubble has settled, the words fade into solid white letters and the bubbles melt away
  let settled = 0;
  for (let i = 0; i < bubbles.n; i++) if (bubbles.data[i].state === 2) settled++;
  if (settled === bubbles.n) bubbles.solidAlpha.value = Math.min(1, bubbles.solidAlpha.value + dt * 0.7);
  const sa = bubbles.solidAlpha.value;
  bubbles.solid.forEach((mesh) => { mesh.material.opacity = sa * fade; mesh.position.y = bubbles.layout[bubbles.solid.indexOf(mesh)].y0 + lift * 0.6; });
  const bubbleFade = 1 - sa;
  for (let i = 0; i < bubbles.n; i++) {
    const b = bubbles.data[i];
    if (b.state === 0 || bubbleFade <= 0) { Al[i] = 0; S[i] = 0; continue; }
    const [tx, ty] = targetOf(b);
    let x, y, k = 1;
    if (b.state === 1) {
      k = Math.min(1, (t - b.t0) / b.dur);
      const e = 1 - Math.pow(1 - k, 3);
      const a = 1 - e;
      x = a * a * b.from.x + 2 * a * e * b.ctrl.x + e * e * tx;
      y = a * a * b.from.y + 2 * a * e * b.ctrl.y + e * e * ty;
      x += Math.sin(t * 6 + b.ph) * 0.004 * (1 - e);
      if (k >= 1) b.state = 2;
    } else {
      x = tx + Math.sin(t * 1.3 + b.ph) * 0.0018;
      y = ty + Math.cos(t * 1.1 + b.ph * 1.7) * 0.0018;
    }
    // the cursor parts the bubbles a little; they drift back
    const dx = x - m.x, dyy = y - m.y, d2 = dx * dx + dyy * dyy;
    const push = ms * Math.exp(-d2 / 0.004) * 0.03;
    b.pushX += ((d2 > 1e-6 ? dx / Math.sqrt(d2) : 0) * push - b.pushX) * 0.12;
    b.pushY += ((d2 > 1e-6 ? dyy / Math.sqrt(d2) : 0) * push - b.pushY) * 0.12;
    P[i * 3] = x + b.pushX; P[i * 3 + 1] = y + b.pushY + lift * (0.6 + b.ph / 10); P[i * 3 + 2] = 0;
    // fresh bubbles leave the mouth a little bigger, then shrink into the letter
    S[i] = bubbles.baseSize * b.size * (b.state === 1 ? 1.5 - 0.5 * k : 1) * (1 + Math.sin(t * 2 + b.ph) * 0.06);
    Al[i] = (b.state === 1 ? Math.min(1, k * 3) : 1) * fade * bubbleFade;
  }
  const g = bubbles.points.geometry;
  g.attributes.position.needsUpdate = g.attributes.aSize.needsUpdate = g.attributes.aAlpha.needsUpdate = true;
}

// ================= pointer / scroll / resize =================
const ndc = new THREE.Vector2(), target2 = new THREE.Vector2(-9, -9);
const plantPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), hit = new THREE.Vector3();
let pointerActive = false;
heroEl.addEventListener("pointermove", (e) => {
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width, y = 1 - (e.clientY - r.top) / r.height;
  ndc.set(x * 2 - 1, y * 2 - 1); target2.set(x * U.uAspect.value, y);
  pointerActive = true;
});
heroEl.addEventListener("pointerleave", () => { pointerActive = false; });

const scrollState = { p: 0 };
if (window.gsap && window.ScrollTrigger && !reduceMotion) {
  gsap.registerPlugin(ScrollTrigger);
  gsap.timeline({ scrollTrigger: { trigger: heroEl, start: "top top", end: "bottom bottom", scrub: 1 } })
    .to(scrollState, { p: 1, ease: "none", duration: 1 }, 0);
}

function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  const A = w / h;
  U.uAspect.value = A;
  screenCam.right = A; screenCam.updateProjectionMatrix();
  bgScene.children.forEach((c) => { if (c.userData.fill) c.scale.set(A, 1, 1); });
  if (specks) specks.material.uniforms.uPx.value = renderer.getPixelRatio();
  if (bubbles.points) bubbles.points.material.uniforms.uPx.value = renderer.getPixelRatio();
  camera.aspect = A;
  camera.fov = A < 1 ? 52 : 34;
  camera.updateProjectionMatrix();
  layoutTitle();
}
addEventListener("resize", resize);
resize();

// split the title between the two fish: the left fish fills the left half, the right fish the right half,
// each in random order so every letter grows at the same time
function orderBubbles() {
  if (bubbles.order || !bubbles.n) return;
  const A = U.uAspect.value;
  bubbles.order = [[], []];
  bubbles.data.forEach((b, i) => bubbles.order[targetOf(b)[0] < A / 2 ? 0 : 1].push(i));
  for (const list of bubbles.order) {
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  }
}

// The site editor sends this event while someone types a new heading: redraw the title, already settled.
let retitleTimer;
document.getElementById("heroTitle")?.addEventListener("site-editor:text", () => {
  clearTimeout(retitleTimer);
  retitleTimer = setTimeout(async () => {
    if (!bubbles.n || titleWords().join("|") === bubbles.words.map((w) => w.word).join("|")) return;
    overlay.remove(bubbles.points, ...bubbles.solid);
    bubbles.n = 0; bubbles.words = []; bubbles.order = null;
    await buildTitle();
    bubbles.data.forEach((b) => (b.state = 2));
    bubbles.solidAlpha.value = 1;
    orderBubbles();
    fishes.forEach((f) => (f.emitted = bubbles.order[f.i].length));
  }, 200);
});

// ================= loop =================
let visible = true;
new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(heroEl);
const clock = new THREE.Clock();
const ZERO = new THREE.Vector2();
function tick() {
  requestAnimationFrame(tick);
  if (!visible || document.hidden) { clock.getDelta(); return; }
  frame(Math.min(clock.getDelta(), 0.05));
}
// advance the scene by hand (debugging: the animation pauses while the tab is hidden)
window.__heroStep = (seconds, dt = 1 / 30) => { for (let s = 0; s < seconds; s += dt) frame(dt); };
function frame(dt) {
  const t = (U.uTime.value += dt * (reduceMotion ? 0.5 : 1));
  if (pointerActive) { if (U.uMouse.value.x < -5) U.uMouse.value.copy(target2); else U.uMouse.value.lerp(target2, 0.12); }
  U.uMouseStrength.value += ((pointerActive ? 1 : 0) - U.uMouseStrength.value) * 0.05;
  U.uParallax.value.lerp(pointerActive ? ndc : ZERO, 0.03);
  const p = (U.uScroll.value = scrollState.p);

  const px = U.uParallax.value;
  camera.position.set(cam.x + px.x * 0.15, cam.y + px.y * 0.06 - p * 0.2, cam.z - p * 1.8);
  camera.lookAt(cam.tx + px.x * 0.04, cam.ty - p * 0.55, cam.tz);
  camera.updateMatrixWorld();

  raycaster.setFromCamera(ndc, camera);
  if (plants && pointerActive && raycaster.ray.intersectPlane(plantPlane, hit)) {
    hit.sub(plants.position);
    if (U.uMouse3.value.x > 90) U.uMouse3.value.copy(hit); else U.uMouse3.value.lerp(hit, 0.1);
  }
  if (fishes.length) { orderBubbles(); updateFish(dt, t); }
  updateBubbles(dt, t);

  renderer.clear();
  renderer.render(bgScene, screenCam);
  renderer.clearDepth();
  renderer.render(scene, camera);
  renderer.render(overlay, screenCam);
}
tick();
