import * as THREE from 'three';

/* ==========================================================================
   0. Small utilities
   ========================================================================== */
const isMobile = window.innerWidth < 760 || /Mobi|Android/i.test(navigator.userAgent);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeInOutCubic = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const wait = ms => new Promise(r => setTimeout(r, ms));
const nextFrame = () => new Promise(r => requestAnimationFrame(r));
const rand = (a, b) => a + Math.random() * (b - a);

/* ==========================================================================
   1. Renderer / scene / camera
   ========================================================================== */
const canvas = document.getElementById('scene');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
} catch (e) {
  document.getElementById('webglFallback').classList.remove('hidden');
  throw e;
}
renderer.setPixelRatio(clamp(window.devicePixelRatio || 1, 1, isMobile ? 2 : 2.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0x06060a, 1);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x06060a, 0.012);

const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.1, 800);
camera.position.set(0, 0, 6);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(clamp(window.devicePixelRatio || 1, 1, isMobile ? 2 : 2.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* ambient + a single warm key light that scenes can retint */
scene.add(new THREE.AmbientLight(0x2a1f2e, 1.1));
const keyLight = new THREE.PointLight(0xe3b8a0, 2.2, 60, 2);
keyLight.position.set(4, 6, 8);
scene.add(keyLight);

/* ==========================================================================
   2. Shared glow-point shader (soft round sprites, per-vertex size + twinkle)
   ========================================================================== */
const glowVert = `
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uFade;
  varying vec3 vColor;
  varying float vAlpha;
  void main(){
    vColor = color;
    float tw = 0.6 + 0.4 * sin(uTime * 1.6 + aPhase);
    vAlpha = tw * uFade;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPixelRatio * (300.0 / -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
  }
`;
const glowFrag = `
  varying vec3 vColor;
  varying float vAlpha;
  void main(){
    float d = length(gl_PointCoord - vec2(0.5));
    float a = smoothstep(0.5, 0.0, d);
    if (a < 0.02) discard;
    gl_FragColor = vec4(vColor, a * vAlpha);
  }
`;

function makePointCloud(count, { baseColor = new THREE.Color(0xffffff), sizeRange = [1.2, 2.6] } = {}) {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = baseColor.r; colors[i * 3 + 1] = baseColor.g; colors[i * 3 + 2] = baseColor.b;
    sizes[i] = rand(sizeRange[0], sizeRange[1]);
    phases[i] = rand(0, Math.PI * 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  const mat = new THREE.ShaderMaterial({
    vertexShader: glowVert,
    fragmentShader: glowFrag,
    uniforms: { uTime: { value: 0 }, uPixelRatio: { value: renderer.getPixelRatio() }, uFade: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return points;
}

/* ==========================================================================
   3. Shape generators
   ========================================================================== */
function heartPoints(count, scale, center = [0, 0, 0], depth = 1.2) {
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const t = rand(0, Math.PI * 2);
    const r = Math.sqrt(rand(0.55, 1)); // biases toward the outline while filling the body
    let x = 16 * Math.pow(Math.sin(t), 3);
    let y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    x *= r; y *= r;
    x /= 16; y /= 16;
    arr[i * 3] = center[0] + x * scale + rand(-0.03, 0.03) * scale;
    arr[i * 3 + 1] = center[1] + y * scale + rand(-0.03, 0.03) * scale;
    arr[i * 3 + 2] = center[2] + rand(-depth, depth);
  }
  return arr;
}

function sphereShellPoints(count, radius, center = [0, 0, 0]) {
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const u = Math.random(), v = Math.random();
    const theta = 2 * Math.PI * u, phi = Math.acos(2 * v - 1);
    const rr = radius * rand(0.35, 1);
    arr[i * 3] = center[0] + rr * Math.sin(phi) * Math.cos(theta);
    arr[i * 3 + 1] = center[1] + rr * Math.sin(phi) * Math.sin(theta);
    arr[i * 3 + 2] = center[2] + rr * Math.cos(phi);
  }
  return arr;
}

function fillColor(array, count, color) {
  for (let i = 0; i < count; i++) { array[i * 3] = color.r; array[i * 3 + 1] = color.g; array[i * 3 + 2] = color.b; }
  return array;
}

/* ==========================================================================
   4. Morphing cloud controller — smoothly interpolates a point cloud
      between arbitrary target shapes/colors, with gentle organic drift
   ========================================================================== */
class MorphCloud {
  constructor(count, opts) {
    this.count = count;
    this.points = makePointCloud(count, opts);
    this.pos = this.points.geometry.attributes.position.array;
    this.col = this.points.geometry.attributes.color.array;
    this.drift = new Float32Array(count).map(() => rand(0, Math.PI * 2));
    this.from = { pos: this.pos.slice(), col: this.col.slice() };
    this.to = { pos: this.pos.slice(), col: this.col.slice() };
    this.t0 = 0; this.dur = 1; this.morphing = false;
  }
  morphTo(targetPos, targetColor, duration = 2000) {
    this.from.pos.set(this.pos); this.from.col.set(this.col);
    this.to.pos.set(targetPos);
    this.to.col.set(targetColor);
    this.t0 = performance.now(); this.dur = duration; this.morphing = true;
    return wait(duration);
  }
  fade(target, duration = 1500) {
    const u = this.points.material.uniforms.uFade;
    const start = u.value, t0 = performance.now();
    const step = () => {
      const t = clamp((performance.now() - t0) / duration, 0, 1);
      u.value = lerp(start, target, easeInOutCubic(t));
      if (t < 1) requestAnimationFrame(step);
    };
    step();
    return wait(duration);
  }
  update(time) {
    this.points.material.uniforms.uTime.value = time;
    if (this.morphing) {
      const t = clamp((performance.now() - this.t0) / this.dur, 0, 1);
      const e = easeInOutCubic(t);
      for (let i = 0; i < this.count; i++) {
        const i3 = i * 3;
        const wob = Math.sin(time * 0.4 + this.drift[i]) * 0.04;
        this.pos[i3] = lerp(this.from.pos[i3], this.to.pos[i3], e) + wob;
        this.pos[i3 + 1] = lerp(this.from.pos[i3 + 1], this.to.pos[i3 + 1], e) + wob * 0.8;
        this.pos[i3 + 2] = lerp(this.from.pos[i3 + 2], this.to.pos[i3 + 2], e);
        this.col[i3] = lerp(this.from.col[i3], this.to.col[i3], e);
        this.col[i3 + 1] = lerp(this.from.col[i3 + 1], this.to.col[i3 + 1], e);
        this.col[i3 + 2] = lerp(this.from.col[i3 + 2], this.to.col[i3 + 2], e);
      }
      this.points.geometry.attributes.position.needsUpdate = true;
      this.points.geometry.attributes.color.needsUpdate = true;
      if (t >= 1) this.morphing = false;
    } else {
      for (let i = 0; i < this.count; i++) {
        const i3 = i * 3;
        this.pos[i3] += Math.sin(time * 0.4 + this.drift[i]) * 0.0006;
        this.pos[i3 + 1] += Math.cos(time * 0.35 + this.drift[i]) * 0.0006;
      }
      this.points.geometry.attributes.position.needsUpdate = true;
    }
  }
}

/* Distant ambient starfield — always present, gives the whole piece depth */
const STAR_COUNT = isMobile ? 1100 : 2200;
const starPositions = sphereShellPoints(STAR_COUNT, 140);
const starColorsArr = new Float32Array(STAR_COUNT * 3);
const starColorA = new THREE.Color(0xbfd3ff), starColorB = new THREE.Color(0xfff2e2);
for (let i = 0; i < STAR_COUNT; i++) {
  const c = starColorA.clone().lerp(starColorB, Math.random());
  starColorsArr[i * 3] = c.r; starColorsArr[i * 3 + 1] = c.g; starColorsArr[i * 3 + 2] = c.b;
}
const starfield = makePointCloud(STAR_COUNT, { sizeRange: [0.7, 1.8] });
starfield.geometry.attributes.position.array.set(starPositions);
starfield.geometry.attributes.color.array.set(starColorsArr);
scene.add(starfield);

/* The lead performer: a morphing cloud used for the heart / galaxy beats */
const STORY_COUNT = isMobile ? 1200 : 2400;
const storyCloud = new MorphCloud(STORY_COUNT, { sizeRange: [1.6, 3.4] });
scene.add(storyCloud.points);

/* ==========================================================================
   5. Butterflies — instanced low-poly wings that flutter and can be steered
   ========================================================================== */
function makeButterflyGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.55, 0.5, 0.05, 0.62);
  shape.quadraticCurveTo(-0.05, 0.35, 0, 0);
  const geo = new THREE.ShapeGeometry(shape, 6);
  return geo;
}
const BFLY_COUNT = isMobile ? 14 : 26;
const bflyGeo = makeButterflyGeometry();
const bflyMat = new THREE.MeshBasicMaterial({ color: 0xe89bb0, side: THREE.DoubleSide, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
const wingL = new THREE.InstancedMesh(bflyGeo, bflyMat, BFLY_COUNT);
const wingR = new THREE.InstancedMesh(bflyGeo, bflyMat.clone(), BFLY_COUNT);
wingR.material.opacity = 0;
scene.add(wingL, wingR);

const bflyState = Array.from({ length: BFLY_COUNT }, () => ({
  center: new THREE.Vector3(rand(-6, 6), rand(-3, 3), rand(-6, 2)),
  radius: rand(0.6, 2.2), speed: rand(0.3, 0.8), phase: rand(0, Math.PI * 2),
  flap: rand(6, 10), target: null
}));
const dummy = new THREE.Object3D();

function updateButterflies(time, gatherPoint = null, gatherStrength = 0) {
  for (let i = 0; i < BFLY_COUNT; i++) {
    const s = bflyState[i];
    let x = s.center.x + Math.sin(time * s.speed + s.phase) * s.radius;
    let y = s.center.y + Math.sin(time * s.speed * 1.7 + s.phase) * s.radius * 0.5;
    let z = s.center.z + Math.cos(time * s.speed + s.phase) * s.radius;
    if (gatherPoint) {
      x = lerp(x, gatherPoint[i * 3], gatherStrength);
      y = lerp(y, gatherPoint[i * 3 + 1], gatherStrength);
      z = lerp(z, gatherPoint[i * 3 + 2], gatherStrength);
    }
    const flap = Math.abs(Math.sin(time * s.flap)) * 0.9 + 0.15;
    const heading = Math.atan2(Math.cos(time * s.speed + s.phase), -Math.sin(time * s.speed + s.phase));

    dummy.position.set(x, y, z);
    dummy.rotation.set(0, heading, 0);
    dummy.scale.set(flap, 1, 1);
    dummy.updateMatrix();
    wingL.setMatrixAt(i, dummy.matrix);

    dummy.rotation.set(0, heading + Math.PI, 0);
    dummy.updateMatrix();
    wingR.setMatrixAt(i, dummy.matrix);
  }
  wingL.instanceMatrix.needsUpdate = true;
  wingR.instanceMatrix.needsUpdate = true;
}
async function fadeButterflies(target, duration = 1200) {
  const start = wingL.material.opacity, t0 = performance.now();
  return new Promise(resolve => {
    const step = () => {
      const t = clamp((performance.now() - t0) / duration, 0, 1);
      const v = lerp(start, target, easeInOutCubic(t));
      wingL.material.opacity = v; wingR.material.opacity = v;
      if (t < 1) requestAnimationFrame(step); else resolve();
    };
    step();
  });
}

/* ==========================================================================
   6. Garden (Scene 3) — ground, path, trees, bench, fireflies
   ========================================================================== */
const GARDEN_X = 700;
const gardenGroup = new THREE.Group();
gardenGroup.position.set(GARDEN_X, 0, 0);
scene.add(gardenGroup);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(60, 140, 1, 1),
  new THREE.MeshStandardMaterial({ color: 0x0a1410, roughness: 1, metalness: 0 })
);
ground.rotation.x = -Math.PI / 2;
ground.position.set(0, -1.6, -30);
gardenGroup.add(ground);

const path = new THREE.Mesh(
  new THREE.PlaneGeometry(2.2, 120),
  new THREE.MeshStandardMaterial({ color: 0xd9b46a, emissive: 0x6a4a2c, emissiveIntensity: 0.35, roughness: 0.6, transparent: true, opacity: 0.35 })
);
path.rotation.x = -Math.PI / 2;
path.position.set(0, -1.58, -30);
gardenGroup.add(path);

function createTree(x, z, s = 1) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * s, 0.18 * s, 2.4 * s, 6), new THREE.MeshStandardMaterial({ color: 0x1b120d, roughness: 1 }));
  trunk.position.y = 0.6 * s;
  g.add(trunk);
  for (let i = 0; i < 3; i++) {
    const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(0.85 * s - i * 0.12, 0), new THREE.MeshStandardMaterial({ color: 0x0e1f16, roughness: 0.9, emissive: 0x0b1a10, emissiveIntensity: 0.4 }));
    blob.position.set(rand(-0.3, 0.3) * s, (1.9 + i * 0.55) * s, rand(-0.3, 0.3) * s);
    g.add(blob);
  }
  g.position.set(x, -1.6, z);
  g.userData.sway = rand(0, Math.PI * 2);
  return g;
}
const trees = [];
for (let i = 0; i < (isMobile ? 6 : 10); i++) {
  const z = -8 - i * 9 + rand(-2, 2);
  const side = i % 2 === 0 ? -1 : 1;
  const t = createTree(side * rand(3.5, 7), z, rand(0.8, 1.3));
  trees.push(t); gardenGroup.add(t);
}

const bench = new THREE.Group();
const seatMat = new THREE.MeshStandardMaterial({ color: 0x241a14, roughness: 0.5, emissive: 0xd9b46a, emissiveIntensity: 0.12 });
const seat = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 0.5), seatMat);
seat.position.set(0, -1.1, -70);
const back = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 0.08), seatMat);
back.position.set(0, -0.75, -70.25);
bench.add(seat, back);
gardenGroup.add(bench);
gardenGroup.add(createTree(0, -73, 1.6));

const FIREFLY_COUNT = isMobile ? 40 : 80;
const fireflyColor = new THREE.Color(0xffe3a0);
const fireflies = makePointCloud(FIREFLY_COUNT, { sizeRange: [1, 2.2] });
{
  const pos = fireflies.geometry.attributes.position.array;
  const col = fireflies.geometry.attributes.color.array;
  for (let i = 0; i < FIREFLY_COUNT; i++) {
    pos[i * 3] = rand(-6, 6); pos[i * 3 + 1] = rand(-1.3, 1.6); pos[i * 3 + 2] = rand(-4, -70);
    col[i * 3] = fireflyColor.r; col[i * 3 + 1] = fireflyColor.g; col[i * 3 + 2] = fireflyColor.b;
  }
  fireflies.geometry.attributes.position.needsUpdate = true;
  fireflies.geometry.attributes.color.needsUpdate = true;
}
gardenGroup.add(fireflies);
fireflies.material.uniforms.uFade.value = 0;

/* ==========================================================================
   7. Rose bloom (Scene 4)
   ========================================================================== */
const ROSE_X = 1400;
const roseGroup = new THREE.Group();
roseGroup.position.set(ROSE_X, 0, 0);
scene.add(roseGroup);

function petalShape() {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.5, 0.25, 0.45, 0.9, 0, 1.15);
  s.bezierCurveTo(-0.45, 0.9, -0.5, 0.25, 0, 0);
  return s;
}
function makeRose(scaleMul = 1, colorHex = 0xc9536a) {
  const g = new THREE.Group();
  const petalGeo = new THREE.ShapeGeometry(petalShape(), 8);
  const rings = [
    { n: 5, r: 0.05, tilt: -1.35, y: 0.05, size: 0.35 },
    { n: 6, r: 0.1, tilt: -0.75, y: 0.12, size: 0.55 },
    { n: 7, r: 0.16, tilt: -0.28, y: 0.18, size: 0.78 },
  ];
  const petals = [];
  rings.forEach((ring, ri) => {
    for (let i = 0; i < ring.n; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: colorHex, roughness: 0.45, metalness: 0.05, side: THREE.DoubleSide,
        emissive: colorHex, emissiveIntensity: 0.18
      });
      const p = new THREE.Mesh(petalGeo, mat);
      const a = (i / ring.n) * Math.PI * 2 + ri * 0.4;
      p.position.set(Math.cos(a) * ring.r, ring.y, Math.sin(a) * ring.r);
      p.rotation.y = -a;
      p.rotation.x = -1.5; // closed
      p.scale.setScalar(0.001);
      g.add(p);
      petals.push({ mesh: p, restX: ring.tilt, restScale: ring.size, delay: ri * 260 + i * 40 });
    }
  });
  const bud = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), new THREE.MeshStandardMaterial({ color: 0x7a2436, roughness: 0.5 }));
  bud.position.y = 0.1;
  g.add(bud);

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 1.6, 6), new THREE.MeshStandardMaterial({ color: 0x1c2b18, roughness: 0.8 }));
  stem.position.y = -0.8;
  g.add(stem);

  g.scale.setScalar(scaleMul);
  g.userData.petals = petals;
  return g;
}
const mainRose = makeRose(1.6, 0xc9536a);
mainRose.position.set(0, 0, 0);
roseGroup.add(mainRose);

const sideRoses = [];
const rosePositions = [[-1.6, -0.3, -1.2], [1.7, -0.35, -0.8], [-1.1, -0.25, 1.4], [1.3, -0.2, 1.1]];
rosePositions.forEach((p, i) => {
  const r = makeRose(0.85, i % 2 === 0 ? 0xd98a94 : 0xc9536a);
  r.position.set(...p);
  r.rotation.y = rand(0, Math.PI * 2);
  roseGroup.add(r);
  sideRoses.push(r);
});

function bloomRose(rose, duration = 2600) {
  const t0 = performance.now();
  const petals = rose.userData.petals;
  return new Promise(resolve => {
    const step = () => {
      const el = performance.now() - t0;
      let allDone = true;
      petals.forEach(pt => {
        const t = clamp((el - pt.delay) / 1200, 0, 1);
        if (t < 1) allDone = false;
        const e = easeInOutCubic(t);
        pt.mesh.rotation.x = lerp(-1.5, pt.restX, e);
        pt.mesh.scale.setScalar(lerp(0.001, pt.restScale, e));
      });
      if (!allDone && el < duration + 800) requestAnimationFrame(step); else resolve();
    };
    step();
  });
}

/* soft upward drifting petals-of-light while the rose blooms */
const ROSE_SPARKLE = isMobile ? 60 : 130;
const roseSparkle = makePointCloud(ROSE_SPARKLE, { sizeRange: [0.8, 1.8] });
{
  const pos = roseSparkle.geometry.attributes.position.array;
  const col = roseSparkle.geometry.attributes.color.array;
  const c = new THREE.Color(0xf0b8b0);
  for (let i = 0; i < ROSE_SPARKLE; i++) {
    pos[i * 3] = rand(-2.5, 2.5); pos[i * 3 + 1] = rand(-1, 2); pos[i * 3 + 2] = rand(-2.5, 2.5);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  roseSparkle.geometry.attributes.position.needsUpdate = true;
  roseSparkle.geometry.attributes.color.needsUpdate = true;
}
roseGroup.add(roseSparkle);
roseSparkle.material.uniforms.uFade.value = 0;

/* ==========================================================================
   8. Gift box (Scene 5)
   ========================================================================== */
const GIFT_X = 2100;
const giftGroup = new THREE.Group();
giftGroup.position.set(GIFT_X, 0, 0);
scene.add(giftGroup);

const boxMat = new THREE.MeshStandardMaterial({ color: 0x241522, roughness: 0.35, metalness: 0.55, emissive: 0x3a2030, emissiveIntensity: 0.3 });
const ribbonMat = new THREE.MeshStandardMaterial({ color: 0xd9b46a, roughness: 0.3, metalness: 0.7, emissive: 0xd9b46a, emissiveIntensity: 0.35 });

const boxBase = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.9, 1.6), boxMat);
boxBase.position.y = -0.45;
giftGroup.add(boxBase);

const ribbonV = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.92, 1.62), ribbonMat);
ribbonV.position.y = -0.44;
const ribbonH = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.92, 0.18), ribbonMat);
ribbonH.position.y = -0.44;
giftGroup.add(ribbonV, ribbonH);

const lidPivot = new THREE.Object3D();
lidPivot.position.set(0, 0.02, -0.8);
giftGroup.add(lidPivot);
const lid = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.3, 1.7), boxMat);
lid.position.set(0, 0.15, 0.85);
lidPivot.add(lid);
const lidRibbonV = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.32, 1.72), ribbonMat);
lidRibbonV.position.copy(lid.position);
lidPivot.add(lidRibbonV);
const bow = new THREE.Mesh(new THREE.TorusKnotGeometry(0.14, 0.05, 40, 8, 2, 3), ribbonMat);
bow.position.set(0, 0.35, 0.85);
lidPivot.add(bow);

const giftLight = new THREE.PointLight(0xffdca8, 0, 8, 2);
giftLight.position.set(0, 0.2, 0);
giftGroup.add(giftLight);

function openGiftBox(duration = 1500) {
  const t0 = performance.now();
  return new Promise(resolve => {
    const step = () => {
      const t = clamp((performance.now() - t0) / duration, 0, 1);
      const e = easeInOutCubic(t);
      lidPivot.rotation.x = lerp(0, -2.1, e);
      giftLight.intensity = lerp(0, 3.2, e);
      if (t < 1) requestAnimationFrame(step); else resolve();
    };
    step();
  });
}

/* one-shot heart-shaped burst of light when the gift opens */
class Burst {
  constructor(count) {
    this.count = count;
    this.cloud = makePointCloud(count, { sizeRange: [1.4, 2.6] });
    this.cloud.material.uniforms.uFade.value = 1;
    this.vel = new Float32Array(count * 3);
    this.born = 0; this.life = 2400; this.active = false;
  }
  fire(origin, color) {
    const pos = this.cloud.geometry.attributes.position.array;
    const col = this.cloud.geometry.attributes.color.array;
    for (let i = 0; i < this.count; i++) {
      pos[i * 3] = origin[0]; pos[i * 3 + 1] = origin[1]; pos[i * 3 + 2] = origin[2];
      const a = rand(0, Math.PI * 2), s = rand(0.6, 2.2);
      this.vel[i * 3] = Math.cos(a) * s * 0.5;
      this.vel[i * 3 + 1] = rand(1.2, 2.6);
      this.vel[i * 3 + 2] = Math.sin(a) * s * 0.5;
      col[i * 3] = color.r; col[i * 3 + 1] = color.g; col[i * 3 + 2] = color.b;
    }
    this.cloud.geometry.attributes.position.needsUpdate = true;
    this.cloud.geometry.attributes.color.needsUpdate = true;
    this.born = performance.now(); this.active = true;
  }
  update(dt) {
    if (!this.active) return;
    const pos = this.cloud.geometry.attributes.position.array;
    for (let i = 0; i < this.count; i++) {
      pos[i * 3] += this.vel[i * 3] * dt;
      pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.vel[i * 3 + 1] -= dt * 1.4;
      pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
    }
    this.cloud.geometry.attributes.position.needsUpdate = true;
    const age = performance.now() - this.born;
    this.cloud.material.uniforms.uFade.value = clamp(1 - age / this.life, 0, 1);
    if (age > this.life) this.active = false;
  }
}
const giftBurst = new Burst(isMobile ? 90 : 160);
giftGroup.add(giftBurst.cloud);

/* ==========================================================================
   9. Camera choreography
   ========================================================================== */
const camState = { active: false };
function tweenCamera(toPos, toLook, duration = 3000) {
  return new Promise(resolve => {
    camState.fromPos = camera.position.clone();
    camState.toPos = new THREE.Vector3(...toPos);
    camState.fromLook = camState.currentLook ? camState.currentLook.clone() : new THREE.Vector3(0, 0, -1);
    camState.toLook = new THREE.Vector3(...toLook);
    camState.t0 = performance.now(); camState.dur = duration; camState.active = true; camState.resolve = resolve;
  });
}
function snapCamera(pos, look) {
  camera.position.set(...pos);
  camState.currentLook = new THREE.Vector3(...look);
  camera.lookAt(camState.currentLook);
}

let orbit = null; // { center, radius, height, speed }
function startOrbit(center, radius, height, speed) { orbit = { center: new THREE.Vector3(...center), radius, height, speed, t: 0 }; }
function stopOrbit() { orbit = null; }

/* gentle mouse / touch parallax layered on top of everything */
const pointer = { x: 0, y: 0 };
window.addEventListener('pointermove', e => {
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
});
window.addEventListener('touchmove', e => {
  if (!e.touches[0]) return;
  pointer.x = (e.touches[0].clientX / window.innerWidth) * 2 - 1;
  pointer.y = (e.touches[0].clientY / window.innerHeight) * 2 - 1;
}, { passive: true });

/* ==========================================================================
   10. Hard-cut helper for jumping between distant "locations"
   ========================================================================== */
const fadeOverlay = document.getElementById('fadeOverlay');
async function cutTo(fn) {
  fadeOverlay.classList.add('show');
  await wait(1000);
  fn();
  await wait(250);
  fadeOverlay.classList.remove('show');
  await wait(1000);
}

/* ==========================================================================
   11. Captions
   ========================================================================== */
const lineA = document.querySelector('.line-a');
async function beat(text, hold = 2600) {
  lineA.textContent = text;
  await nextFrame();
  lineA.classList.add('show');
  await wait(hold);
  lineA.classList.remove('show');
  await wait(900);
}

/* Glass card lines (Scene 6) */
const card = document.getElementById('card');
const cardLine = card.querySelector('.card-line');
async function cardBeat(text, hold = 2400) {
  cardLine.textContent = text;
  card.classList.remove('visible');
  await wait(50);
  card.classList.add('visible');
  await wait(hold);
  card.classList.remove('visible');
  await wait(700);
}

/* butterfly "gather into a shape" state — declared before the render loop uses it */
let bflyGather = null, bflyGatherStrength = 0;

/* ==========================================================================
   12. Main render loop
   ========================================================================== */
const clock = new THREE.Clock();
function renderLoop() {
  requestAnimationFrame(renderLoop);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  starfield.material.uniforms.uTime.value = t;
  starfield.rotation.y += dt * 0.006;
  storyCloud.update(t);
  fireflies.material.uniforms.uTime.value = t;
  roseSparkle.material.uniforms.uTime.value = t;
  giftBurst.cloud.material.uniforms.uTime.value = t;
  giftBurst.update(dt);
  updateButterflies(t, bflyGather, bflyGatherStrength);

  trees.forEach(tr => { tr.rotation.z = Math.sin(t * 0.5 + tr.userData.sway) * 0.02; });
  {
    const pos = fireflies.geometry.attributes.position.array;
    for (let i = 0; i < FIREFLY_COUNT; i++) {
      pos[i * 3] += Math.sin(t * 0.6 + i) * 0.003;
      pos[i * 3 + 1] += Math.cos(t * 0.8 + i * 1.3) * 0.002;
    }
    fireflies.geometry.attributes.position.needsUpdate = true;
  }

  // camera tween
  if (camState.active) {
    const tt = clamp((performance.now() - camState.t0) / camState.dur, 0, 1);
    const e = easeInOutCubic(tt);
    const p = camState.fromPos.clone().lerp(camState.toPos, e);
    const l = camState.fromLook.clone().lerp(camState.toLook, e);
    camState.currentLook = l;
    camera.position.copy(p);
    camera.lookAt(l);
    if (tt >= 1) { camState.active = false; camState.resolve && camState.resolve(); }
  } else if (orbit) {
    orbit.t += dt * orbit.speed;
    const p = new THREE.Vector3(
      orbit.center.x + Math.sin(orbit.t) * orbit.radius,
      orbit.center.y + orbit.height,
      orbit.center.z + Math.cos(orbit.t) * orbit.radius
    );
    camera.position.copy(p);
    camState.currentLook = orbit.center.clone();
    camera.lookAt(orbit.center);
  }

  // parallax offset (applied visually without disturbing the tween state)
  const px = pointer.x * 0.25, py = -pointer.y * 0.15;
  camera.position.x += px * 0.15;
  camera.position.y += py * 0.15;
  if (camState.currentLook) camera.lookAt(camState.currentLook.clone().add(new THREE.Vector3(px * 0.3, py * 0.3, 0)));

  keyLight.position.set(camera.position.x + 4, camera.position.y + 5, camera.position.z + 6);

  renderer.render(scene, camera);
}
renderLoop();

/* ==========================================================================
   13. THE STORY — the full cinematic timeline
   ========================================================================== */
async function runStory() {
  // --- Prologue: darkness, then stars ---
  snapCamera([0, 0, 6], [0, 0, 0]);
  starfield.material.uniforms.uFade.value = 0;
  storyCloud.points.material.uniforms.uFade.value = 0;
  await fadeUniform(starfield, 1, 3200);
  await beat('Some stories are written in books...', 2600);
  await beat('...and some are written in our hearts.', 3000);

  // --- Scene 1: the galaxy & the heart in the distance ---
  const heartFar = heartPoints(STORY_COUNT, 5, [0, 0.3, -34], 0.9);
  const heartColorFar = fillColor(new Float32Array(STORY_COUNT * 3), STORY_COUNT, new THREE.Color(0xd9788c));
  storyCloud.points.material.uniforms.uFade.value = 0.9;
  storyCloud.morphTo(heartFar, heartColorFar, 100);
  storyCloud.fade(1, 2500);
  const camMove = tweenCamera([0, 0.6, -20], [0, 0.3, -34], 9000);
  await wait(600);
  await beat('Out of all the stars in this universe...', 2600);
  await beat('...somehow, I found you.', 2800);
  await camMove;
  await fadeUniform(starfield, 0.35, 1500);

  // --- Scene 2: heart -> butterflies -> heart ---
  await storyCloud.fade(0, 1200);
  bflyState.forEach(s => { s.center.set(rand(-3, 3), rand(-1.5, 1.5), -30 + rand(-2, 2)); });
  await fadeButterflies(0.95, 1200);
  await wait(3200);
  const gatherHeart = heartPoints(BFLY_COUNT, 3.4, [0, 0.2, -28], 0.4);
  bflyGather = gatherHeart; bflyGatherStrength = 0;
  await tweenValue(v => bflyGatherStrength = v, 0, 1, 2600);
  await beat("You're my favorite part of this world.", 3200);
  await fadeButterflies(0, 1000);
  bflyGather = null;

  // --- Scene 3: the garden ---
  await cutTo(() => {
    snapCamera([GARDEN_X, 0.2, 22], [GARDEN_X, -0.6, 10]);
  });
  await fadeUniform(fireflies, 1, 2000);
  const gardenMove = tweenCamera([GARDEN_X, 0.15, -60], [GARDEN_X, -0.9, -74], 11000);
  await wait(1200);
  await beat('If I could choose one place to be...', 2600);
  await beat("I'd choose anywhere with you.", 3000);
  await gardenMove;
  await wait(1000);

  // --- Scene 4: the rose ---
  await cutTo(() => {
    snapCamera([ROSE_X, 0.6, 3.4], [ROSE_X, 0.1, 0]);
    fadeUniform(fireflies, 0, 800);
  });
  await fadeUniform(roseSparkle, 1, 1500);
  bloomRose(mainRose, 2600);
  await wait(2200);
  await Promise.all(sideRoses.map((r, i) => wait(i * 300).then(() => bloomRose(r, 2000))));
  await beat('Some people make ordinary moments...', 2600);
  await beat('...feel extraordinary.', 2800);
  await fadeUniform(roseSparkle, 0, 1200);

  // --- Scene 5: the gift ---
  await cutTo(() => {
    snapCamera([GIFT_X, 0.3, 3.2], [GIFT_X, -0.2, 0]);
  });
  const openBtn = document.getElementById('openGiftBtn');
  openBtn.classList.remove('hidden');
  await nextFrame();
  openBtn.classList.add('visible');
  await new Promise(resolve => { openBtn.addEventListener('click', resolve, { once: true }); });
  openBtn.classList.remove('visible');
  openBtn.style.pointerEvents = 'none';
  await wait(300);
  const zoom = tweenCamera([GIFT_X, 0.5, 1.6], [GIFT_X, 0.1, 0], 1800);
  await openGiftBox(1500);
  giftBurst.fire([0, 0.2, 0], new THREE.Color(0xffd9a0)); // local to giftGroup, not world space
  await zoom;
  await wait(1800);

  // --- Scene 6: the love message ---
  await cutTo(() => {
    snapCamera([0, 0, 5], [0, 0, 0]);
    fadeUniform(starfield, 0.5, 1500);
  });
  card.classList.remove('hidden');
  await cardBeat('To the most special person in my life...', 2600);
  await cardBeat('I hope you will be  part of my story', 2800);
  await cardBeat('You make my ordinary days feel a little more beautiful.', 3200);
  await cardBeat('And if I had to choose again...', 2200);
  await cardBeat('I would still choose you.', 3200);
  card.classList.add('hidden');

  // --- Scene 7: the final heart ---
  const bigHeart = heartPoints(STORY_COUNT, 9, [0, 0, -6], 1.4);
  const goldColor = fillColor(new Float32Array(STORY_COUNT * 3), STORY_COUNT, new THREE.Color(0xd9b46a));
  await cutTo(() => { snapCamera([0, 1.2, 9], [0, 0, -6]); }); // land exactly where the orbit begins, so it starts with no jump
  storyCloud.points.material.uniforms.uFade.value = 0.05;
  storyCloud.morphTo(bigHeart, goldColor, 3200);
  storyCloud.fade(1, 3000);
  fadeButterflies(0.5, 2000);
  bflyState.forEach(s => { s.center.set(rand(-10, 10), rand(-6, 6), -6 + rand(-8, 8)); s.radius = rand(2, 5); });
  startOrbit([0, 0, -6], 15, 1.2, 0.06);
  await wait(2600);
  await beat('MISS YOU MAYA', 3000);
  await beat('Always.', 3400);
  await wait(4000);
  stopOrbit();

  // --- Final screen ---
  await fadeButterflies(0, 1500);
  await storyCloud.fade(0.15, 2500);
  snapCamera([0, 0, 6], [0, 0, -3]);
  await fadeUniform(starfield, 0.5, 2000);
  await beat('I am waiting for you', 3200);
  await beat('Thanky maya 😘', 3000);
  await beat('😌😌', 3000);
  const fh = document.getElementById('finalHeart');
  fh.classList.remove('hidden');
  await nextFrame();
  fh.classList.add('visible');
}

function fadeUniform(mesh, target, duration) {
  const u = mesh.material.uniforms.uFade;
  const start = u.value, t0 = performance.now();
  return new Promise(resolve => {
    const step = () => {
      const t = clamp((performance.now() - t0) / duration, 0, 1);
      u.value = lerp(start, target, easeInOutCubic(t));
      if (t < 1) requestAnimationFrame(step); else resolve();
    };
    step();
  });
}
function tweenValue(setter, from, to, duration) {
  const t0 = performance.now();
  return new Promise(resolve => {
    const step = () => {
      const t = clamp((performance.now() - t0) / duration, 0, 1);
      setter(lerp(from, to, easeInOutCubic(t)));
      if (t < 1) requestAnimationFrame(step); else resolve();
    };
    step();
  });
}

/* ==========================================================================
   14. Boot — wait for the opening gesture (needed for audio autoplay anyway)
   ========================================================================== */
const gate = document.getElementById('gate');
const beginBtn = document.getElementById('beginBtn');
const score = document.getElementById('score');

beginBtn.addEventListener('click', async () => {
  score.volume = 0.55;
  score.play().catch(() => { /* autoplay blocked — the visuals still carry the story */ });
  gate.classList.add('gate-closed');
  await wait(600);
  runStory();
}, { once: true });

// try silent autoplay-friendly start too — if the browser already allows it, skip straight in
window.addEventListener('load', () => {
  // no-op: we deliberately always wait for the tap, since it is also the audio permission gesture
});
