import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { starGeometry } from './snowman.js';

export const isMobile = matchMedia('(pointer: coarse)').matches || innerWidth < 760;

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function softDot(size = 64, stops = [[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,255,255,0.8)'], [1, 'rgba(255,255,255,0)']]) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => r.addColorStop(o, col));
  g.fillStyle = r; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export const DESIGN_SPOT = new THREE.Vector3(0, 0, 17.5);

export function createWorld(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 1.5 : 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0e1a38, 0.017);

  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 500);
  camera.position.set(0, 9, 30);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 2.5, 0);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.enablePan = false; controls.rotateSpeed = 0.6;
  controls.maxPolarAngle = 1.42; controls.minDistance = 5; controls.maxDistance = 46;

  /* sky */
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(260, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { top: { value: new THREE.Color('#02040c') }, mid: { value: new THREE.Color('#0e1d42') }, bottom: { value: new THREE.Color('#22386b') } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(mid, top, smoothstep(0.0, 0.55, h)) : mix(mid, bottom, smoothstep(0.0, -0.15, h)); gl_FragColor = vec4(c, 1.0); }',
    }),
  );
  scene.add(sky);

  /* stars */
  {
    const n = 1100, pos = new Float32Array(n * 3), r = mulberry32(7);
    for (let i = 0; i < n; i++) {
      const u = r() * Math.PI * 2, v = 0.06 + r() * 0.94;
      const y = v, rr = Math.sqrt(1 - y * y);
      pos.set([Math.cos(u) * rr * 230, y * 230, Math.sin(u) * rr * 230], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, map: softDot(32), transparent: true, depthWrite: false, fog: false, color: '#dfe8ff' }));
    scene.add(stars);
  }

  /* moon */
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({
    map: softDot(256, [[0, 'rgba(255,250,230,1)'], [0.22, 'rgba(255,246,215,1)'], [0.26, 'rgba(255,240,200,0.35)'], [1, 'rgba(255,240,200,0)']]),
    fog: false, depthWrite: false, transparent: true,
  }));
  moon.position.set(-70, 85, -150); moon.scale.set(70, 70, 1); scene.add(moon);

  /* lights */
  scene.add(new THREE.HemisphereLight('#9bb8ff', '#e8f0ff', 0.75));
  const moonLight = new THREE.DirectionalLight('#c4d4ff', 0.9); moonLight.position.set(-20, 30, -10); scene.add(moonLight);
  const front = new THREE.DirectionalLight('#ffe2c0', 0.55); front.position.set(6, 10, 30); scene.add(front);
  const treeLight = new THREE.PointLight('#ffb347', 40, 30, 2); treeLight.position.set(0, 3.5, 3); scene.add(treeLight);

  /* ground */
  {
    const g = new THREE.PlaneGeometry(500, 500, 120, 120); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z);
      const k = THREE.MathUtils.smoothstep(d, 20, 40);
      p.setY(i, k * (Math.sin(x * 0.11) * Math.cos(z * 0.09) * 1.6 + Math.sin(x * 0.05 + z * 0.07) * 2.2));
    }
    g.computeVertexNormals();
    scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#e4ecf8', roughness: 0.95 })));
  }

  /* design spotlight disc */
  const spot = new THREE.Mesh(
    new THREE.CircleGeometry(2.4, 40),
    new THREE.MeshBasicMaterial({ map: softDot(128, [[0, 'rgba(170,210,255,0.9)'], [1, 'rgba(170,210,255,0)']]), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  spot.rotation.x = -Math.PI / 2; spot.position.copy(DESIGN_SPOT).setY(0.03); spot.visible = false; scene.add(spot);

  /* christmas tree */
  const tree = makeTree(); scene.add(tree.group);

  /* forest */
  scene.add(makeForest());

  /* lantern posts */
  const lanterns = makeLanterns(); scene.add(lanterns);

  /* falling snow */
  const snow = makeSnow(isMobile ? 1400 : 2800); scene.add(snow.points);

  /* post-processing */
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.6, 0.45, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  function resize() {
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  }
  addEventListener('resize', resize);

  function update(dt, t) {
    snow.update(dt, t);
    tree.update(t);
    treeLight.intensity = 38 + Math.sin(t * 2.3) * 4;
  }

  return { renderer, scene, camera, controls, composer, update, spot };
}

/* ------------------------------------------------------------------ */
function makeTree() {
  const group = new THREE.Group();
  const green = new THREE.MeshStandardMaterial({ color: '#1f5e3c', roughness: 0.85, flatShading: true });
  const snowCap = new THREE.MeshStandardMaterial({ color: '#f2f6ff', roughness: 0.9, flatShading: true });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 1.4, 10), new THREE.MeshStandardMaterial({ color: '#4a2f1a' }));
  trunk.position.y = 0.7; group.add(trunk);
  const layers = [[3.3, 3.2, 2.5], [2.7, 2.8, 4.0], [2.05, 2.4, 5.45], [1.35, 2.0, 6.8]];
  for (const [r, h, y] of layers) {
    const c = new THREE.Mesh(new THREE.ConeGeometry(r, h, 14), green); c.position.y = y; group.add(c);
    const s = new THREE.Mesh(new THREE.ConeGeometry(r * 0.42, h * 0.32, 14), snowCap); s.position.y = y + h * 0.36; group.add(s);
  }
  // top star
  const star = new THREE.Mesh(starGeometry(0.55, 0.23, 0.14), new THREE.MeshStandardMaterial({ color: '#ffd84d', emissive: '#ffc21a', emissiveIntensity: 2.2, metalness: 0.5, roughness: 0.3 }));
  star.position.y = 8.25; group.add(star);

  // envelope of the cone stack: radius at height y
  const envR = (y) => Math.max(0, 3.25 * (1 - (y - 1.0) / 7.1));
  const r = mulberry32(42);

  // ornaments
  const ornCount = 46;
  const orn = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 16, 12), new THREE.MeshStandardMaterial({ metalness: 0.65, roughness: 0.25 }), ornCount);
  const palette = ['#e0344a', '#f6c75a', '#3d7bff', '#e8e8f0', '#c23fd6'].map((c) => new THREE.Color(c));
  const mtx = new THREE.Matrix4();
  for (let i = 0; i < ornCount; i++) {
    const y = 1.3 + r() * 6.0, a = r() * Math.PI * 2, rr = envR(y) * 0.86;
    mtx.makeTranslation(Math.cos(a) * rr, y, Math.sin(a) * rr); orn.setMatrixAt(i, mtx);
    orn.setColorAt(i, palette[i % palette.length]);
  }
  group.add(orn);

  // fairy lights (spiral)
  const nLights = 190;
  const lights = new THREE.InstancedMesh(new THREE.SphereGeometry(0.065, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), nLights);
  const base = []; const lc = [new THREE.Color('#ffd27a'), new THREE.Color('#ff5a6e'), new THREE.Color('#7ad1ff'), new THREE.Color('#9dff9a')];
  for (let i = 0; i < nLights; i++) {
    const t = i / nLights, y = 1.15 + t * 6.7, a = t * Math.PI * 2 * 7.5, rr = envR(y) * 0.98 + 0.05;
    mtx.makeTranslation(Math.cos(a) * rr, y, Math.sin(a) * rr); lights.setMatrixAt(i, mtx);
    base.push({ c: lc[i % 4], ph: r() * 6.28, sp: 1.5 + r() * 2.5 });
  }
  const tmp = new THREE.Color();
  group.add(lights);

  function update(t) {
    for (let i = 0; i < nLights; i++) {
      const b = base[i]; const k = 0.55 + 0.45 * Math.sin(t * b.sp + b.ph);
      lights.setColorAt(i, tmp.copy(b.c).multiplyScalar(0.8 + k * 2.6));
    }
    lights.instanceColor.needsUpdate = true;
    star.rotation.y = t * 0.6;
  }
  update(0);
  return { group, update };
}

function makeForest() {
  const group = new THREE.Group();
  const n = 110, r = mulberry32(3);
  const coneG = new THREE.ConeGeometry(1.7, 5, 8); coneG.translate(0, 2.5, 0);
  const capG = new THREE.ConeGeometry(0.85, 1.6, 8); capG.translate(0, 4.25, 0);
  const trees = new THREE.InstancedMesh(coneG, new THREE.MeshStandardMaterial({ color: '#173f2d', roughness: 0.9, flatShading: true }), n);
  const caps = new THREE.InstancedMesh(capG, new THREE.MeshStandardMaterial({ color: '#eef3ff', roughness: 0.9, flatShading: true }), n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, d = 25 + Math.pow(r(), 0.7) * 50;
    const sc = 0.7 + r() * 1.1;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const k = THREE.MathUtils.smoothstep(d, 20, 40);
    const y = k * (Math.sin(x * 0.11) * Math.cos(z * 0.09) * 1.6 + Math.sin(x * 0.05 + z * 0.07) * 2.2) - 0.2;
    m.compose(p.set(x, y, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6), s.set(sc, sc * (0.9 + r() * 0.4), sc));
    trees.setMatrixAt(i, m); caps.setMatrixAt(i, m);
  }
  group.add(trees, caps);
  return group;
}

function makeLanterns() {
  const group = new THREE.Group();
  const post = new THREE.CylinderGeometry(0.06, 0.08, 2.2, 8); post.translate(0, 1.1, 0);
  const postM = new THREE.MeshStandardMaterial({ color: '#20242e', metalness: 0.6, roughness: 0.4 });
  const bulb = new THREE.SphereGeometry(0.2, 14, 10);
  const bulbM = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffbe6b').multiplyScalar(3), toneMapped: false });
  const halo = new THREE.SpriteMaterial({ map: softDot(64, [[0, 'rgba(255,190,110,0.55)'], [1, 'rgba(255,190,110,0)']]), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const n = 10;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2; const d = 19.5; // none directly in front of the design spot
    const g = new THREE.Group(); g.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
    g.add(new THREE.Mesh(post, postM));
    const b = new THREE.Mesh(bulb, bulbM); b.position.y = 2.35; g.add(b);
    const h = new THREE.Sprite(halo); h.position.y = 2.35; h.scale.set(2.6, 2.6, 1); g.add(h);
    group.add(g);
  }
  return group;
}

function makeSnow(n) {
  const pos = new Float32Array(n * 3), spd = new Float32Array(n), ph = new Float32Array(n);
  const W = 70, H = 28;
  for (let i = 0; i < n; i++) {
    pos[i * 3] = (Math.random() - 0.5) * W; pos[i * 3 + 1] = Math.random() * H; pos[i * 3 + 2] = (Math.random() - 0.5) * W;
    spd[i] = 0.6 + Math.random() * 1.1; ph[i] = Math.random() * 6.28;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const points = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.2, map: softDot(32), transparent: true, depthWrite: false, opacity: 0.95, color: '#ffffff' }));
  points.frustumCulled = false;
  function update(dt, t) {
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      pos[j + 1] -= spd[i] * dt;
      pos[j] += Math.sin(t * 0.7 + ph[i]) * 0.35 * dt;
      pos[j + 2] += Math.cos(t * 0.5 + ph[i]) * 0.2 * dt;
      if (pos[j + 1] < 0) { pos[j + 1] = H; pos[j] = (Math.random() - 0.5) * W; pos[j + 2] = (Math.random() - 0.5) * W; }
    }
    g.attributes.position.needsUpdate = true;
  }
  return { points, update };
}
