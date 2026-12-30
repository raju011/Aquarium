// "Our process" section: a scroll-driven 3D build of an aquarium.
//   1. one ultra-clear pane; the camera zooms onto its polished edge (hotspot: the glass)
//   2. zoom out; base, sides and back fly in and square up around it
//   3. black aquarium silicone beads draw themselves along every inner seam (hotspot: the silicone)
//   4. the tank fills with water for the leak test (hotspot: cured and tested)
// Everything is driven by one progress value (0..1) that GSAP ScrollTrigger scrubs with the scroll.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const section = document.getElementById("process");
const canvas = document.getElementById("build");
const stepsEl = [...document.querySelectorAll("#steps li")];
const hotspots = {
  glass: document.getElementById("hs-glass"),
  silicone: document.getElementById("hs-silicone"),
  tested: document.getElementById("hs-tested"),
};
const isSmall = matchMedia("(max-width: 760px)").matches;

// transparent canvas: the section's CSS gradient (the spotlight) shows behind and through the glass
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
renderer.setClearColor(0x000000, 0);
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.9;

const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 50);
const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(2, 4, 3); scene.add(key);
const rim = new THREE.DirectionalLight(0x9fe8dc, 1.4); rim.position.set(-3, 2, -3); scene.add(rim);

// soft backdrop glow behind the tank + a contact shadow under it
function radialTexture(inner, outer) {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d"); const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, inner); gr.addColorStop(1, outer); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// a faint pool of light on the floor under the tank (the glow behind it is the section's CSS gradient)
const pool = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.4).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ map: radialTexture("rgba(120,190,180,0.35)", "rgba(2,4,5,0)"), transparent: true, depthWrite: false, toneMapped: false }));
scene.add(pool);


// ---------- the tank ----------
const W = 1.6, H = 0.8, D = 0.7, T = 0.024;                  // outer size and glass thickness
const tank = new THREE.Group(); tank.position.y = -0.42; scene.add(tank);
pool.position.y = tank.position.y - 0.001;

// clear glass: see-through (whatever is behind shows unchanged) with a faint glossy sheen on the faces
const glassFace = new THREE.MeshPhysicalMaterial({
  color: 0xe8fbf7, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.07, depthWrite: false,
  envMapIntensity: 2.0, specularIntensity: 1, clearcoat: 1, clearcoatRoughness: 0.02, side: THREE.DoubleSide,
});
// the cut edge of glass looks green - that is what the hotspot zooms onto
const glassEdge = new THREE.MeshPhysicalMaterial({
  color: 0x9fe6d0, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.95, envMapIntensity: 1.6,
  emissive: new THREE.Color(0x3c9c84), emissiveIntensity: 0.5,
});
function pane(w, h, d, thinAxis) {
  // BoxGeometry groups: +x, -x, +y, -y, +z, -z ; the two faces across the thin axis are the big faces
  const mats = [glassEdge, glassEdge, glassEdge, glassEdge, glassEdge, glassEdge];
  const big = { x: [0, 1], y: [2, 3], z: [4, 5] }[thinAxis];
  big.forEach((i) => (mats[i] = glassFace));
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats);
  tank.add(m);
  return m;
}
const P = {
  front: pane(W, H, T, "z"),
  base: pane(W, T, D, "y"),
  left: pane(T, H, D - 2 * T, "x"),
  right: pane(T, H, D - 2 * T, "x"),
  back: pane(W, H, T, "z"),
};
const FINAL = {
  front: new THREE.Vector3(0, T + H / 2, D / 2 - T / 2),
  back: new THREE.Vector3(0, T + H / 2, -(D / 2 - T / 2)),
  base: new THREE.Vector3(0, T / 2, 0),
  left: new THREE.Vector3(-(W / 2 - T / 2), T + H / 2, 0),
  right: new THREE.Vector3(W / 2 - T / 2, T + H / 2, 0),
};
// where each pane flies in from, its starting tilt, and its slice of the scroll
const FLY = {
  base: { from: new THREE.Vector3(0, -1.1, 0.7), rot: new THREE.Euler(0.7, 0, 0), win: [0.38, 0.47] },
  left: { from: new THREE.Vector3(-1.9, 0.25, 0.5), rot: new THREE.Euler(0, 0.9, 0.15), win: [0.43, 0.52] },
  right: { from: new THREE.Vector3(1.9, 0.25, 0.5), rot: new THREE.Euler(0, -0.9, -0.15), win: [0.48, 0.57] },
  back: { from: new THREE.Vector3(0, 0.4, -2.0), rot: new THREE.Euler(-0.5, 0, 0), win: [0.53, 0.62] },
};

// silicone beads along every inner seam (4 vertical corners + 4 bottom edges), drawn on progressively
const beadMat = new THREE.MeshPhysicalMaterial({ color: 0x0b0d0e, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.2 });
const ix = W / 2 - T, iz = D / 2 - T, y0 = T, y1 = T + H - 0.01;
const BEADS = [
  [[-ix, y0, iz], [ix, y0, iz]], [[ix, y0, iz], [ix, y0, -iz]], [[ix, y0, -iz], [-ix, y0, -iz]], [[-ix, y0, -iz], [-ix, y0, iz]],
  [[-ix, y0, iz], [-ix, y1, iz]], [[ix, y0, iz], [ix, y1, iz]], [[ix, y0, -iz], [ix, y1, -iz]], [[-ix, y0, -iz], [-ix, y1, -iz]],
].map(([a, b], i) => {
  const geo = new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(...a), new THREE.Vector3(...b)), 64, 0.011, 8, false);
  const mesh = new THREE.Mesh(geo, beadMat);
  mesh.visible = false; tank.add(mesh);
  const start = 0.62 + i * 0.016;
  return { mesh, total: geo.index.count, win: [start, start + 0.05] };
});

// water for the leak test
const water = new THREE.Mesh(new THREE.BoxGeometry(W - 2 * T - 0.004, 1, D - 2 * T - 0.004).translate(0, 0.5, 0), new THREE.MeshPhysicalMaterial({
  color: 0x2f9c93, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.32, depthWrite: false, envMapIntensity: 1.2,
}));
water.renderOrder = 1;
water.position.y = T + 0.002; water.scale.y = 0.0001; water.visible = false; tank.add(water);

// ---------- hotspot anchors (tank space) ----------
const ANCHOR = {
  glass: new THREE.Vector3(W / 2, T + H * 0.72, D / 2 - T / 2),     // polished right edge of the front pane
  silicone: new THREE.Vector3(-ix + 0.01, y0 + 0.012, iz - 0.01),    // inner bottom front-left corner
  tested: new THREE.Vector3(W * 0.18, T + H * 0.86, D / 2),          // just below the water line
};
const SHOW = { glass: [0.15, 0.3], silicone: [0.7, 0.84], tested: [0.9, 1.01] };

// ---------- camera path: [progress, position, target] (tank space) ----------
const edge = ANCHOR.glass;
const CAM = [
  [0.0, [0.8, 0.75, 3.6], [0, 0.35, 0]],
  [0.1, [0.9, 0.6, 3.0], [0.05, 0.4, 0.2]],
  [0.2, [edge.x + 0.95, edge.y + 0.22, edge.z + 0.85], [edge.x - 0.28, edge.y - 0.05, edge.z]],
  [0.28, [edge.x + 0.9, edge.y + 0.2, edge.z + 0.8], [edge.x - 0.28, edge.y - 0.05, edge.z]],
  [0.38, [1.3, 1.0, 3.4], [0, 0.35, 0]],
  [0.62, [2.0, 1.45, 3.0], [0, 0.35, 0]],
  [0.72, [-0.35, 1.0, 1.75], [-ix + 0.05, 0.05, iz - 0.05]],
  [0.84, [-0.3, 0.95, 1.7], [-ix + 0.05, 0.05, iz - 0.05]],
  [1.0, [-1.6, 1.1, 3.0], [0, 0.4, 0]],
].map(([p, pos, tgt]) => ({ p, pos: new THREE.Vector3(...pos), tgt: new THREE.Vector3(...tgt) }));
const smooth = (t) => t * t * (3 - 2 * t);
const win = (p, a, b) => THREE.MathUtils.clamp((p - a) / (b - a), 0, 1);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const camPos = new THREE.Vector3(), camTgt = new THREE.Vector3();
function cameraAt(p) {
  let i = 0;
  while (i < CAM.length - 2 && p > CAM[i + 1].p) i++;
  const a = CAM[i], b = CAM[i + 1];
  const k = smooth(win(p, a.p, b.p));
  camPos.lerpVectors(a.pos, b.pos, k); camTgt.lerpVectors(a.tgt, b.tgt, k);
  camPos.add(tank.position); camTgt.add(tank.position);
}

// ---------- apply progress ----------
const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), zeroQ = new THREE.Quaternion();
function apply(p, t) {
  // 1. the first pane is already there and settles into place right away
  const intro = easeOut(win(p, 0, 0.04));
  P.front.position.copy(FINAL.front).add(tmpV.set(0, (1 - intro) * -0.12 + Math.sin(t * 0.8) * 0.006 * (1 - win(p, 0.3, 0.38)), 0));
  P.front.visible = true;
  // 2. the other panes fly in and square up
  for (const [name, f] of Object.entries(FLY)) {
    const k = easeOut(win(p, ...f.win));
    const m = P[name];
    m.visible = k > 0.001;
    m.position.lerpVectors(tmpV.copy(FINAL[name]).add(f.from), FINAL[name], k);
    tmpQ.setFromEuler(f.rot); m.quaternion.slerpQuaternions(tmpQ, zeroQ, k);
  }
  // 3. silicone beads draw along the seams
  for (const b of BEADS) {
    const k = win(p, ...b.win);
    b.mesh.visible = k > 0;
    const step = 8 * 6;   // one tubular segment's worth of indices
    b.mesh.geometry.setDrawRange(0, Math.max(step, Math.floor((b.total * k) / step) * step));
  }
  // 4. fill with water for the leak test
  const fill = smooth(win(p, 0.86, 0.97));
  water.visible = fill > 0.001;
  water.scale.y = Math.max(0.0001, fill * (H * 0.9));
  // whole tank turns very slowly while you scroll
  tank.rotation.y = -0.12 + p * 0.24;

  cameraAt(p);
  camera.position.copy(camPos); camera.lookAt(camTgt);
  camera.updateMatrixWorld();

  // steps list + hotspots
  const step = p < 0.36 ? 0 : p < 0.64 ? 1 : p < 0.86 ? 2 : 3;
  stepsEl.forEach((li, i) => li.classList.toggle("on", i === step));
  const r = canvas.getBoundingClientRect();
  for (const [name, el] of Object.entries(hotspots)) {
    const [a, b] = SHOW[name];
    const on = p >= a && p <= b;
    el.classList.toggle("on", on);
    if (!on) continue;
    tank.localToWorld(tmpV.copy(ANCHOR[name])).project(camera);
    el.style.transform = `translate(${((tmpV.x + 1) / 2) * r.width}px, ${((1 - tmpV.y) / 2) * r.height}px)`;
  }
}

// ---------- scroll ----------
const state = { p: 0 };
if (window.gsap && window.ScrollTrigger) {
  gsap.registerPlugin(ScrollTrigger);
  // starts while the section is still scrolling in, so something is moving as soon as it appears
  gsap.to(state, { p: 1, ease: "none", scrollTrigger: { trigger: section, start: "top 70%", end: "bottom bottom", scrub: 0.8 } });
}

// ---------- resize / loop ----------
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w / h < 1 ? 48 : 32;
  // keep the tank right of the copy on wide screens
  if (!isSmall) camera.setViewOffset(w, h, -w * 0.14, 0, w, h); else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

let visible = false;
new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(section);
const clock = new THREE.Clock();
function frame() {
  const t = clock.getElapsedTime();
  apply(state.p, t);
  renderer.render(scene, camera);
}
function tick() {
  requestAnimationFrame(tick);
  if (!visible || document.hidden) return;
  frame();
}
tick();
// debugging: jump to a point in the sequence while the tab is hidden
window.__process = { at: (p) => { state.p = p; frame(); }, state };
