// Hero aquarium: loads the Blender exports (assets/models/aquarium.glb + fish.glb) and brings them to life.
//  - fish school with boids steering and scatter away from the cursor / clicks
//  - plants sway and lean away from the cursor (vertex shader)
//  - animated caustic light on every surface, light shafts, bubbles, drifting particles
//  - scroll scrubs a camera dive into the tank (GSAP ScrollTrigger)
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";

const canvas = document.getElementById("tank");
const loaderEl = document.getElementById("loader");
const heroEl = document.getElementById("hero");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const isSmall = matchMedia("(max-width: 760px)").matches;

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
} catch (e) {
  loaderEl.classList.add("done");     // no WebGL: the CSS gradient stays as the hero background
  throw e;
}
let pixelRatio = Math.min(devicePixelRatio, 1.5);
renderer.setPixelRatio(pixelRatio);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.22;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x072a4a, 9, 22);

// Same framing as the Blender HeroCam (27 mm lens -> 67.4 deg horizontal)
const HFOV = THREE.MathUtils.degToRad(67.4);
const camera = new THREE.PerspectiveCamera(38.5, 1, 0.1, 60);
const cam = { px: 0, py: 1.45, pz: 7.0, tx: 0, ty: 1.6, tz: -0.6 };   // driven by scroll
const look = new THREE.Vector3();

// ---------- shared uniforms ----------
const U = {
  uTime: { value: 0 },
  uMouse: { value: new THREE.Vector3(99, 99, 99) },
  uMouseStrength: { value: 0 },
};

// ---------- lights ----------
scene.add(new THREE.HemisphereLight(0xd6f0ff, 0x16301c, 1.55));
const sun = new THREE.DirectionalLight(0xeaf7ff, 2.6); sun.position.set(1.5, 8, 4); scene.add(sun);
const fill = new THREE.DirectionalLight(0x6fb6ff, 0.55); fill.position.set(0, 2, 8); scene.add(fill);

// ---------- backdrop: deep-water gradient + soft glow ----------
const backdrop = new THREE.Mesh(
  new THREE.PlaneGeometry(40, 18),
  new THREE.ShaderMaterial({
    depthWrite: false,
    uniforms: { uTime: U.uTime },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: `
      varying vec2 vUv; uniform float uTime;
      void main(){
        // deep navy, like the reference tank: darkest at the top, a little lighter behind the plants
        vec3 top = vec3(0.002, 0.012, 0.035), mid = vec3(0.006, 0.05, 0.11), low = vec3(0.005, 0.04, 0.085);
        float y = vUv.y;
        vec3 c = mix(low, mid, smoothstep(0.30, 0.48, y));
        c = mix(c, top, smoothstep(0.5, 0.8, y));
        float glow = exp(-pow((vUv.x - 0.55) * 2.4, 2.0)) * smoothstep(0.75, 0.45, y) * 0.3;
        c += vec3(0.01, 0.05, 0.09) * glow * (0.85 + 0.15 * sin(uTime * 0.4));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  })
);
backdrop.position.set(0, 3, -4.2);
scene.add(backdrop);

// ---------- light shafts from the surface ----------
const shaftMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uTime: U.uTime, uSeed: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
  fragmentShader: `
    varying vec2 vUv; uniform float uTime; uniform float uSeed;
    void main(){
      float edge = smoothstep(0.0, 0.5, vUv.x) * smoothstep(1.0, 0.5, vUv.x);
      float fade = smoothstep(0.0, 0.75, vUv.y);
      float flick = 0.55 + 0.45 * sin(uTime * (0.35 + uSeed * 0.2) + uSeed * 7.0);
      gl_FragColor = vec4(vec3(0.45, 0.7, 1.0) * edge * edge * fade * flick * 0.05, 1.0);
    }`,
});
[[-3.4, 1.4, -0.22], [-0.8, 2.2, -0.3], [1.2, 1.1, -0.18], [3.3, 1.8, -0.28], [4.8, 1.0, -0.2]].forEach(([x, w, r], i) => {
  const m = shaftMat.clone(); m.uniforms.uTime = U.uTime; m.uniforms.uSeed = { value: i * 1.37 };
  const s = new THREE.Mesh(new THREE.PlaneGeometry(w, 9), m);
  s.position.set(x, 3.6, -2.6 + i * 0.25); s.rotation.z = r;
  scene.add(s);
});

// ---------- shader patches (caustics, sway, fish swim) ----------
const CAUSTIC_GLSL = `
  varying vec3 vCWorld; varying vec3 vCNormal;
  uniform float uTime;
  vec2 cHash(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
  float cVor(vec2 p, float t){
    vec2 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y)); vec2 o = cHash(i + g);
      o = 0.5 + 0.45 * sin(t + 6.2831 * o);
      float d = length(g + o - f);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
    }
    return d2 - d1;
  }
  float caustic(vec3 p){
    vec2 q = p.xz * 1.35 + vec2(p.y * 0.25, 0.0);
    float a = 1.0 - smoothstep(0.0, 0.16, cVor(q, uTime * 0.7));
    float b = 1.0 - smoothstep(0.0, 0.2, cVor(q * 1.9 + 3.1, uTime * 0.9));
    return pow(a, 2.5) * 0.75 + pow(b, 3.0) * 0.4;
  }`;

// Plants carry two attributes exported from Blender: aRoot (leaf/stem root x, root depth, random phase)
// and aBend (distance from the root along the plant). Every vertex of a leaf shares its root, so a leaf
// bends as one smooth piece - nothing is pushed in two directions.
const SUN_DIR = new THREE.Vector3(1.5, 8, 4).normalize();

function patch(material, { sway = false, fish = false, shell = false, causticStrength = 1.0 } = {}) {
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.uniforms.uMouse = U.uMouse;
    sh.uniforms.uMouseStrength = U.uMouseStrength;
    sh.uniforms.uCaustic = { value: causticStrength };
    sh.uniforms.uSun = { value: SUN_DIR };
    if (shell) sh.uniforms.uShell = material.userData.uShell;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>
        varying vec3 vCWorld; varying vec3 vCNormal; varying vec3 vCLocal;
        uniform float uTime; uniform vec3 uMouse; uniform float uMouseStrength;
        ${sway ? "attribute vec3 aRoot; attribute float aBend; varying vec2 vLeaf;" : ""}
        ${fish ? "attribute float aPhase;" : ""}
        ${shell ? "uniform float uShell;" : ""}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        ${sway ? `
          vLeaf = vec2(aRoot.z, aBend);
          float bb = min(aBend * aBend, 9.0);
          float ph = aRoot.z;
          transformed.x += sin(uTime * 0.9 + ph + aBend * 0.7) * 0.016 * bb;
          transformed.z += cos(uTime * 0.7 + ph * 1.3 + aBend * 0.5) * 0.012 * bb;
          float dx = aRoot.x - uMouse.x;
          float fall = exp(-dx * dx * 1.3) * smoothstep(-0.6, 0.6, uMouse.y - 0.2) * uMouseStrength;
          float dir = dx / (abs(dx) + 0.35);
          transformed.x += dir * fall * 0.075 * bb;
          transformed.z -= fall * 0.03 * bb;
          transformed.y -= fall * 0.012 * bb;
        ` : ""}
        ${fish ? `
          float tail = smoothstep(0.6, -1.7, position.x);
          float w = sin(aPhase - position.x * 3.0);
          transformed.z += w * (0.17 * tail + 0.025);
        ` : ""}
        ${shell ? `transformed += objectNormal * uShell * 0.055;` : ""}
        vCLocal = position;`)
      .replace("#include <project_vertex>", `#include <project_vertex>
        vec4 cw = vec4(transformed, 1.0);
        vec3 cn = objectNormal;
        #ifdef USE_INSTANCING
          cw = instanceMatrix * cw; cn = mat3(instanceMatrix) * cn;
        #endif
        vCWorld = (modelMatrix * cw).xyz;
        vCNormal = normalize(mat3(modelMatrix) * cn);`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
        ${CAUSTIC_GLSL}
        varying vec3 vCLocal;
        uniform float uCaustic; uniform vec3 uSun;
        ${shell ? "uniform float uShell;" : ""}
        ${sway ? "varying vec2 vLeaf;" : ""}
        float hash3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        ${sway ? `
          // every leaf a slightly different green; bases shaded by the leaves around them
          float lh = fract(sin(vLeaf.x * 12.9898) * 43758.5453);
          diffuseColor.rgb *= mix(vec3(0.82, 0.95, 0.8), vec3(1.12, 1.08, 0.78), lh);
          diffuseColor.rgb *= 0.6 + 0.4 * smoothstep(0.0, 0.7, vLeaf.y);
        ` : ""}`)
      .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
        ${shell ? `
          // moss fuzz: each shell keeps fewer, thinner strands
          vec3 cell = floor(vCLocal * 70.0);
          float strand = hash3(cell);
          if (uShell > 0.0 && strand < uShell * 0.92 + 0.05) discard;
        ` : ""}`)
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>
        vec3 Nw = normalize(vCNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 V = normalize(cameraPosition - vCWorld);
        float up = clamp(Nw.y * 0.8 + 0.35, 0.0, 1.0);
        float cs = caustic(vCWorld) * up * uCaustic * (0.6 + 0.4 * smoothstep(0.0, 3.0, vCWorld.y));
        gl_FragColor.rgb += vec3(0.55, 0.85, 0.95) * cs * 0.55;
        ${sway ? `
          // light passing through the leaf + soft sheen at grazing angles
          float through = max(0.0, dot(-Nw, uSun));
          gl_FragColor.rgb += diffuseColor.rgb * vec3(0.85, 1.0, 0.6) * through * 0.55;
          gl_FragColor.rgb += vec3(0.6, 0.9, 0.5) * pow(1.0 - abs(dot(Nw, V)), 4.0) * 0.08;
        ` : ""}
        ${fish ? `
          gl_FragColor.rgb += vec3(1.0, 0.85, 0.6) * pow(1.0 - abs(dot(Nw, V)), 3.0) * 0.35;
        ` : ""}
        ${shell ? `gl_FragColor.rgb *= 0.55 + 0.6 * uShell;` : ""}`);
  };
  material.customProgramCacheKey = () => `aq-${sway}-${fish}-${shell}`;
}

// ---------- loading ----------
const manager = new THREE.LoadingManager();
manager.onProgress = (_u, done, total) => loaderEl.querySelector("span").style.setProperty("--p", `${Math.round((done / total) * 100)}%`);
const draco = new DRACOLoader(manager).setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/");
const gltf = new GLTFLoader(manager).setDRACOLoader(draco);

let fishMeshes = [];          // body, fins, eyes - one InstancedMesh each, same matrices
const FISH_N = isSmall ? 16 : 30;
const fish = [];
const fishPhase = new THREE.InstancedBufferAttribute(new Float32Array(FISH_N), 1);
const MOSS_SHELLS = isSmall ? 5 : 8;

Promise.all([gltf.loadAsync("assets/models/aquarium.glb"), gltf.loadAsync("assets/models/fish.glb")])
  .then(([tank, fishGltf]) => {
    const mossMeshes = [];
    tank.scene.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      const isPlant = /plant/i.test(m.name) || /sway/i.test(o.name);
      if (isPlant) {
        m.side = THREE.DoubleSide;
        const g = o.geometry;
        g.setAttribute("aRoot", g.getAttribute("_root"));
        g.setAttribute("aBend", g.getAttribute("_bend"));
        if (m.map) m.map.anisotropy = 4;
        m.color.setRGB(1.15, 1.2, 1.05);
      }
      if (/gravel/i.test(m.name)) { m.roughness = 0.95; if (m.map) m.map.anisotropy = 4; }
      if (/coral/i.test(m.name)) { m.color.setRGB(1.55, 1.2, 1.3); m.emissive.set(0x9a2c4c); m.emissiveIntensity = 0.75; }
      if (/moss/i.test(m.name)) { m.color.setRGB(1.25, 1.3, 1.1); mossMeshes.push(o); }
      patch(m, { sway: isPlant, causticStrength: /coral|plant/i.test(m.name) ? 0.55 : 1.0 });
    });
    scene.add(tank.scene);

    // moss fuzz: extra shells pushed out along the normal, each with sparser strands
    for (const o of mossMeshes) {
      for (let k = 1; k <= MOSS_SHELLS; k++) {
        const m = o.material.clone();
        m.userData.uShell = { value: k / MOSS_SHELLS };
        patch(m, { shell: true, causticStrength: 0.8 });
        m.customProgramCacheKey = () => "aq-shell";
        const s = new THREE.Mesh(o.geometry, m);
        s.position.copy(o.position); s.quaternion.copy(o.quaternion); s.scale.copy(o.scale);
        o.parent.add(s);
      }
    }

    const tints = [];
    // slight per-fish variation: some more golden, some deeper orange
    for (let i = 0; i < FISH_N; i++) tints.push(new THREE.Color(1, 0.86 + Math.random() * 0.2, 0.75 + Math.random() * 0.35));
    fishGltf.scene.updateMatrixWorld(true);
    fishGltf.scene.traverse((src) => {
      if (!src.isMesh) return;
      const geo = src.geometry.clone().applyMatrix4(src.matrixWorld);
      geo.setAttribute("aPhase", fishPhase);
      const mat = src.material.clone();
      const isFin = /fin/i.test(mat.name);
      mat.side = THREE.DoubleSide;
      if (isFin) { mat.transparent = true; mat.depthWrite = false; mat.alphaTest = 0.02; }
      patch(mat, { fish: true, causticStrength: isFin ? 0.3 : 0.6 });
      const im = new THREE.InstancedMesh(geo, mat, FISH_N);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false;
      im.renderOrder = isFin ? 2 : 1;
      if (/body/i.test(mat.name)) tints.forEach((c, i) => im.setColorAt(i, c));
      scene.add(im);
      fishMeshes.push(im);
    });
    initFish();

    loaderEl.classList.add("done");
    canvas.classList.add("ready");
  })
  .catch((err) => {
    console.error("Aquarium failed to load", err);
    loaderEl.classList.add("done");
  });

// ---------- fish school (boids) ----------
const BOUNDS = { min: new THREE.Vector3(-4.7, 0.75, -1.1), max: new THREE.Vector3(4.7, 3.3, 1.0) };
const OBSTACLES = [ // [center, radius]: coral rock pile, centre moss rock, driftwood
  [new THREE.Vector3(-2.25, 1.5, -0.6), 1.15],
  [new THREE.Vector3(1.0, 0.3, -0.3), 0.8],
  [new THREE.Vector3(3.3, 0.4, -0.2), 0.8],
];
const rnd = (a, b) => a + Math.random() * (b - a);

function randomPoint(v = new THREE.Vector3()) {
  return v.set(rnd(BOUNDS.min.x, BOUNDS.max.x), rnd(BOUNDS.min.y + 0.3, BOUNDS.max.y - 0.2), rnd(BOUNDS.min.z + 0.2, BOUNDS.max.z));
}

function initFish() {
  for (let i = 0; i < FISH_N; i++) {
    const p = randomPoint();
    fish.push({
      p, v: new THREE.Vector3(rnd(-1, 1), rnd(-0.1, 0.1), rnd(-0.3, 0.3)).setLength(0.4),
      target: randomPoint(), retarget: rnd(2, 7),
      cruise: rnd(0.32, 0.62) * (reduceMotion ? 0.5 : 1),
      scale: rnd(0.15, 0.24), phase: rnd(0, 6.28), panic: 0,
    });
  }
}

const ray = new THREE.Ray();
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), steer = new THREE.Vector3();
const mtx = new THREE.Matrix4(), quatM = new THREE.Matrix4();
const fwd = new THREE.Vector3(), side = new THREE.Vector3(), upv = new THREE.Vector3();
const WORLD_UP = new THREE.Vector3(0, 1, 0);
let pointerActive = false;

function updateFish(dt) {
  if (!fishMeshes.length) return;
  const phases = fishPhase;
  for (let i = 0; i < fish.length; i++) {
    const f = fish[i];
    steer.set(0, 0, 0);

    // wander towards a personal target, pick a new one now and then
    f.retarget -= dt;
    if (f.retarget < 0 || f.p.distanceToSquared(f.target) < 0.2) { randomPoint(f.target); f.retarget = rnd(3, 8); }
    steer.add(tmp.subVectors(f.target, f.p).setLength(0.35));

    // separation + loose alignment with neighbours
    for (let j = 0; j < fish.length; j++) {
      if (i === j) continue;
      const o = fish[j];
      const d2 = f.p.distanceToSquared(o.p);
      if (d2 < 0.25) steer.add(tmp.subVectors(f.p, o.p).multiplyScalar(0.35 / (d2 + 0.02)));
      else if (d2 < 1.4) steer.add(tmp.copy(o.v).multiplyScalar(0.12));
    }

    // stay inside the tank
    for (const ax of ["x", "y", "z"]) {
      const lo = BOUNDS.min[ax] + 0.3, hi = BOUNDS.max[ax] - 0.3;
      if (f.p[ax] < lo) steer[ax] += (lo - f.p[ax]) * 3;
      if (f.p[ax] > hi) steer[ax] -= (f.p[ax] - hi) * 3;
    }
    // avoid rocks
    for (const [c, r] of OBSTACLES) {
      const d = f.p.distanceTo(c);
      if (d < r + 0.35) steer.add(tmp.subVectors(f.p, c).setLength((r + 0.35 - d) * 6));
    }

    // flee from the cursor ray
    if (pointerActive) {
      ray.closestPointToPoint(f.p, tmp2);
      const d = f.p.distanceTo(tmp2);
      if (d < 1.15) {
        steer.add(tmp.subVectors(f.p, tmp2).setLength((1.15 - d) * 9));
        f.panic = Math.max(f.panic, 1);
      }
    }
    f.panic = Math.max(0, f.panic - dt * 0.6);

    f.v.addScaledVector(steer, dt);
    f.v.y *= 0.97;
    const maxS = f.cruise * (1 + f.panic * 2.4), minS = f.cruise * 0.45;
    const s = f.v.length();
    if (s > maxS) f.v.multiplyScalar(maxS / s); else if (s < minS) f.v.multiplyScalar(minS / Math.max(s, 1e-4));
    f.p.addScaledVector(f.v, dt);

    // orient: local +X = swim direction, local +Y ~ world up
    fwd.copy(f.v).normalize();
    fwd.y = THREE.MathUtils.clamp(fwd.y, -0.45, 0.45); fwd.normalize();
    side.crossVectors(fwd, WORLD_UP).normalize();
    upv.crossVectors(side, fwd);
    quatM.makeBasis(fwd, upv, side);
    mtx.copy(quatM).scale(tmp.setScalar(f.scale)).setPosition(f.p);
    for (const im of fishMeshes) im.setMatrixAt(i, mtx);

    // tail beat speeds up with swim speed
    f.phase += dt * (5 + f.v.length() * 14);
    phases.array[i] = f.phase;
  }
  for (const im of fishMeshes) im.instanceMatrix.needsUpdate = true;
  phases.needsUpdate = true;
}

window.__aquarium = { fish, cam, camera };   // handy for debugging in the console

function scatter(point, radius = 2.6) {
  for (const f of fish) {
    const d = f.p.distanceTo(point);
    if (d < radius) { f.v.add(tmp.subVectors(f.p, point).setLength((radius - d) * 1.6)); f.panic = 1.6; }
  }
}

// ---------- particles: bubbles + drifting specks ----------
function makePoints(count, { size, color, opacity, ring }) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute("aSize", new THREE.BufferAttribute(new Float32Array(count), 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uScale: { value: 1 }, uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity } },
    vertexShader: `
      attribute float aSize; uniform float uScale;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uOpacity;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        ${ring ? `
          float a = smoothstep(0.5, 0.42, d) * (0.18 + 0.82 * smoothstep(0.28, 0.46, d));
          a += smoothstep(0.12, 0.0, length(gl_PointCoord - vec2(0.36, 0.34))) * 0.9;
        ` : `float a = smoothstep(0.5, 0.0, d);`}
        gl_FragColor = vec4(uColor, a * uOpacity);
      }`,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  scene.add(pts);
  return pts;
}

const BUB_STREAM = isSmall ? 36 : 60, BUB_BURST = 70;
const bubbles = makePoints(BUB_STREAM + BUB_BURST, { size: 1, color: 0xdff6ff, opacity: 0.6, ring: true });
const bubState = [];
const SOURCES = [new THREE.Vector3(-3.05, 0.35, -0.2), new THREE.Vector3(4.25, 0.35, -0.5), new THREE.Vector3(0.35, 0.4, -1.2)];
function resetBubble(i, initial) {
  const s = SOURCES[i % SOURCES.length];
  const b = bubState[i] || (bubState[i] = {});
  b.x = s.x + rnd(-0.08, 0.08); b.z = s.z + rnd(-0.08, 0.08);
  b.y = initial ? rnd(0.3, 4.4) : s.y;
  b.speed = rnd(0.5, 0.95); b.size = rnd(7, 20); b.w = rnd(1.5, 4); b.ph = rnd(0, 6.28); b.alive = true;
}
for (let i = 0; i < BUB_STREAM; i++) resetBubble(i, true);
for (let i = BUB_STREAM; i < BUB_STREAM + BUB_BURST; i++) bubState[i] = { alive: false };
let burstCursor = BUB_STREAM;

function burst(point) {
  for (let k = 0; k < 18; k++) {
    const b = bubState[burstCursor];
    Object.assign(b, { x: point.x + rnd(-0.15, 0.15), y: point.y + rnd(-0.1, 0.1), z: point.z + rnd(-0.1, 0.1),
      speed: rnd(0.6, 1.3), size: rnd(6, 18), w: rnd(2, 5), ph: rnd(0, 6.28), alive: true });
    burstCursor = BUB_STREAM + ((burstCursor - BUB_STREAM + 1) % BUB_BURST);
  }
}

function updateBubbles(dt, t) {
  const pos = bubbles.geometry.attributes.position.array, sz = bubbles.geometry.attributes.aSize.array;
  for (let i = 0; i < bubState.length; i++) {
    const b = bubState[i];
    if (!b.alive) { sz[i] = 0; continue; }
    b.y += b.speed * dt;
    if (b.y > 4.6) { if (i < BUB_STREAM) resetBubble(i, false); else { b.alive = false; sz[i] = 0; continue; } }
    pos[i * 3] = b.x + Math.sin(t * b.w + b.ph) * 0.03;
    pos[i * 3 + 1] = b.y;
    pos[i * 3 + 2] = b.z;
    sz[i] = b.size;
  }
  bubbles.geometry.attributes.position.needsUpdate = true;
  bubbles.geometry.attributes.aSize.needsUpdate = true;
}

const SPECKS = isSmall ? 140 : 320;
const specks = makePoints(SPECKS, { size: 1, color: 0xcfefff, opacity: 0.35, ring: false });
{
  const pos = specks.geometry.attributes.position.array, sz = specks.geometry.attributes.aSize.array;
  for (let i = 0; i < SPECKS; i++) {
    pos[i * 3] = rnd(-6, 6); pos[i * 3 + 1] = rnd(0, 4.6); pos[i * 3 + 2] = rnd(-2.5, 3);
    sz[i] = rnd(4, 10);
  }
}
function updateSpecks(dt, t) {
  const pos = specks.geometry.attributes.position.array;
  for (let i = 0; i < SPECKS; i++) {
    pos[i * 3] += Math.sin(t * 0.3 + i) * 0.02 * dt;
    pos[i * 3 + 1] += (0.025 + (i % 5) * 0.006) * dt;
    if (pos[i * 3 + 1] > 4.6) pos[i * 3 + 1] = 0;
  }
  specks.geometry.attributes.position.needsUpdate = true;
}

// ---------- pointer ----------
const ndc = new THREE.Vector2(), mouseSmooth = new THREE.Vector2(), ZERO2 = new THREE.Vector2(), raycaster = new THREE.Raycaster();
const plantPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0.6);   // z = -0.6, where most plants stand
const fishPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0.0);
const hit = new THREE.Vector3();

function updatePointer(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  pointerActive = true;
}
heroEl.addEventListener("pointermove", updatePointer);
heroEl.addEventListener("pointerleave", () => { pointerActive = false; });
heroEl.addEventListener("pointerdown", (e) => {
  if (e.target.closest("a, button")) return;
  updatePointer(e);
  raycaster.setFromCamera(ndc, camera);
  if (raycaster.ray.intersectPlane(fishPlane, hit)) { scatter(hit); burst(hit); }
});

// ---------- scroll: dive towards the coral ----------
if (window.gsap && window.ScrollTrigger && !reduceMotion) {
  gsap.registerPlugin(ScrollTrigger);
  const tl = gsap.timeline({ scrollTrigger: { trigger: heroEl, start: "top top", end: "bottom bottom", scrub: 1 } });
  tl.to(cam, { px: -1.0, py: 1.95, pz: 3.6, tx: -2.0, ty: 2.0, tz: -0.6, ease: "power1.inOut", duration: 1 }, 0)
    .to("#heroCopy", { opacity: 0, y: -70, ease: "power1.in", duration: 0.4 }, 0)
    .to("#heroHint", { opacity: 0, duration: 0.15 }, 0);
}

// ---------- resize ----------
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // keep the Blender horizontal framing on wide screens; limit zoom-out on tall ones
  const vfov = 2 * Math.atan(Math.tan(HFOV / 2) / camera.aspect);
  camera.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(vfov), 38.5, 62);
  camera.updateProjectionMatrix();
  const s = h * renderer.getPixelRatio() * 0.012;
  bubbles.material.uniforms.uScale.value = s;
  specks.material.uniforms.uScale.value = s;
}
addEventListener("resize", resize);
resize();

// ---------- loop (paused when the hero is off screen) ----------
let visible = true;
new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0 }).observe(heroEl);

const clock = new THREE.Clock();
let frames = 0, fpsTime = 0, adapted = false;
function tick() {
  requestAnimationFrame(tick);
  if (!visible || document.hidden) { clock.getDelta(); return; }
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = (U.uTime.value += dt * (reduceMotion ? 0.4 : 1));

  // mouse parallax + gentle idle drift
  mouseSmooth.lerp(pointerActive ? ndc : ZERO2, 0.04);
  camera.position.set(cam.px + mouseSmooth.x * 0.35 + Math.sin(t * 0.21) * 0.06, cam.py + mouseSmooth.y * 0.16 + Math.sin(t * 0.17) * 0.04, cam.pz);
  camera.lookAt(look.set(cam.tx + mouseSmooth.x * 0.12, cam.ty, cam.tz));

  raycaster.setFromCamera(ndc, camera);
  ray.copy(raycaster.ray);
  // plants follow a smoothed cursor so leaves glide instead of snapping
  if (pointerActive && raycaster.ray.intersectPlane(plantPlane, hit)) {
    if (U.uMouse.value.x > 90) U.uMouse.value.copy(hit); else U.uMouse.value.lerp(hit, 0.07);
  }
  U.uMouseStrength.value += ((pointerActive ? 1 : 0) - U.uMouseStrength.value) * 0.035;

  updateFish(dt);
  updateBubbles(dt, t);
  updateSpecks(dt, t);
  renderer.render(scene, camera);

  // drop resolution once if the GPU struggles
  if (!adapted) {
    frames++; fpsTime += dt;
    if (fpsTime > 2.5) {
      adapted = true;
      if (frames / fpsTime < 40 && pixelRatio > 1) { pixelRatio = 1; renderer.setPixelRatio(1); resize(); }
      else if (frames / fpsTime < 28) { pixelRatio = 0.8; renderer.setPixelRatio(0.8); resize(); }
    }
  }
}
tick();
