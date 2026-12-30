// The Heron Marsh v0.5.0 — Three.js dawn marsh.
// Step the heron, ambush from the reeds, catch every fish before
// the dawn budget runs out. Pure sim in physics.js; this file is
// the authored 3D marsh, the warden's-logbook UI and the juice.
import * as THREE from 'three';
import {
  VERSION, MARSHES, SEALED_MARSHES, SYSTEMS,
  parseMarsh, createState, step, denial, legalMoves, tileAt, tileName,
  countdowns, mistIsThick, mistHiddenFish,
} from './physics.js?v=0.5.0';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const UNLOCK = params.get('unlock') === '1';
const SHIPPED = MARSHES.length;

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// ---- settings + best ranks (persisted) ----
const settings = { shake: true, flash: true, volume: 0.7, muted: false };
try {
  Object.assign(settings, JSON.parse(localStorage.getItem('heron-marsh-settings') || '{}'));
} catch { /* fresh logbook */ }
function saveSettings() {
  try { localStorage.setItem('heron-marsh-settings', JSON.stringify(settings)); } catch { /* private mode */ }
}
const best = {};
try { Object.assign(best, JSON.parse(localStorage.getItem('heron-marsh-best') || '{}')); } catch { /* fresh */ }
function saveBest() {
  try { localStorage.setItem('heron-marsh-best', JSON.stringify(best)); } catch { /* private mode */ }
}

// ---- WebAudio: water plips, reed rustle, splash, dawn birdsong ----
let audioCtx = null;
function audio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}
function tone(freq, dur = 0.18, type = 'sine', gain = 0.16, when = 0, slideTo = null) {
  if (settings.muted || settings.volume <= 0) return;
  const ctx = audio();
  const t0 = ctx.currentTime + when;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(gain * settings.volume, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}
function noiseBurst(dur = 0.25, gain = 0.2, freq = 900, when = 0) {
  if (settings.muted || settings.volume <= 0) return;
  const ctx = audio();
  const t0 = ctx.currentTime + when;
  const len = Math.max(1, (ctx.sampleRate * dur) | 0);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass'; filter.frequency.value = freq; filter.Q.value = 0.7;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain * settings.volume, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(g).connect(ctx.destination);
  src.start(t0);
}
const sfx = {
  click: () => tone(660, 0.07, 'triangle', 0.08),
  plip: () => { tone(520, 0.16, 'sine', 0.14, 0, 210); noiseBurst(0.12, 0.05, 1400); },
  rustle: () => noiseBurst(0.3, 0.1, 2600),
  mud: () => { tone(180, 0.22, 'sine', 0.16, 0, 90); noiseBurst(0.2, 0.08, 500); },
  flee: () => { tone(880, 0.14, 'sine', 0.07, 0.05, 1320); noiseBurst(0.16, 0.06, 1800, 0.04); },
  catchFish: () => {
    noiseBurst(0.32, 0.22, 1100);
    tone(740, 0.12, 'triangle', 0.14, 0.02, 990);
    tone(1180, 0.16, 'sine', 0.1, 0.12, 1560);
  },
  denied: () => tone(160, 0.14, 'triangle', 0.1, 0, 120),
  win: () => {
    // dawn birdsong-ish chirps, synthesized
    [1560, 1960, 1760, 2340, 2090].forEach((f, i) =>
      tone(f, 0.13, 'sine', 0.09, i * 0.14, f * 1.25));
    tone(523, 0.5, 'triangle', 0.1, 0.1);
    tone(784, 0.6, 'triangle', 0.09, 0.32);
  },
  fail: () => { tone(392, 0.4, 'triangle', 0.1); tone(311, 0.55, 'triangle', 0.1, 0.3); },
  dive: () => { tone(2100, 0.22, 'sine', 0.09, 0, 900); noiseBurst(0.3, 0.2, 1200, 0.16); },
  drift: () => noiseBurst(0.45, 0.1, 700),
  mistIn: () => noiseBurst(0.7, 0.05, 420),
};

// ---- renderer / scene / dawn light ----
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc8d8cf);
scene.fog = new THREE.Fog(0xc8d8cf, 30, 66);

const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 160);
const camTarget = new THREE.Vector3(0, 0, 0);
let camDist = 14, camShake = 0, camSide = 0; // camSide shifts board right of menu

const hemi = new THREE.HemisphereLight(0xf2e8ce, 0x46543f, 1.05);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffc98a, 3.1); // low dawn sun, east
sun.position.set(14, 9, -6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -11; sun.shadow.camera.right = 11;
sun.shadow.camera.top = 11; sun.shadow.camera.bottom = -11;
sun.shadow.camera.far = 45;
sun.shadow.bias = -0.0004;
scene.add(sun);
const rim = new THREE.DirectionalLight(0x8fb8c4, 0.95); // slate-water bounce
rim.position.set(-9, 6, 9);
scene.add(rim);
const heronLight = new THREE.PointLight(0xffe2ae, 5, 7, 1.8);
scene.add(heronLight);

// ---- procedural textures ----
function canvasTexture(draw, w = 256, h = 256) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
const waterTex = canvasTexture((ctx, w, h) => {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#63879b'); grad.addColorStop(0.55, '#527a8f'); grad.addColorStop(1, '#5d8499');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
  const rnd = seeded(11);
  ctx.strokeStyle = 'rgba(226,240,238,.5)'; ctx.lineWidth = 2.4;
  for (let i = 0; i < 26; i++) {
    const x = rnd() * w, y = rnd() * h, r = 8 + rnd() * 30;
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.32, 0, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,222,160,.20)';
  for (let i = 0; i < 40; i++) ctx.fillRect(rnd() * w, rnd() * h, 14 + rnd() * 30, 2);
});
const reedBedTex = canvasTexture((ctx, w, h) => {
  ctx.fillStyle = '#5d7d58'; ctx.fillRect(0, 0, w, h);
  const rnd = seeded(23);
  for (let i = 0; i < 220; i++) {
    const x = rnd() * w;
    ctx.strokeStyle = ['#7d9b76', '#4c6b4a', '#93ad7e', '#c3b06a'][(rnd() * 4) | 0];
    ctx.lineWidth = 2 + rnd() * 2.5;
    ctx.beginPath(); ctx.moveTo(x, h);
    ctx.quadraticCurveTo(x + (rnd() - 0.5) * 22, h * 0.5, x + (rnd() - 0.5) * 34, rnd() * h * 0.3);
    ctx.stroke();
  }
});
const mudTex = canvasTexture((ctx, w, h) => {
  ctx.fillStyle = '#7a5c3e'; ctx.fillRect(0, 0, w, h);
  const rnd = seeded(37);
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = ['#6b4f34', '#8a6c48', '#5f4630', '#96754e'][(rnd() * 4) | 0];
    ctx.beginPath();
    ctx.ellipse(rnd() * w, rnd() * h, 10 + rnd() * 34, 6 + rnd() * 16, rnd() * 3, 0, 7);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(150,180,190,.45)'; // standing puddles
  for (let i = 0; i < 12; i++) {
    ctx.beginPath();
    ctx.ellipse(rnd() * w, rnd() * h, 14 + rnd() * 26, 5 + rnd() * 8, 0, 0, 7);
    ctx.fill();
  }
});
const barkTex = canvasTexture((ctx, w, h) => {
  ctx.fillStyle = '#6e5138'; ctx.fillRect(0, 0, w, h);
  const rnd = seeded(41);
  for (let i = 0; i < 70; i++) {
    ctx.strokeStyle = ['#59402c', '#82644a', '#4c3826'][(rnd() * 3) | 0];
    ctx.lineWidth = 2 + rnd() * 4;
    const y = rnd() * h;
    ctx.beginPath(); ctx.moveTo(0, y);
    ctx.bezierCurveTo(w * 0.3, y + (rnd() - 0.5) * 16, w * 0.7, y + (rnd() - 0.5) * 16, w, y);
    ctx.stroke();
  }
});
const skyTex = canvasTexture((ctx, w, h) => {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#8fb4bd');
  grad.addColorStop(0.42, '#c3d6cd');
  grad.addColorStop(0.68, '#f2ddae');
  grad.addColorStop(0.82, '#f7c98d');
  grad.addColorStop(1, '#e8b47e');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
}, 64, 512);

const groundTex = canvasTexture((ctx, w, h) => {
  ctx.fillStyle = '#5f7f5e'; ctx.fillRect(0, 0, w, h);
  const rnd = seeded(53);
  for (let i = 0; i < 150; i++) { // wet grass / mud patches
    ctx.fillStyle = ['#54734f', '#6d8f63', '#7a6a48', '#4c6b4a', '#87a06e'][(rnd() * 5) | 0];
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    ctx.ellipse(rnd() * w, rnd() * h, 12 + rnd() * 46, 7 + rnd() * 22, rnd() * 3, 0, 7);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 900; i++) { // grass flecks
    ctx.strokeStyle = ['#93ad7e', '#42563e', '#c3b06a'][(rnd() * 3) | 0];
    ctx.lineWidth = 1.6;
    const x = rnd() * w, y = rnd() * h;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rnd() - 0.5) * 7, y - 4 - rnd() * 7); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(150,180,190,.35)'; // shallow pools
  for (let i = 0; i < 16; i++) {
    ctx.beginPath();
    ctx.ellipse(rnd() * w, rnd() * h, 16 + rnd() * 34, 6 + rnd() * 10, rnd() * 3, 0, 7);
    ctx.fill();
  }
}, 512, 512);
groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
groundTex.repeat.set(7, 7);
const softDotTex = canvasTexture((ctx, w, h) => {
  const grad = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
  grad.addColorStop(0, 'rgba(255,240,200,1)');
  grad.addColorStop(0.45, 'rgba(255,226,170,.55)');
  grad.addColorStop(1, 'rgba(255,226,170,0)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
}, 128, 128);

const MAT = {
  water: new THREE.MeshStandardMaterial({ map: waterTex, roughness: 0.32, metalness: 0.08 }),
  waterSide: new THREE.MeshStandardMaterial({ color: 0x3d5a68, roughness: 0.8 }),
  reedBed: new THREE.MeshStandardMaterial({ map: reedBedTex, roughness: 0.95 }),
  reedSide: new THREE.MeshStandardMaterial({ color: 0x42563e, roughness: 1 }),
  mud: new THREE.MeshStandardMaterial({ map: mudTex, roughness: 0.55 }),
  mudSide: new THREE.MeshStandardMaterial({ color: 0x54402c, roughness: 1 }),
  rock: new THREE.MeshStandardMaterial({ color: 0x8b8d84, roughness: 0.95, flatShading: true }),
  rockDark: new THREE.MeshStandardMaterial({ color: 0x6f7268, roughness: 1, flatShading: true }),
  bark: new THREE.MeshStandardMaterial({ map: barkTex, roughness: 1 }),
  logEnd: new THREE.MeshStandardMaterial({ color: 0xc9a877, roughness: 0.9 }),
  reedStalk: new THREE.MeshStandardMaterial({ color: 0x7d9b76, roughness: 0.9 }),
  reedStalkDry: new THREE.MeshStandardMaterial({ color: 0xc3b06a, roughness: 0.9 }),
  cattail: new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 1 }),
  lily: new THREE.MeshStandardMaterial({ color: 0x5d8a5a, roughness: 0.7, side: THREE.DoubleSide }),
  lilyFlower: new THREE.MeshStandardMaterial({ color: 0xf2c9d4, roughness: 0.6 }),
  heronBody: new THREE.MeshStandardMaterial({ color: 0x7e97a8, roughness: 0.85 }),
  heronWing: new THREE.MeshStandardMaterial({ color: 0x4e687c, roughness: 0.9 }),
  heronWhite: new THREE.MeshStandardMaterial({ color: 0xf2efe4, roughness: 0.9 }),
  heronDark: new THREE.MeshStandardMaterial({ color: 0x2e3d47, roughness: 0.9 }),
  beak: new THREE.MeshStandardMaterial({ color: 0xe0a83c, roughness: 0.55 }),
  leg: new THREE.MeshStandardMaterial({ color: 0x4a4a3c, roughness: 0.9 }),
  fishBody: new THREE.MeshStandardMaterial({ color: 0xb9d2da, roughness: 0.35, metalness: 0.25 }),
  fishBack: new THREE.MeshStandardMaterial({ color: 0x5d8296, roughness: 0.4, metalness: 0.2 }),
  fishFin: new THREE.MeshStandardMaterial({ color: 0xe0a83c, roughness: 0.6, side: THREE.DoubleSide }),
  eye: new THREE.MeshStandardMaterial({ color: 0x1c2622, roughness: 0.4 }),
  hillFar: new THREE.MeshStandardMaterial({ color: 0x93b3a2, roughness: 1, flatShading: true }),
  hillNear: new THREE.MeshStandardMaterial({ color: 0x66856c, roughness: 1, flatShading: true }),
  mist: new THREE.MeshBasicMaterial({
    map: canvasTexture((ctx, w, h) => {
      const grad = ctx.createRadialGradient(w / 2, h / 2, 8, w / 2, h / 2, w / 2);
      grad.addColorStop(0, 'rgba(244,240,226,.55)');
      grad.addColorStop(0.65, 'rgba(244,240,226,.22)');
      grad.addColorStop(1, 'rgba(244,240,226,0)');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
    }, 256, 128),
    transparent: true, opacity: 0.5, depthWrite: false,
  }),
};

// ---- backdrop: dawn sky, sun, hills, reed ring, mist ----
const backdrop = new THREE.Group();
scene.add(backdrop);
{
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(70, 32, 18),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }));
  sky.position.y = 6;
  backdrop.add(sky);
  const sunDisc = new THREE.Mesh(
    new THREE.CircleGeometry(3.4, 40),
    new THREE.MeshBasicMaterial({ color: 0xffe3ae, fog: false, transparent: true, opacity: 0.95 }));
  sunDisc.position.set(20, 4.6, -32);
  sunDisc.lookAt(0, 4, 0);
  backdrop.add(sunDisc);
  const sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: softDotTex, fog: false, transparent: true, opacity: 0.95, depthWrite: false,
  }));
  sunHalo.scale.set(19, 19, 1);
  sunHalo.position.copy(sunDisc.position);
  backdrop.add(sunHalo);

  const rnd = seeded(97);
  // layered hills north and east/west
  for (let i = 0; i < 9; i++) {
    const far = i % 2 === 0;
    const hill = new THREE.Mesh(
      new THREE.ConeGeometry(11 + rnd() * 10, 3.6 + rnd() * 3.2, 9),
      far ? MAT.hillFar : MAT.hillNear);
    hill.scale.z = 0.55;
    const angle = Math.PI * (1.12 + i * 0.09) + (rnd() - 0.5) * 0.08; // north arc, -z
    const dist = far ? 38 : 30;
    hill.position.set(Math.cos(angle) * dist, -0.9, Math.sin(angle) * dist - 7);
    hill.rotation.y = rnd() * 3;
    backdrop.add(hill);
  }
  // marsh plain stretching to the mist
  const plain = new THREE.Mesh(
    new THREE.CircleGeometry(46, 48),
    new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1 }));
  plain.rotation.x = -Math.PI / 2;
  plain.position.y = -0.62;
  plain.receiveShadow = true;
  backdrop.add(plain);
  const outerTex = waterTex.clone();
  outerTex.wrapS = outerTex.wrapT = THREE.RepeatWrapping;
  outerTex.repeat.set(9, 9);
  outerTex.needsUpdate = true;
  const outerWater = new THREE.Mesh(
    new THREE.RingGeometry(6.8, 34, 48),
    new THREE.MeshStandardMaterial({ map: outerTex, roughness: 0.28, metalness: 0.1 }));
  backdrop.userData.outerTex = outerTex;
  // dawn glitter path on the water, east toward the sun
  const glitter = new THREE.Mesh(
    new THREE.PlaneGeometry(15, 3.4),
    new THREE.MeshBasicMaterial({
      map: softDotTex, transparent: true, opacity: 0.4, depthWrite: false,
    }));
  glitter.rotation.x = -Math.PI / 2;
  glitter.rotation.z = 0.32;
  glitter.position.set(10.5, -0.48, -4.5);
  backdrop.add(glitter);
  outerWater.rotation.x = -Math.PI / 2;
  outerWater.position.y = -0.55;
  backdrop.add(outerWater);
}

// reed stalk cluster (shared geometry)
const stalkGeo = new THREE.CylinderGeometry(0.016, 0.03, 1, 5);
stalkGeo.translate(0, 0.5, 0);
const cattailGeo = new THREE.CapsuleGeometry(0.045, 0.16, 3, 6);
const bladeGeo = new THREE.ConeGeometry(0.035, 1, 4);
bladeGeo.translate(0, 0.5, 0);
function reedCluster(rnd, scale = 1, stalks = 7) {
  const grp = new THREE.Group();
  for (let i = 0; i < stalks; i++) {
    const h = (0.75 + rnd() * 0.75) * scale;
    const dry = rnd() < 0.3;
    const stalk = new THREE.Mesh(stalkGeo, dry ? MAT.reedStalkDry : MAT.reedStalk);
    stalk.scale.set(1, h, 1);
    stalk.position.set((rnd() - 0.5) * 0.62 * scale, 0, (rnd() - 0.5) * 0.62 * scale);
    stalk.rotation.set((rnd() - 0.5) * 0.22, 0, (rnd() - 0.5) * 0.22);
    stalk.castShadow = true;
    grp.add(stalk);
    if (rnd() < 0.34) {
      const head = new THREE.Mesh(cattailGeo, MAT.cattail);
      head.position.copy(stalk.position);
      head.position.y = h - 0.1 * scale;
      head.rotation.copy(stalk.rotation);
      head.castShadow = true;
      grp.add(head);
    }
    const blade = new THREE.Mesh(bladeGeo, dry ? MAT.reedStalkDry : MAT.reedStalk);
    blade.scale.set(1, h * 0.8, 0.35);
    blade.position.set((rnd() - 0.5) * 0.7 * scale, 0, (rnd() - 0.5) * 0.7 * scale);
    blade.rotation.set((rnd() - 0.5) * 0.5, rnd() * 3, (rnd() - 0.5) * 0.5);
    grp.add(blade);
  }
  return grp;
}
{
  // backdrop reed ring + willow-ish trees, kept clear of the board
  const rnd = seeded(131);
  for (let i = 0; i < 64; i++) {
    const angle = (i / 64) * Math.PI * 2 + rnd() * 0.1;
    const dist = 10.5 + rnd() * 7;
    const cluster = reedCluster(rnd, 1.7 + rnd() * 1.3, 9);
    cluster.position.set(Math.cos(angle) * dist, -0.55, Math.sin(angle) * dist * 0.82 - 1);
    backdrop.add(cluster);
  }
  for (const [fx, fz, fs] of [[-7.4, 5.6, 2.3], [7.6, 5.2, 2.1], [-8.6, 1.5, 1.9], [8.8, 0.8, 2.0], [-6.2, 7.4, 1.7], [6.4, 7.6, 1.8], [-9.4, 6.8, 2.5], [9.6, 6.4, 2.4], [-5.4, 8.6, 1.5], [5.6, 8.8, 1.6]]) {
    const cluster = reedCluster(rnd, fs, 11);
    cluster.position.set(fx, -0.55, fz);
    backdrop.add(cluster);
  }
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 5.6 + rnd() * 1.6;
    const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.8;
    if (Math.abs(x) < 5.2 && Math.abs(z) < 3.6) continue;
    const cluster = reedCluster(rnd, 0.8 + rnd() * 0.7, 6);
    cluster.position.set(x, -0.55, z);
    backdrop.add(cluster);
  }
  for (let i = 0; i < 30; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 7.4 + rnd() * 6;
    const pad = lilyPad(rnd);
    pad.scale.setScalar(1.8);
    pad.position.set(Math.cos(a) * r, -0.5, Math.sin(a) * r * 0.8);
    backdrop.add(pad);
  }
  for (let i = 0; i < 8; i++) {
    // pollarded willows on the far bank: short gnarled trunk,
    // wide low canopy with drooping strands, kept inside frame
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.42, 2.1, 8), MAT.bark);
    trunk.position.y = 1.0;
    trunk.rotation.z = (rnd() - 0.5) * 0.3;
    trunk.castShadow = true;
    tree.add(trunk);
    for (let j = 0; j < 3; j++) { // stubby pollard limbs
      const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.13, 1.1, 6), MAT.bark);
      limb.position.set((rnd() - 0.5) * 1.1, 2.1 + rnd() * 0.3, (rnd() - 0.5) * 1.1);
      limb.rotation.set((rnd() - 0.5) * 0.9, 0, (rnd() - 0.5) * 0.9);
      tree.add(limb);
    }
    for (let j = 0; j < 5; j++) {
      const blob = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.95 + rnd() * 0.55, 1),
        j % 2 ? MAT.hillNear : MAT.reedStalk);
      blob.position.set((rnd() - 0.5) * 2.1, 2.55 + rnd() * 0.55, (rnd() - 0.5) * 2.1);
      blob.scale.y = 0.62;
      blob.castShadow = true;
      tree.add(blob);
    }
    for (let j = 0; j < 14; j++) { // drooping willow strands
      const a = rnd() * Math.PI * 2;
      const strand = new THREE.Mesh(bladeGeo, j % 3 ? MAT.reedStalk : MAT.reedStalkDry);
      strand.scale.set(1.6, 1.15 + rnd() * 0.7, 0.5);
      strand.position.set(Math.cos(a) * (1.15 + rnd() * 0.5), 2.6, Math.sin(a) * (1.15 + rnd() * 0.5));
      strand.rotation.set(Math.PI + (rnd() - 0.5) * 0.35, 0, (rnd() - 0.5) * 0.35);
      tree.add(strand);
    }
    const angle = Math.PI * (1.1 + i * 0.105); // north arc
    const dist = 27 + rnd() * 6;
    tree.position.set(Math.cos(angle) * dist, -0.55, Math.sin(angle) * dist * 0.85 - 3.5);
    tree.scale.setScalar(0.85 + rnd() * 0.2);
    backdrop.add(tree);
  }
}
// drifting mist sheets
const mistSheets = [];
{
  const rnd = seeded(149);
  for (let i = 0; i < 10; i++) {
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(9 + rnd() * 8, 1.6 + rnd() * 1.4), MAT.mist);
    sheet.position.set((rnd() - 0.5) * 26, 0.7 + rnd() * 1.6, -6 - rnd() * 12);
    sheet.userData.speed = 0.14 + rnd() * 0.22;
    backdrop.add(sheet);
    mistSheets.push(sheet);
  }
}
// dawn birds: distant chevrons crossing east, wings beating
const dawnBirds = [];
{
  const birdMat = new THREE.MeshBasicMaterial({ color: 0x33463c, side: THREE.DoubleSide });
  for (let i = 0; i < 7; i++) {
    const bird = new THREE.Group();
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.85, 4), birdMat);
      wing.scale.z = 0.18;
      wing.position.x = side * 0.4;
      wing.rotation.z = side * (Math.PI / 2);
      wing.userData.side = side;
      bird.add(wing);
    }
    bird.userData = {
      speed: 0.55 + (i % 3) * 0.14, y: 6.4 + (i % 4) * 0.9,
      z: -19 - i * 1.7, off: i * 7.3, phase: i * 1.31,
    };
    backdrop.add(bird);
    dawnBirds.push(bird);
  }
}
// dawn motes
const MOTES = 110;
const moteGeo = new THREE.BufferGeometry();
const motePos = new Float32Array(MOTES * 3);
const moteSeed = [];
{
  const rnd = seeded(163);
  for (let i = 0; i < MOTES; i++) {
    moteSeed.push({ x: (rnd() - 0.5) * 20, y: 0.3 + rnd() * 3.4, z: (rnd() - 0.5) * 15, p: rnd() * 6.28 });
  }
}
moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({
  color: 0xffe9bb, size: 0.16, map: softDotTex, transparent: true,
  opacity: 0.65, depthWrite: false,
}));
scene.add(motes);

// ---- authored heron hero ----
function makeHeron() {
  const heron = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.78;
  heron.add(body);
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 18), MAT.heronBody);
  torso.scale.set(1.35, 0.82, 0.78);
  torso.rotation.z = -0.12;
  torso.castShadow = true;
  body.add(torso);
  const saddle = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 14), MAT.heronWing);
  saddle.scale.set(1.3, 0.55, 0.72);
  saddle.position.set(-0.08, 0.16, 0);
  body.add(saddle);
  const breast = new THREE.Mesh(new THREE.SphereGeometry(0.26, 20, 14), MAT.heronWhite);
  breast.scale.set(0.8, 0.66, 0.58);
  breast.position.set(0.26, -0.13, 0);
  body.add(breast);
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 14), MAT.heronWing);
    wing.scale.set(1.55, 0.42, 0.62);
    wing.position.set(-0.08, 0.13, side * 0.19);
    wing.rotation.set(side * 0.16, 0, -0.14);
    wing.castShadow = true;
    body.add(wing);
    // scalloped covert feather rows across the wing
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i < 4; i++) {
        const covert = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 7),
          r % 2 ? MAT.heronBody : MAT.heronWing);
        covert.scale.set(1.5, 0.32, 0.85);
        covert.position.set(0.22 - i * 0.17, 0.24 - r * 0.055, side * (0.27 + r * 0.035));
        covert.rotation.set(side * 0.3, 0, -0.18);
        body.add(covert);
      }
    }
    // layered flight feathers at the wing tip
    for (let i = 0; i < 3; i++) {
      const feather = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.42, 6), MAT.heronDark);
      feather.scale.z = 0.4;
      feather.position.set(-0.48 - i * 0.05, 0.02 - i * 0.03, side * (0.16 + i * 0.05));
      feather.rotation.z = Math.PI / 2 + 0.22;
      body.add(feather);
    }
  }
  // tail fan: short dark rectrices fanning behind the saddle
  for (let i = -2; i <= 2; i++) {
    const tailFeather = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.44, 6), MAT.heronDark);
    tailFeather.scale.z = 0.4;
    tailFeather.position.set(-0.58, 0.1, i * 0.075);
    tailFeather.rotation.z = Math.PI / 2 + 0.3;
    tailFeather.rotation.y = -i * 0.16;
    body.add(tailFeather);
  }
  // shaggy breast plumes hanging over the legs
  for (let i = 0; i < 5; i++) {
    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.34, 5), MAT.heronWhite);
    plume.scale.z = 0.45;
    plume.position.set(0.34 - Math.abs(i - 2) * 0.03, -0.32, (i - 2) * 0.055);
    plume.rotation.z = Math.PI + 0.18;
    body.add(plume);
  }
  // S-neck as a swept tube, head group at its end for the strike
  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.34, 0.02, 0),
    new THREE.Vector3(0.52, 0.3, 0),
    new THREE.Vector3(0.38, 0.58, 0),
    new THREE.Vector3(0.56, 0.82, 0),
  ]);
  const neck = new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 20, 0.085, 10), MAT.heronWhite);
  neck.castShadow = true;
  body.add(neck);
  const head = new THREE.Group();
  head.position.set(0.58, 0.86, 0);
  body.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.14, 20, 14), MAT.heronWhite);
  skull.scale.set(1.35, 0.85, 0.8);
  skull.castShadow = true;
  head.add(skull);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.145, 20, 12), MAT.heronDark);
  cap.scale.set(1.3, 0.55, 0.82);
  cap.position.set(-0.02, 0.055, 0);
  head.add(cap);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), MAT.eye);
    eye.position.set(0.09, 0.03, side * 0.095);
    head.add(eye);
    // black eye stripe sweeping back into the crest
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.035, 0.02), MAT.heronDark);
    stripe.position.set(-0.05, 0.035, side * 0.1);
    stripe.rotation.z = 0.12;
    head.add(stripe);
    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.44, 6), MAT.heronDark);
    crest.scale.z = 0.45;
    crest.position.set(-0.24, 0.06, side * 0.045);
    crest.rotation.z = Math.PI / 2 - 0.35;
    head.add(crest);
  }
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.52, 10), MAT.beak);
  beak.scale.z = 0.62;
  beak.position.set(0.4, -0.015, 0);
  beak.rotation.z = -Math.PI / 2 - 0.06;
  beak.castShadow = true;
  head.add(beak);
  // long legs with knees and splayed toes
  const legs = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(0.02, 0.62, side * 0.13);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.026, 0.34, 7), MAT.leg);
    thigh.position.y = -0.17;
    thigh.castShadow = true;
    leg.add(thigh);
    const shin = new THREE.Group();
    shin.position.y = -0.34;
    const shinMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.3, 7), MAT.leg);
    shinMesh.position.y = -0.15;
    shin.add(shinMesh);
    for (let tI = -1; tI <= 1; tI++) {
      const toe = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.008, 0.17, 5), MAT.leg);
      toe.position.set(0.07, -0.3, tI * 0.055);
      toe.rotation.z = Math.PI / 2;
      toe.rotation.y = -tI * 0.5;
      shin.add(toe);
    }
    leg.add(shin);
    heron.add(leg);
    legs.push({ leg, shin });
  }
  heron.scale.setScalar(1.1);
  heron.userData = { body, head, legs };
  return heron;
}

// ---- authored fish ----
function makeFish(rnd) {
  const fish = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.21, 20, 14), MAT.fishBody);
  body.scale.set(1.45, 0.62, 0.42);
  body.castShadow = true;
  fish.add(body);
  const back = new THREE.Mesh(new THREE.SphereGeometry(0.205, 20, 12), MAT.fishBack);
  back.scale.set(1.42, 0.5, 0.4);
  back.position.y = 0.045;
  fish.add(back);
  const tail = new THREE.Group();
  tail.position.set(-0.3, 0, 0);
  for (const lobe of [-1, 1]) { // forked tail fin
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.3, 6), MAT.fishFin);
    fin.scale.z = 0.2;
    fin.position.set(-0.13, lobe * 0.07, 0);
    fin.rotation.z = Math.PI / 2 + lobe * 0.5;
    tail.add(fin);
  }
  fish.add(tail);
  // gill plate + dawn-gold flank stripe + pale belly
  const gill = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.018, 6, 14), MAT.fishBack);
  gill.position.set(0.13, 0, 0);
  gill.scale.set(1, 1.15, 0.55);
  fish.add(gill);
  for (const side of [-1, 1]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.035, 0.012), MAT.fishFin);
    stripe.position.set(-0.04, 0.01, side * 0.082);
    fish.add(stripe);
  }
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 10), MAT.heronWhite);
  belly.scale.set(1.35, 0.42, 0.36);
  belly.position.y = -0.07;
  fish.add(belly);
  const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 6), MAT.fishFin);
  dorsal.scale.z = 0.25;
  dorsal.position.set(-0.04, 0.15, 0);
  fish.add(dorsal);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), MAT.eye);
    eye.position.set(0.2, 0.04, side * 0.075);
    fish.add(eye);
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 6), MAT.fishFin);
    fin.scale.z = 0.25;
    fin.position.set(0.08, -0.08, side * 0.09);
    fin.rotation.x = side * 0.9;
    fish.add(fin);
  }
  fish.userData.phase = rnd() * 6.28;
  fish.userData.tail = tail;
  return fish;
}

// ---- marsh board ----
let marshGroup = null;
let tileMeshes = [];
let highlightGroup = null;
let heronMesh = null;
let fishMeshes = []; // parallel to state.fish order
let bursts = [];
let ripples = [];
let seedStreaks = []; // current streaks (sign IV-VI, binding VII+)
let seedBird = null; // kingfisher on its perch (sign V, binding VIII+)
let seedMist = []; // mist-bank sheets (sign VI, binding IX+)
let dives = []; // kingfisher dive animations
let driftPulse = 0; // current-drift streak surge, decays
let hiddenRippleTimer = 0;

const TILE = 1.06;
const worldOf = (g, x, y) => new THREE.Vector3(
  (x - (g.cols - 1) / 2) * TILE, 0, (y - (g.rows - 1) / 2) * TILE);
const tileTopY = (tile) => (tile.mud ? 0.1 : tile.reeds ? 0.06 : 0.02);

function lilyPad(rnd) {
  const grp = new THREE.Group();
  const pad = new THREE.Mesh(new THREE.CircleGeometry(0.21 + rnd() * 0.12, 18, 0.5, 5.5), MAT.lily);
  pad.rotation.x = -Math.PI / 2;
  pad.rotation.z = rnd() * 6.28;
  pad.position.set((rnd() - 0.5) * 0.45, 0.045, (rnd() - 0.5) * 0.45);
  pad.receiveShadow = true;
  grp.add(pad);
  if (rnd() < 0.3) {
    const flower = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.13, 8), MAT.lilyFlower);
    flower.position.copy(pad.position).y += 0.06;
    grp.add(flower);
  }
  return grp;
}

// ---- depth-system signs + binding systems (M4) ----
// Current streaks, the kingfisher perch and mist banks are drawn
// wherever a marsh surveys them (IV–VI signs only, VII–IX one
// binding system each, X–XII combined). Since M4 the binding
// systems move, take and hide fish for real.
function makeKingfisher() {
  const grp = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 1.9, 8), MAT.bark);
  post.position.y = 0.55;
  post.rotation.z = 0.06;
  post.castShadow = true;
  grp.add(post);
  const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.15, 7), MAT.bark);
  branch.rotation.z = Math.PI / 2 - 0.18;
  branch.position.set(0.32, 1.52, 0);
  branch.castShadow = true;
  grp.add(branch);
  const bird = new THREE.Group();
  bird.position.set(0.62, 1.62, 0);
  const teal = new THREE.MeshStandardMaterial({ color: 0x1f7a8c, roughness: 0.55 });
  const rust = new THREE.MeshStandardMaterial({ color: 0xc96a32, roughness: 0.7 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 14), teal);
  body.scale.set(1.25, 0.95, 0.8);
  body.rotation.z = 0.5; // perched, breast up, watching the water
  body.castShadow = true;
  bird.add(body);
  const breast = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 12), rust);
  breast.scale.set(0.95, 0.9, 0.72);
  breast.position.set(0.09, -0.05, 0);
  bird.add(breast);
  const head = new THREE.Group();
  head.position.set(0.16, 0.2, 0);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.115, 18, 14), teal);
  skull.scale.set(1.15, 0.95, 0.85);
  skull.castShadow = true;
  head.add(skull);
  const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 10), rust);
  cheek.scale.set(1, 0.8, 0.9);
  cheek.position.set(0.03, -0.045, 0);
  head.add(cheek);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), MAT.eye);
    eye.position.set(0.07, 0.03, side * 0.075);
    head.add(eye);
  }
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.34, 8), MAT.heronDark);
  beak.position.set(0.26, -0.02, 0);
  beak.rotation.z = -Math.PI / 2 - 0.12;
  head.add(beak);
  const neckPatch = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 9), MAT.heronWhite);
  neckPatch.position.set(0.1, 0.06, 0);
  neckPatch.scale.set(0.8, 0.9, 1.15);
  bird.add(neckPatch);
  for (const side of [-1, 1]) { // speckled wing bars
    const wingBar = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10),
      new THREE.MeshStandardMaterial({ color: 0x2e9db4, roughness: 0.5 }));
    wingBar.scale.set(1.35, 0.55, 0.35);
    wingBar.position.set(-0.07, 0.05, side * 0.115);
    wingBar.rotation.z = 0.45;
    bird.add(wingBar);
  }
  bird.add(head);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.42, 7), teal);
  tail.scale.z = 0.45;
  tail.position.set(-0.26, -0.16, 0);
  tail.rotation.z = Math.PI / 2 + 0.55;
  bird.add(tail);
  for (const side of [-1, 1]) {
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 5), MAT.leg);
    foot.position.set(0.02, -0.2, side * 0.05);
    bird.add(foot);
  }
  grp.add(bird);
  grp.userData = { bird, head };
  return grp;
}

function buildSeedSign(g) {
  seedStreaks = [];
  seedBird = null;
  seedMist = [];
  for (const seed of g.seeds) buildOneSeedSign(g, seed);
}

function buildOneSeedSign(g, seed) {
  const rnd = seeded(700 + g.id * 31 + seed.system.length * 7);
  if (seed.system === 'current') {
    // pale eastward streaks lying on the marked row's water
    const streakMat = new THREE.MeshBasicMaterial({
      color: 0xf4ecd2, transparent: true, opacity: 0.75, depthWrite: false,
    });
    for (const row of seed.rows) {
      for (let x = 0; x < g.cols; x++) {
        const tile = tileAt(g, x, row);
        if (!tile || tile.rock || tile.log) continue;
        const pos = worldOf(g, x, row);
        for (let i = 0; i < 3; i++) {
          const len = 0.34 + rnd() * 0.3;
          const streak = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.045), streakMat);
          streak.rotation.x = -Math.PI / 2;
          streak.position.set(
            pos.x + (rnd() - 0.5) * 0.4,
            tileTopY(tile) + 0.055,
            pos.z + (i - 1) * 0.26 + (rnd() - 0.5) * 0.08);
          streak.userData.baseX = streak.position.x;
          streak.userData.phase = rnd() * 6.28;
          marshGroup.add(streak);
          seedStreaks.push(streak);
        }
        // a small eastward chevron so the sign's direction reads
        const chev = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 4), streakMat);
        chev.rotation.x = -Math.PI / 2;
        chev.rotation.z = -Math.PI / 2;
        chev.scale.z = 0.25;
        chev.position.set(pos.x + 0.36, tileTopY(tile) + 0.055, pos.z);
        marshGroup.add(chev);
      }
    }
  } else if (seed.system === 'kingfisher') {
    seedBird = makeKingfisher();
    const pos = worldOf(g, seed.perch.x, seed.perch.y);
    seedBird.position.set(pos.x + 0.3, -0.35, pos.z);
    seedBird.rotation.y = Math.PI; // face west, over the marsh
    seedBird.scale.setScalar(1.35);
    marshGroup.add(seedBird);
  } else if (seed.system === 'mist') {
    // banks hanging over the north rows; thick mist hides far fish
    for (const row of seed.rows) {
      for (let i = 0; i < 3; i++) {
        const sheet = new THREE.Mesh(
          new THREE.PlaneGeometry(3.6 + rnd() * 1.6, 1.35 + rnd() * 0.45),
          MAT.mist.clone());
        sheet.material.opacity = 0.95;
        const pos = worldOf(g, 1.2 + i * 2.6, row);
        sheet.position.set(pos.x + (rnd() - 0.5) * 0.6, 0.88 + rnd() * 0.3, pos.z - 0.18);
        sheet.userData.baseX = sheet.position.x;
        sheet.userData.phase = rnd() * 6.28;
        marshGroup.add(sheet);
        seedMist.push(sheet);
      }
    }
  }
}

function buildMarsh(g) {
  for (const d of dives) scene.remove(d.mesh);
  dives = [];
  if (marshGroup) { scene.remove(marshGroup); disposeGroup(marshGroup); }
  marshGroup = new THREE.Group();
  tileMeshes = [];
  fishMeshes = [];
  for (const r of ripples) { scene.remove(r.ring); r.ring.geometry.dispose(); }
  ripples = [];
  const rnd = seeded(1000 + g.id * 77);
  // board plinth: a reed-framed raft the marsh sits on
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(g.cols * TILE + 0.55, 0.5, g.rows * TILE + 0.55),
    new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1 }));
  plinth.position.y = -0.32;
  plinth.receiveShadow = true;
  marshGroup.add(plinth);
  const plinthTrim = new THREE.Mesh(
    new THREE.BoxGeometry(g.cols * TILE + 0.72, 0.14, g.rows * TILE + 0.72),
    new THREE.MeshStandardMaterial({ color: 0x8a6c48, roughness: 0.95 }));
  plinthTrim.position.y = -0.52;
  marshGroup.add(plinthTrim);
  // lashed reed-stalk frame around the surveyed square
  const frameW = g.cols * TILE + 0.62, frameD = g.rows * TILE + 0.62;
  for (const [fx, fz, len, rot] of [
    [0, -frameD / 2, frameW, 0], [0, frameD / 2, frameW, 0],
    [-frameW / 2, 0, frameD, 1], [frameW / 2, 0, frameD, 1]]) {
    for (let layer = 0; layer < 2; layer++) {
      const stalk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, len, 7),
        layer ? MAT.reedStalkDry : MAT.reedStalk);
      stalk.rotation.z = Math.PI / 2;
      if (rot) stalk.rotation.y = Math.PI / 2;
      stalk.position.set(fx, -0.04 + layer * 0.09, fz);
      stalk.castShadow = true;
      marshGroup.add(stalk);
    }
  }
  for (const cx of [-frameW / 2, frameW / 2]) {
    for (const cz of [-frameD / 2, frameD / 2]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.62, 8), MAT.bark);
      post.position.set(cx, -0.12, cz);
      post.castShadow = true;
      marshGroup.add(post);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 9),
        new THREE.MeshStandardMaterial({ color: 0xc39a3b, roughness: 0.45, metalness: 0.35 }));
      cap.position.set(cx, 0.22, cz);
      marshGroup.add(cap);
    }
  }

  for (const tile of g.tiles) {
    const pos = worldOf(g, tile.x, tile.y);
    const top = tileTopY(tile);
    const topMat = tile.mud ? MAT.mud : tile.reeds ? MAT.reedBed : MAT.water;
    const sideMat = tile.mud ? MAT.mudSide : tile.reeds ? MAT.reedSide : MAT.waterSide;
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(TILE * 0.97, 0.34, TILE * 0.97),
      [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]);
    box.position.set(pos.x, top - 0.17, pos.z);
    box.receiveShadow = true;
    box.userData.tile = tile;
    marshGroup.add(box);
    tileMeshes.push(box);
    // inset plate so each tile reads as a surveyed square
    const inset = new THREE.Mesh(
      new THREE.BoxGeometry(TILE * 0.86, 0.035, TILE * 0.86), topMat);
    inset.position.set(pos.x, top + 0.012, pos.z);
    inset.receiveShadow = true;
    inset.userData.tile = tile;
    marshGroup.add(inset);
    tileMeshes.push(inset);

    if (tile.reeds) {
      const cluster = reedCluster(rnd, 0.95, 8);
      cluster.position.set(pos.x, top, pos.z);
      marshGroup.add(cluster);
    } else if (tile.rock) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.4, 0), MAT.rock);
      rock.scale.set(1.05, 0.78, 0.92);
      rock.position.set(pos.x, top + 0.22, pos.z);
      rock.rotation.set(rnd() * 0.6, rnd() * 3, rnd() * 0.4);
      rock.castShadow = true; rock.receiveShadow = true;
      marshGroup.add(rock);
      const cap = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), MAT.rockDark);
      cap.position.set(pos.x + 0.24, top + 0.42, pos.z - 0.14);
      cap.castShadow = true;
      marshGroup.add(cap);
      const moss = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), MAT.reedStalk);
      moss.scale.set(1.2, 0.35, 1);
      moss.position.set(pos.x - 0.12, top + 0.48, pos.z + 0.1);
      marshGroup.add(moss);
    } else if (tile.log) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.24, 1.5, 12), MAT.bark);
      log.rotation.z = Math.PI / 2;
      log.rotation.y = 0.5;
      log.position.set(pos.x, top + 0.2, pos.z);
      log.castShadow = true; log.receiveShadow = true;
      marshGroup.add(log);
      for (const end of [-0.76, 0.76]) {
        const cap = new THREE.Mesh(new THREE.CircleGeometry(0.2, 14), MAT.logEnd);
        cap.position.set(
          pos.x + Math.cos(0.5) * end, top + 0.2, pos.z - Math.sin(0.5) * end);
        cap.rotation.y = Math.PI / 2 - 0.5 + (end < 0 ? Math.PI : 0);
        marshGroup.add(cap);
      }
      const sprout = reedCluster(rnd, 0.55, 4);
      sprout.position.set(pos.x - 0.3, top + 0.34, pos.z + 0.22);
      marshGroup.add(sprout);
    } else if (!tile.mud && rnd() < 0.42) {
      const pad = lilyPad(rnd);
      pad.position.set(pos.x, top, pos.z);
      marshGroup.add(pad);
    }
    if (tile.start) {
      // warden's marker: a small gold ring in the shallows
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.3, 0.38, 28),
        new THREE.MeshBasicMaterial({ color: 0xc39a3b, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(pos.x, top + 0.045, pos.z);
      marshGroup.add(ring);
    }
  }
  buildSeedSign(g);
  heronMesh = makeHeron();
  marshGroup.add(heronMesh);
  scene.add(marshGroup);
}

function disposeGroup(grp) {
  grp.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
  });
}

function spawnFishMeshes(state) {
  const rnd = seeded(500 + state.marsh.id);
  for (const f of state.fish) {
    const mesh = makeFish(rnd);
    const pos = worldOf(state.marsh, f.x, f.y);
    mesh.position.set(pos.x, 0.16, pos.z);
    mesh.userData.target = mesh.position.clone();
    mesh.userData.tile = { x: f.x, y: f.y };
    mesh.userData.fishId = f.id;
    marshGroup.add(mesh);
    fishMeshes.push(mesh);
  }
}

function rebuildHighlights(state) {
  if (highlightGroup) { marshGroup.remove(highlightGroup); disposeGroup(highlightGroup); }
  highlightGroup = new THREE.Group();
  if (state && state.status === 'hunting') {
    for (const move of legalMoves(state)) {
      const pos = worldOf(state.marsh, move.x, move.y);
      const top = tileTopY(move.tile);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.34, 0.44, 32),
        new THREE.MeshBasicMaterial({
          color: move.tile.reeds ? 0xd8e8b8 : 0xffe9b8,
          transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false,
        }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(pos.x, top + 0.07, pos.z);
      ring.userData.pulse = true;
      highlightGroup.add(ring);
      // cost pips: one per step of dawn the tile will spend
      for (let i = 0; i < move.cost; i++) {
        const pip = new THREE.Mesh(
          new THREE.SphereGeometry(0.055, 10, 8),
          new THREE.MeshBasicMaterial({ color: 0xc39a3b }));
        pip.position.set(pos.x + (i - (move.cost - 1) / 2) * 0.17, top + 0.16, pos.z + 0.34);
        pip.userData.pip = true;
        highlightGroup.add(pip);
      }
    }
  }
  marshGroup.add(highlightGroup);
}

function burst(worldPos, color = 0xd8ecf2, count = 26, spread = 1.6) {
  if (!settings.flash) return;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const vel = [];
  for (let i = 0; i < count; i++) {
    pos.set([worldPos.x, worldPos.y, worldPos.z], i * 3);
    const a = Math.random() * Math.PI * 2;
    vel.push(new THREE.Vector3(
      Math.cos(a) * spread * (0.4 + Math.random() * 0.8),
      1.6 + Math.random() * 2.0,
      Math.sin(a) * spread * (0.4 + Math.random() * 0.8)));
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({
    color, size: 0.17, map: softDotTex, transparent: true, opacity: 0.95, depthWrite: false,
  }));
  scene.add(points);
  bursts.push({ points, vel, life: 0, max: 0.85 });
}

function rippleAt(worldPos, strong = false) {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.16, 0.22, 36),
    new THREE.MeshBasicMaterial({
      color: 0xeaf4f0, transparent: true, opacity: strong ? 0.9 : 0.65,
      side: THREE.DoubleSide, depthWrite: false,
    }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(worldPos.x, 0.09, worldPos.z);
  scene.add(ring);
  ripples.push({ ring, life: 0, max: strong ? 1.15 : 0.9 });
  const echo = ring.clone(); // second, slower ring answers the first
  echo.material = ring.material.clone();
  echo.position.y = 0.085;
  scene.add(echo);
  ripples.push({ ring: echo, life: -0.22, max: strong ? 1.3 : 1.05 });
}

function floater(worldPos, text) {
  const el = document.createElement('div');
  el.className = 'floater';
  el.textContent = text;
  const v = worldPos.clone().project(camera);
  el.style.left = ((v.x * 0.5 + 0.5) * innerWidth) + 'px';
  el.style.top = ((-v.y * 0.5 + 0.5) * innerHeight) + 'px';
  $('floaters').appendChild(el);
  setTimeout(() => el.remove(), 1450);
}

// ---- game state / UI ----
let mode = 'menu'; // menu | playing | paused | ended
let current = null; // { marsh, state, par }
let heronTarget = new THREE.Vector3();
let heronFacing = 0;
let strikeTimer = 0;
let hoverTile = null;

const WAKES = { current: 'VII', kingfisher: 'VIII', mist: 'IX' };
const WAKE_ID = { current: 7, kingfisher: 8, mist: 9 };
const SYSTEM_LABEL = { current: 'Current', kingfisher: 'Kingfisher', mist: 'Mist' };
function mistThickNow(state) {
  return !!state && state.systems.has('mist') && mistIsThick(state.moves);
}
function bindingChipText(name, state) {
  const cd = countdowns(state);
  if (name === 'current')
    return 'Current — drifts east · next drift in ' + cd.current +
      (cd.current === 1 ? ' step' : ' steps');
  if (name === 'kingfisher')
    return 'Kingfisher — dives in ' + cd.kingfisher +
      (cd.kingfisher === 1 ? ' step' : ' steps') +
      ' · quota ' + state.quota + ' · taken ' + state.lost;
  if (mistThickNow(state))
    return 'Mist thick — fish beyond 2 tiles hidden · lifts in ' +
      (3 - (state.moves % 6)) + ' steps';
  return 'Mist thin — thickens in ' + cd.mist +
    (cd.mist === 1 ? ' step' : ' steps') + ', hides far fish';
}
function renderChips(el, marsh = null, state = null) {
  el.innerHTML = '';
  if (marsh) {
    for (const seed of marsh.seeds) {
      const chip = document.createElement('span');
      const binding = marsh.systems.includes(seed.system);
      chip.className = 'chip seed-chip' + (binding ? ' binding' : '');
      chip.textContent = binding && state
        ? bindingChipText(seed.system, state) : seed.label;
      el.appendChild(chip);
    }
  }
  for (const name of Object.keys(SYSTEMS)) {
    if (marsh && marsh.id >= WAKE_ID[name]) continue; // already awake
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.innerHTML = marsh
      ? '<b>?</b> ' + SYSTEM_LABEL[name] + ' wakes ' + WAKES[name]
      : SYSTEM_LABEL[name] + ' — awake from marsh ' + WAKES[name];
    el.appendChild(chip);
  }
}

function readout(text, denied = false) {
  const el = $('readout');
  el.textContent = text;
  el.classList.toggle('denied', denied);
}

let bannerTimer = null;
function banner(text, ms = 1600) {
  const el = $('banner');
  el.textContent = text;
  el.classList.remove('hidden');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => el.classList.add('hidden'), ms);
}

function refreshHud() {
  if (!current) return;
  const { marsh, state, par } = current;
  $('marsh-name').textContent = marsh.name;
  $('marsh-sub').textContent = marsh.sub + ' · Marsh ' + marsh.roman;
  const left = state.budget - state.spent;
  const dawn = $('dawn-count');
  dawn.textContent = left;
  dawn.classList.toggle('low', left <= 3 && state.status === 'hunting');
  $('dawn-sub').textContent = 'steps of dawn · par ' + par;
  const fill = $('dawn-fill');
  if (fill) fill.style.width = Math.max(0, Math.min(100, left / state.budget * 100)) + '%';
  const pips = $('fish-pips');
  pips.innerHTML = '';
  for (let i = 0; i < state.totalFish; i++) {
    const pip = document.createElement('span');
    pip.className = 'pip' + (i < state.caught ? ' caught'
      : i < state.caught + state.lost ? ' lost' : '');
    pips.appendChild(pip);
  }
  $('fish-row').classList.toggle('compact', state.totalFish > 6);
  $('fish-note').textContent = state.systems.has('kingfisher')
    ? 'caught ' + state.caught + ' · quota ' + state.quota +
      ' · taken ' + state.lost + ' · out ' + state.fish.length
    : 'fish caught ' + state.caught + ' / ' + state.totalFish;
  $('step-note').textContent = 'steps ' + state.moves + ' · spent ' + state.spent;
  $('hint').textContent = marsh.hint;
  renderChips($('rule-chips'), marsh, state);
}

function placeHeron(state, snap = false) {
  const pos = worldOf(state.marsh, state.heron.x, state.heron.y);
  const tile = tileAt(state.marsh, state.heron.x, state.heron.y);
  heronTarget.set(pos.x, tileTopY(tile) + 0.02, pos.z);
  if (snap && heronMesh) heronMesh.position.copy(heronTarget);
  heronLight.position.set(pos.x, 1.6, pos.z);
}

function syncFishVisibility(state) {
  const hidden = mistThickNow(state)
    ? new Set(mistHiddenFish(state.fish, state.heron).map((f) => f.x + ',' + f.y))
    : new Set();
  state.fish.forEach((f, i) => {
    const mesh = fishMeshes[i];
    if (mesh) mesh.visible = !hidden.has(f.x + ',' + f.y);
  });
  return hidden.size;
}

function syncFishTargets(state) {
  state.fish.forEach((f, i) => {
    const mesh = fishMeshes[i];
    if (!mesh) return;
    const pos = worldOf(state.marsh, f.x, f.y);
    mesh.userData.target.set(pos.x, 0.16, pos.z);
    mesh.userData.tile = { x: f.x, y: f.y };
  });
}

function startMarsh(id) {
  const def = MARSHES.find((m) => m.id === id) || MARSHES[0];
  const marsh = parseMarsh(def);
  const state = createState(marsh);
  current = { marsh, state, par: marsh.par };
  buildMarsh(marsh);
  spawnFishMeshes(state);
  placeHeron(state, true);
  heronFacing = 0;
  if (heronMesh) heronMesh.rotation.y = 0;
  syncFishTargets(state);
  rebuildHighlights(state);
  camDist = marsh.cols >= 8 ? 12.3 : 10.4;
  mode = 'playing';
  $('menu').classList.add('hidden');
  $('endcard').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('hover-note').innerHTML = '&nbsp;';
  syncFishVisibility(state);
  refreshHud();
  readout('The heron waits, one leg raised. ' + state.fish.length +
    ' fish in the shallows' +
    (state.systems.has('kingfisher')
      ? ' — catch at least ' + state.quota + ' before the kingfisher empties them'
      : '') + ' — step, warden.');
}

function toMenu() {
  mode = 'menu';
  $('hud').classList.add('hidden');
  $('endcard').classList.add('hidden');
  $('menu').classList.remove('hidden');
  renderMenu();
  if (!current) startBackdropMarsh();
}

function startBackdropMarsh() {
  const marsh = parseMarsh(MARSHES[1]); // reed beds behind the logbook
  const state = createState(marsh);
  current = { marsh, state, par: marsh.par };
  buildMarsh(marsh);
  spawnFishMeshes(state);
  placeHeron(state, true);
  syncFishTargets(state);
  rebuildHighlights(null);
  camDist = 12.3;
}

function endMarsh(event) {
  const { marsh, state, par } = current;
  mode = 'ended';
  rebuildHighlights(state);
  const won = state.status === 'won';
  if (won) {
    const rankOrder = { S: 3, A: 2, B: 1 };
    if (!best[marsh.id] || rankOrder[state.rank] > rankOrder[best[marsh.id]]) {
      best[marsh.id] = state.rank;
      saveBest();
    }
    sfx.win();
  } else {
    sfx.fail();
  }
  $('end-kicker').textContent = 'Marsh ' + marsh.roman + ' · entered in the log';
  $('end-title').textContent = won
    ? (state.lost > 0 ? 'The quota is met' : 'Every fish caught')
    : (event && event.failed === 'quota'
      ? 'The kingfisher took too many' : 'The dawn is spent');
  $('rank-letter').textContent = won ? state.rank : '—';
  $('end-body').textContent = won
    ? 'Settled in ' + state.moves + ' steps, spending ' + state.spent +
      ' of the dawn (par ' + par + '): ' + state.caught + ' caught' +
      (state.lost > 0 ? ', ' + state.lost + ' taken by the kingfisher' : '') +
      '. Rank ' + state.rank + ' — entered in the logbook in a fair hand.'
    : (event && event.failed === 'quota'
      ? 'The kingfisher emptied the marsh below your quota (' + state.caught +
        ' caught of ' + state.quota + ' needed, ' + state.lost + ' taken). ' +
        'Race its dive, warden — every fifth step it takes the fish ' +
        'nearest its perch.'
      : 'The light is full and ' + state.fish.length + ' fish still ripple ' +
        'out of reach (' + state.caught + ' caught' +
        (state.lost > 0 ? ', ' + state.lost + ' taken' : '') + ', ' +
        state.spent + ' of ' + state.budget + ' steps spent). Wade it ' +
        'anew, warden — the reeds keep your secret.');
  const nextBtn = $('end-next');
  const hasNext = marsh.id < SHIPPED;
  nextBtn.classList.toggle('hidden', !hasNext);
  nextBtn.classList.toggle('primary', hasNext);
  $('end-replay').classList.toggle('primary', !hasNext);
  setTimeout(() => {
    if (mode === 'ended') $('endcard').classList.remove('hidden');
  }, won ? 750 : 550);
  void event;
}

function tryStep(x, y) {
  if (!current || mode !== 'playing') return { ok: false, denial: 'not playing' };
  const { state, par } = current;
  const from = { ...state.heron };
  const wasThick = mistThickNow(state);
  const event = step(state, x, y, par);
  if (!event.ok) {
    readout(event.denial, true);
    sfx.denied();
    if (settings.shake) camShake = Math.max(camShake, 0.06);
    return event;
  }
  heronFacing = Math.atan2(-(y - from.y), x - from.x);
  placeHeron(state);
  const pos = worldOf(state.marsh, x, y);
  if (event.caught) {
    const mi = fishMeshes.findIndex((m) => m.userData.fishId === event.caughtId);
    if (mi >= 0) {
      burst(new THREE.Vector3(pos.x, 0.35, pos.z), 0xffe2ae, 40, 2.0);
      rippleAt(pos, true);
      marshGroup.remove(fishMeshes[mi]);
      fishMeshes.splice(mi, 1);
    }
    strikeTimer = 0.45;
    sfx.catchFish();
    floater(new THREE.Vector3(pos.x, 1.3, pos.z), 'caught');
    if (settings.shake) camShake = Math.max(camShake, 0.12);
  } else if (event.reeds) {
    sfx.rustle();
  } else if (event.mud) {
    sfx.mud();
    rippleAt(pos, true);
    burst(new THREE.Vector3(pos.x, 0.25, pos.z), 0xa8895e, 16, 1.0);
  } else {
    sfx.plip();
    rippleAt(pos);
  }
  if (event.fled.length) {
    sfx.flee();
    for (const f of event.fled) {
      const fp = worldOf(state.marsh, f.from.x, f.from.y);
      rippleAt(fp);
      floater(new THREE.Vector3(fp.x, 0.8, fp.z), 'fled');
    }
  }
  if (event.drifted.length) {
    sfx.drift();
    driftPulse = 1;
    for (const d of event.drifted) {
      const fp = worldOf(state.marsh, d.from.x, d.from.y);
      rippleAt(fp);
      floater(new THREE.Vector3(fp.x, 0.8, fp.z), 'drifted east');
    }
  }
  if (event.kingfisherTook) {
    sfx.dive();
    const tp = worldOf(state.marsh, event.kingfisherTook.x, event.kingfisherTook.y);
    burst(new THREE.Vector3(tp.x, 0.35, tp.z), 0x9fd4de, 30, 1.7);
    rippleAt(tp, true);
    floater(new THREE.Vector3(tp.x, 1.1, tp.z), 'taken');
    const mi = fishMeshes.findIndex(
      (m) => m.userData.fishId === event.kingfisherTook.id);
    if (mi >= 0) {
      marshGroup.remove(fishMeshes[mi]);
      fishMeshes.splice(mi, 1);
    }
    if (seedBird) {
      const birdClone = seedBird.userData.bird.clone();
      const fromPos = new THREE.Vector3();
      seedBird.userData.bird.getWorldPosition(fromPos);
      birdClone.position.copy(fromPos);
      birdClone.scale.setScalar(1.35);
      scene.add(birdClone);
      dives.push({ mesh: birdClone, from: fromPos,
        to: new THREE.Vector3(tp.x, 0.3, tp.z), t: 0 });
    }
  }
  const nowThick = mistThickNow(state);
  if (nowThick && !wasThick) sfx.mistIn();
  syncFishTargets(state);
  const hiddenCount = syncFishVisibility(state);
  rebuildHighlights(state);
  refreshHud();
  const left = state.budget - state.spent;
  const systemNote =
    (event.kingfisherTook
      ? ' The kingfisher dived and took a fish — ' + state.lost +
        ' taken, quota ' + state.quota + '.' : '') +
    (event.drifted.length
      ? ' The current drifted ' + event.drifted.length +
        (event.drifted.length === 1 ? ' fish' : ' fish') + ' east.' : '') +
    (nowThick && !wasThick
      ? ' Mist thickens — far fish are hidden, ripples only.' : '') +
    (!nowThick && wasThick ? ' The mist lifts; every fish shows again.' : '');
  if (state.status === 'won') {
    readout((state.lost > 0
      ? 'Quota met — ' + state.caught + ' caught, ' + state.lost +
        ' taken. Rank ' + state.rank + '.'
      : 'Every fish caught — rank ' + state.rank + '.') +
      ' The marsh settles.' + systemNote);
    endMarsh(event);
  } else if (state.status === 'spent') {
    readout(event.failed === 'quota'
      ? 'The kingfisher took too many — the quota can no longer be met.'
      : 'The dawn is spent, and the fish still ripple.', true);
    endMarsh(event);
  } else if (event.kingfisherTook || event.drifted.length ||
      (nowThick && !wasThick)) {
    readout((event.caught ? 'Caught. ' : '') + systemNote.trim() +
      ' ' + left + ' steps of dawn left.');
  } else if (event.caught) {
    readout('Caught — ' + state.caught + ' in the beak, ' + state.fish.length +
      ' still out there. ' + left + ' steps of dawn left.' + systemNote);
  } else if (event.reeds) {
    readout((event.fled.length
      ? 'Reed cover — but a fish still slipped away.'
      : 'Reed cover: no ripple. The fish hold still, unaware.') + systemNote);
  } else if (event.mud) {
    readout('Mud sucks at your legs — that step cost two.' +
      (event.fled.length ? ' The ripple sent ' + event.fled.length + ' fish fleeing.' : '') +
      systemNote);
  } else if (event.fled.length) {
    readout('Ripples spread — ' + event.fled.length +
      (event.fled.length === 1 ? ' fish darts' : ' fish dart') +
      ' straight away. ' + left + ' steps of dawn left.' + systemNote);
  } else {
    readout('A soft plip. No fish near enough to flee. ' + left +
      ' steps of dawn left.' + systemNote +
      (hiddenCount ? ' ' + hiddenCount + ' fish hidden in the mist.' : ''));
  }
  return event;
}

function stepDir(dx, dy) {
  if (!current) return;
  tryStep(current.state.heron.x + dx, current.state.heron.y + dy);
}

function renderMenu() {
  const list = $('marsh-list');
  list.innerHTML = '';
  for (const def of MARSHES) {
    const marsh = parseMarsh(def);
    const btn = document.createElement('button');
    btn.className = 'marsh-entry';
    btn.style.animationDelay = (MARSHES.indexOf(def) * 45) + 'ms';
    btn.innerHTML = '<span class="roman">' + def.roman + '</span>' +
      '<span class="mname">' + def.name + '</span>' +
      (best[def.id] ? '<span class="rank-badge" title="best rank">' + best[def.id] + '</span>' : '') +
      '<span class="mmeta">par ' + marsh.par + ' · dawn ' + def.budget + '</span>';
    btn.addEventListener('click', () => { sfx.click(); startMarsh(def.id); });
    list.appendChild(btn);
  }
  for (const sealed of SEALED_MARSHES) {
    const btn = document.createElement('button');
    btn.className = 'marsh-entry sealed';
    btn.innerHTML = '<span class="roman">' + sealed.roman + '</span>' +
      '<span class="mname">' + sealed.name + '</span>' +
      '<span class="seal-mark" aria-hidden="true">?</span>' +
      '<span class="mmeta">sealed</span>';
    btn.addEventListener('click', () => {
      sfx.denied();
      banner('Marsh ' + sealed.roman + ' is still sealed in the logbook.');
    });
    list.appendChild(btn);
  }
  renderChips($('menu-chips'));
  const furthest = Math.min(SHIPPED, Math.max(1, ...Object.keys(best).map(Number), 1));
  $('begin-btn').querySelector('span').textContent =
    Object.keys(best).length ? 'Continue the wade' : 'Begin the wade';
  $('begin-btn').dataset.marsh = furthest;
}

// ---- input ----
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
function pickTile(ev) {
  pointer.x = (ev.clientX / innerWidth) * 2 - 1;
  pointer.y = -(ev.clientY / innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(tileMeshes, false);
  return hits.length ? hits[0].object.userData.tile : null;
}
canvas.addEventListener('pointermove', (ev) => {
  if (mode !== 'playing' || !current) return;
  const tile = pickTile(ev);
  hoverTile = tile;
  if (!tile) { $('hover-note').innerHTML = '&nbsp;'; return; }
  const { state } = current;
  const hasFish = state.fish.some((f) => f.x === tile.x && f.y === tile.y);
  const why = denial(state, tile.x, tile.y);
  let seedNote = '';
  for (const seed of current.marsh.seeds) {
    if (seed.rows && seed.rows.includes(tile.y)) {
      const binding = current.marsh.systems.includes(seed.system);
      seedNote += seed.system === 'current'
        ? (binding ? ' · current row — fish here drift east every 4th step'
                   : ' · pale current streaks (still today)')
        : (binding ? ' · mist bank overhead' +
            (mistThickNow(state) ? ' (thick now)' : ' (thin now)')
                   : ' · mist bank overhead (thin today)');
    }
  }
  $('hover-note').textContent = 'Beside you: ' + tileName(tile, hasFish) + seedNote +
    (why && Math.abs(tile.x - state.heron.x) + Math.abs(tile.y - state.heron.y) === 1
      ? ' — ' + why : '');
  canvas.style.cursor = why ? 'default' : 'pointer';
});
canvas.addEventListener('pointerdown', (ev) => {
  if (mode !== 'playing') return;
  const tile = pickTile(ev);
  if (tile) tryStep(tile.x, tile.y);
});
document.addEventListener('keydown', (ev) => {
  const k = ev.key;
  if (mode === 'menu' && (k === 'Enter' || k === ' ')) {
    ev.preventDefault();
    startMarsh(Number($('begin-btn').dataset.marsh || 1));
    return;
  }
  if (k === 'Escape') {
    if (mode === 'playing' || mode === 'paused' || mode === 'ended') toMenu();
    return;
  }
  if (k === 'm' || k === 'M') { toggleMute(); return; }
  if (mode === 'ended') {
    if (k === 'Enter' && current && current.marsh.id < SHIPPED) startMarsh(current.marsh.id + 1);
    else if (k === 'R' && ev.shiftKey && current) startMarsh(current.marsh.id);
    return;
  }
  if (mode !== 'playing' && mode !== 'paused') return;
  if (k === 'p' || k === 'P') { togglePause(); return; }
  if (mode === 'paused') return;
  if (k === 'R' && ev.shiftKey) { if (current) startMarsh(current.marsh.id); return; }
  const dirs = {
    ArrowUp: [0, -1], w: [0, -1], W: [0, -1],
    ArrowDown: [0, 1], s: [0, 1], S: [0, 1],
    ArrowLeft: [-1, 0], a: [-1, 0], A: [-1, 0],
    ArrowRight: [1, 0], d: [1, 0], D: [1, 0],
  };
  if (dirs[k]) { ev.preventDefault(); stepDir(dirs[k][0], dirs[k][1]); }
});
function togglePause() {
  if (mode === 'playing') {
    mode = 'paused';
    banner('Paused — the mist holds its breath. P to resume.', 2400);
    $('pause-btn').querySelector('span').textContent = 'Resume';
  } else if (mode === 'paused') {
    mode = 'playing';
    $('banner').classList.add('hidden');
    $('pause-btn').querySelector('span').textContent = 'Pause';
  }
}
function toggleMute() {
  settings.muted = !settings.muted;
  saveSettings();
  $('mute-btn').querySelector('span').textContent = settings.muted ? 'Muted' : 'Sound';
  if (!settings.muted) sfx.click();
}
$('restart-btn').addEventListener('click', () => { if (current) { sfx.click(); startMarsh(current.marsh.id); } });
$('pause-btn').addEventListener('click', togglePause);
$('mute-btn').addEventListener('click', toggleMute);
$('menu-btn').addEventListener('click', () => { sfx.click(); toMenu(); });
$('begin-btn').addEventListener('click', () => {
  sfx.click();
  startMarsh(Number($('begin-btn').dataset.marsh || 1));
});
$('end-next').addEventListener('click', () => { if (current) startMarsh(current.marsh.id + 1); });
$('end-replay').addEventListener('click', () => { if (current) startMarsh(current.marsh.id); });
$('end-menu').addEventListener('click', toMenu);

const shakeBox = $('set-shake'), flashBox = $('set-flash'), volSlider = $('set-volume');
shakeBox.checked = settings.shake;
flashBox.checked = settings.flash;
volSlider.value = Math.round(settings.volume * 100);
if (settings.muted) $('mute-btn').querySelector('span').textContent = 'Muted';
shakeBox.addEventListener('change', () => { settings.shake = shakeBox.checked; saveSettings(); });
flashBox.addEventListener('change', () => { settings.flash = flashBox.checked; saveSettings(); });
volSlider.addEventListener('input', () => { settings.volume = volSlider.value / 100; saveSettings(); });

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---- animation ----
const clock = new THREE.Clock();
let elapsed = 0;
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  const t = elapsed;

  // camera: gentle dawn drift, board shifted right behind the logbook
  const wantSide = mode === 'menu' ? -3.3 : 0; // board right of the logbook page
  camSide += (wantSide - camSide) * Math.min(1, dt * 2.4);
  camShake = Math.max(0, camShake - dt * 0.55);
  const shakeAmp = settings.shake ? camShake * camShake * 0.5 : 0;
  const portrait = camera.aspect < 1;
  const dist = camDist * (portrait ? 1.45 : 1);
  camera.position.set(
    camSide + Math.sin(t * 0.07) * 0.7 + (Math.random() - 0.5) * shakeAmp,
    dist * 0.57,
    dist * 0.87 + (Math.random() - 0.5) * shakeAmp);
  camTarget.set(camSide, 0.05, -0.85);
  camera.lookAt(camTarget);

  // heron: glide to target with a step arc, idle sway, strike dip
  if (heronMesh && current) {
    const prev = heronMesh.position.clone();
    heronMesh.position.lerp(heronTarget, Math.min(1, dt * 7));
    const moving = prev.distanceTo(heronMesh.position) > 0.002;
    const { body, head, legs } = heronMesh.userData;
    body.position.y = 0.78 + Math.sin(t * 1.7) * 0.018 + (moving ? Math.abs(Math.sin(t * 11)) * 0.05 : 0);
    body.rotation.z = Math.sin(t * 0.9) * 0.02;
    let dy = heronFacing - heronMesh.rotation.y;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    heronMesh.rotation.y += dy * Math.min(1, dt * 8);
    legs.forEach(({ leg, shin }, i) => {
      const swing = moving ? Math.sin(t * 11 + i * Math.PI) * 0.5 : Math.sin(t * 1.7 + i) * 0.03;
      leg.rotation.z = swing;
      shin.rotation.z = moving ? Math.max(0, Math.sin(t * 11 + i * Math.PI + 0.7)) * 0.55 : 0.04;
    });
    if (strikeTimer > 0) {
      strikeTimer -= dt;
      const k = Math.sin(Math.max(0, strikeTimer) / 0.45 * Math.PI);
      head.position.set(0.58 + k * 0.34, 0.86 - k * 0.52, 0);
      head.rotation.z = -k * 0.7;
    } else {
      head.position.set(0.58 + Math.sin(t * 1.3) * 0.02, 0.86 + Math.sin(t * 1.7 + 0.6) * 0.025, 0);
      head.rotation.z = Math.sin(t * 0.8) * 0.05;
    }
    heronLight.position.set(heronMesh.position.x, 1.6, heronMesh.position.z);
  }
  // fish: swim to targets, wiggle, bob; ripple rings breathe
  for (const mesh of fishMeshes) {
    const target = mesh.userData.target;
    const dx = target.x - mesh.position.x;
    const dz = target.z - mesh.position.z;
    mesh.position.x += dx * Math.min(1, dt * 6);
    mesh.position.z += dz * Math.min(1, dt * 6);
    mesh.position.y = 0.16 + Math.sin(t * 2.6 + mesh.userData.phase) * 0.035;
    if (Math.abs(dx) + Math.abs(dz) > 0.04) {
      const want = Math.atan2(-dz, dx);
      let d = want - mesh.rotation.y;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      mesh.rotation.y += d * Math.min(1, dt * 7);
    }
    mesh.rotation.z = Math.sin(t * 5.2 + mesh.userData.phase) * 0.09;
    if (mesh.userData.tail)
      mesh.userData.tail.rotation.y = Math.sin(t * 7.5 + mesh.userData.phase) * 0.45;
  }
  if (highlightGroup) {
    for (const obj of highlightGroup.children) {
      if (obj.userData.pulse) {
        const s = 1 + Math.sin(t * 3.4) * 0.1;
        obj.scale.set(s, s, 1);
        obj.material.opacity = 0.72 + Math.sin(t * 3.4) * 0.22;
      } else if (obj.userData.pip) {
        obj.position.y += Math.sin(t * 3.4 + obj.position.x * 4) * 0.0009;
      }
    }
  }
  // bursts + ripples
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i];
    b.life += dt;
    const pos = b.points.geometry.attributes.position;
    for (let j = 0; j < b.vel.length; j++) {
      b.vel[j].y -= 5.2 * dt;
      pos.setXYZ(j,
        pos.getX(j) + b.vel[j].x * dt,
        Math.max(0.05, pos.getY(j) + b.vel[j].y * dt),
        pos.getZ(j) + b.vel[j].z * dt);
    }
    pos.needsUpdate = true;
    b.points.material.opacity = 0.95 * (1 - b.life / b.max);
    if (b.life >= b.max) {
      scene.remove(b.points);
      b.points.geometry.dispose();
      b.points.material.dispose();
      bursts.splice(i, 1);
    }
  }
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i];
    r.life += dt;
    const k = r.life / r.max;
    const s = 1 + k * 3.4;
    r.ring.scale.set(s, s, 1);
    r.ring.material.opacity = 0.8 * (1 - k);
    if (k >= 1) {
      scene.remove(r.ring);
      r.ring.geometry.dispose();
      r.ring.material.dispose();
      ripples.splice(i, 1);
    }
  }
  // depth systems breathe; binding ones surge/dive/thicken
  driftPulse = Math.max(0, driftPulse - dt * 1.4);
  for (const streak of seedStreaks)
    streak.position.x = streak.userData.baseX +
      Math.sin(t * 0.9 + streak.userData.phase) * 0.07 +
      driftPulse * 0.3;
  for (let i = dives.length - 1; i >= 0; i--) {
    const d = dives[i];
    d.t += dt / 0.95;
    const k = Math.min(1, d.t);
    const out = k < 0.45 ? k / 0.45 : 1 - (k - 0.45) / 0.55;
    d.mesh.position.lerpVectors(d.from, d.to, out);
    d.mesh.position.y += Math.sin(out * Math.PI) * 0.55;
    d.mesh.rotation.y = Math.atan2(-(d.to.z - d.from.z), d.to.x - d.from.x) +
      (k < 0.45 ? 0 : Math.PI);
    d.mesh.rotation.z = k < 0.45 ? -0.55 * out : 0.3;
    if (d.t >= 1) { scene.remove(d.mesh); dives.splice(i, 1); }
  }
  // mist-hidden fish show as breathing ripples only
  if (current && mistThickNow(current.state) && mode === 'playing') {
    hiddenRippleTimer -= dt;
    if (hiddenRippleTimer <= 0) {
      hiddenRippleTimer = 0.85;
      for (const f of mistHiddenFish(current.state.fish, current.state.heron))
        rippleAt(worldOf(current.marsh, f.x, f.y));
    }
  }
  if (seedBird) {
    const { bird, head } = seedBird.userData;
    bird.position.y = 1.62 + Math.sin(t * 2.1) * 0.012;
    head.rotation.z = Math.sin(t * 0.7) * 0.16;
    head.rotation.y = Math.sin(t * 0.43) * 0.3;
  }
  for (const sheet of seedMist) {
    sheet.position.x = sheet.userData.baseX +
      Math.sin(t * 0.16 + sheet.userData.phase) * 0.55;
    sheet.lookAt(camera.position.x, sheet.position.y, camera.position.z);
    if (current && current.marsh.systems.includes('mist')) {
      const thick = mistThickNow(current.state);
      const wantO = thick ? 1.0 : 0.45;
      const wantS = thick ? 1.3 : 1.0;
      sheet.material.opacity += (wantO - sheet.material.opacity) * Math.min(1, dt * 2.2);
      const cs = sheet.scale.x + (wantS - sheet.scale.x) * Math.min(1, dt * 2.2);
      sheet.scale.set(cs, cs, 1);
    }
  }
  // mist drift + motes
  for (const sheet of mistSheets) {
    sheet.position.x += sheet.userData.speed * dt;
    if (sheet.position.x > 20) sheet.position.x = -20;
    sheet.lookAt(camera.position.x, sheet.position.y, camera.position.z);
  }
  for (let i = 0; i < MOTES; i++) {
    const s = moteSeed[i];
    motePos[i * 3] = s.x + Math.sin(t * 0.24 + s.p) * 0.8;
    motePos[i * 3 + 1] = s.y + Math.sin(t * 0.5 + s.p * 2) * 0.3;
    motePos[i * 3 + 2] = s.z + Math.cos(t * 0.19 + s.p) * 0.8;
  }
  moteGeo.attributes.position.needsUpdate = true;
  for (const bird of dawnBirds) {
    const u = bird.userData;
    bird.position.set(((t * u.speed + u.off) % 52) - 26, u.y + Math.sin(t * 0.8 + u.phase) * 0.35, u.z);
    const flap = Math.sin(t * 6.2 + u.phase) * 0.55;
    for (const wing of bird.children)
      wing.rotation.x = wing.userData.side * flap;
  }
  if (backdrop.userData.outerTex) {
    backdrop.userData.outerTex.offset.x = (t * 0.006) % 1;
    backdrop.userData.outerTex.offset.y = Math.sin(t * 0.05) * 0.01;
  }
  // thick mist closes the fog in around the board
  const misty = current && mistThickNow(current.state) && mode === 'playing';
  const wantNear = misty ? 13 : 30;
  const wantFar = misty ? 34 : 66;
  scene.fog.near += (wantNear - scene.fog.near) * Math.min(1, dt * 1.6);
  scene.fog.far += (wantFar - scene.fog.far) * Math.min(1, dt * 1.6);

  renderer.render(scene, camera);
}

// ---- boot + test hook ----
renderMenu();
startBackdropMarsh();
mode = 'menu';
const levelParam = parseInt(params.get('level') || '', 10);
if (levelParam >= 1 && levelParam <= SHIPPED) startMarsh(levelParam);
else if (UNLOCK) banner('Logbook open — all twelve marshes entered; current, kingfisher and mist awake.', 2200);
animate();

window.__heron = {
  version: VERSION,
  mode: () => mode,
  settings: () => ({ ...settings }),
  state: () => current ? {
    marsh: current.marsh.id,
    roman: current.marsh.roman,
    status: current.state.status,
    rank: current.state.rank,
    par: current.par,
    budget: current.state.budget,
    spent: current.state.spent,
    moves: current.state.moves,
    caught: current.state.caught,
    lost: current.state.lost,
    totalFish: current.state.totalFish,
    quota: current.state.systems.has('kingfisher') ? current.state.quota : null,
    mistThick: mistThickNow(current.state),
    hidden: mistThickNow(current.state)
      ? mistHiddenFish(current.state.fish, current.state.heron) : [],
    countdowns: countdowns(current.state),
    fish: current.state.fish.map((f) => ({ x: f.x, y: f.y })),
    heron: { ...current.state.heron },
    systems: [...current.state.systems],
  } : null,
  legal: () => current && mode === 'playing'
    ? legalMoves(current.state).map((m) => ({ x: m.x, y: m.y, cost: m.cost }))
    : [],
  start: (id) => startMarsh(id),
  startLevel: (id) => startMarsh(id),
  stepTo: (x, y) => tryStep(x, y),
  menu: () => toMenu(),
};
