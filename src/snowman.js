import * as THREE from 'three';

/* ------------------------------------------------------------------ */
/* Design options                                                      */
/* ------------------------------------------------------------------ */
export const COLORS = ['#d62839', '#2a9d4b', '#1f6feb', '#f4c430', '#7b2cbf', '#ff7eb6', '#1f1f2e', '#ffffff'];

export const OPTIONS = {
  hat: ['none', 'top', 'beanie', 'santa', 'crown'],
  eyes: ['coal', 'happy', 'sleepy', 'wink'],
  mouth: ['smile', 'grin', 'o'],
  item: ['none', 'gift', 'candy', 'star', 'mug'],
  buttons: [0, 1, 2, 3],
};

export const DEFAULT_DESIGN = {
  hat: 'top', hatColor: '#1f1f2e',
  scarf: true, scarfColor: '#d62839',
  eyes: 'coal', mouth: 'smile', cheeks: true,
  buttons: 3, arms: true, item: 'none',
};

const isColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

/** Make sure a design (possibly from the database) only contains known values. */
export function sanitizeDesign(d = {}) {
  const out = { ...DEFAULT_DESIGN };
  if (OPTIONS.hat.includes(d.hat)) out.hat = d.hat;
  if (OPTIONS.eyes.includes(d.eyes)) out.eyes = d.eyes;
  if (OPTIONS.mouth.includes(d.mouth)) out.mouth = d.mouth;
  if (OPTIONS.item.includes(d.item)) out.item = d.item;
  if (OPTIONS.buttons.includes(d.buttons)) out.buttons = d.buttons;
  if (isColor(d.hatColor)) out.hatColor = d.hatColor;
  if (isColor(d.scarfColor)) out.scarfColor = d.scarfColor;
  if (typeof d.scarf === 'boolean') out.scarf = d.scarf;
  if (typeof d.cheeks === 'boolean') out.cheeks = d.cheeks;
  if (typeof d.arms === 'boolean') out.arms = d.arms;
  return out;
}

export function randomDesign() {
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  return {
    hat: pick(OPTIONS.hat), hatColor: pick(COLORS),
    scarf: Math.random() > 0.15, scarfColor: pick(COLORS),
    eyes: pick(OPTIONS.eyes), mouth: pick(OPTIONS.mouth), cheeks: Math.random() > 0.3,
    buttons: pick(OPTIONS.buttons), arms: Math.random() > 0.1, item: pick(OPTIONS.item),
  };
}

/* ------------------------------------------------------------------ */
/* Geometry / material caches (rebuilding a snowman is cheap)          */
/* ------------------------------------------------------------------ */
const geoCache = new Map();
const matCache = new Map();
const geo = (key, make) => { if (!geoCache.has(key)) geoCache.set(key, make()); return geoCache.get(key); };
function mat(key, make) { if (!matCache.has(key)) matCache.set(key, make()); return matCache.get(key); }
const std = (color, o = {}) => mat(`std:${color}:${JSON.stringify(o)}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o }));

const snowMat = () => mat('snow', () => new THREE.MeshStandardMaterial({
  color: '#f4f8ff', roughness: 0.92, emissive: '#2a3a66', emissiveIntensity: 0.22,
}));
const coal = () => std('#161616', { roughness: 0.55 });
const stick = () => std('#5b3a1e', { roughness: 0.9 });
const white = () => std('#ffffff', { roughness: 0.85 });
const gold = () => mat('gold', () => new THREE.MeshStandardMaterial({ color: '#ffcc44', metalness: 0.8, roughness: 0.25, emissive: '#aa7a00', emissiveIntensity: 0.45 }));

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const shadowMat = () => mat('shadow', () => new THREE.MeshBasicMaterial({
  map: canvasTexture(128, 128, (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    r.addColorStop(0, 'rgba(10,20,50,0.55)'); r.addColorStop(1, 'rgba(10,20,50,0)');
    g.fillStyle = r; g.fillRect(0, 0, w, w);
  }),
  transparent: true, depthWrite: false,
}));

const candyMat = () => mat('candy', () => {
  const t = canvasTexture(128, 32, (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e01f3d';
    for (let x = -h; x < w + h; x += 24) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 12, 0); g.lineTo(x + 12 + h, h); g.lineTo(x + h, h); g.fill(); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 1);
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.35 });
});

function starShape(outer = 0.18, inner = 0.075) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer; const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    i ? s.lineTo(x, y) : s.moveTo(x, y);
  }
  s.closePath(); return s;
}
export function starGeometry(outer, inner, depth) {
  const g = new THREE.ExtrudeGeometry(starShape(outer, inner), { depth, bevelEnabled: true, bevelSize: depth * 0.4, bevelThickness: depth * 0.4, bevelSegments: 1 });
  g.center(); return g;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
const D = THREE.MathUtils.degToRad;
const HEAD = new THREE.Vector3(0, 3.1, 0); const HEAD_R = 0.52;
const MID = new THREE.Vector3(0, 2.15, 0); const MID_R = 0.72;

function onSphere(center, r, yawDeg, pitchDeg) {
  const y = D(yawDeg), p = D(pitchDeg);
  return new THREE.Vector3(r * Math.cos(p) * Math.sin(y), r * Math.sin(p), r * Math.cos(p) * Math.cos(y)).add(center);
}
function facing(mesh, center) {
  const out = mesh.position.clone().sub(center).normalize().add(mesh.position);
  mesh.lookAt(out); return mesh;
}
function m(g, material, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(g, material); o.position.set(x, y, z); return o; }

/* ------------------------------------------------------------------ */
/* Build                                                               */
/* ------------------------------------------------------------------ */
export function buildSnowman(designIn) {
  const d = sanitizeDesign(designIn);
  const root = new THREE.Group();
  root.userData.design = d;

  // shadow
  const sh = m(geo('shadow', () => new THREE.PlaneGeometry(2.8, 2.8)), shadowMat(), 0, 0.02, 0);
  sh.rotation.x = -Math.PI / 2; sh.renderOrder = -1; root.add(sh);

  // body
  const body = new THREE.Group(); root.add(body); root.userData.body = body;
  const sph = (r) => geo(`sph${r}`, () => new THREE.SphereGeometry(r, 40, 28));
  const bottom = m(sph(1), snowMat(), 0, 0.9, 0); bottom.scale.set(1, 0.92, 1); body.add(bottom);
  body.add(m(sph(MID_R), snowMat(), MID.x, MID.y, MID.z));
  body.add(m(sph(HEAD_R), snowMat(), HEAD.x, HEAD.y, HEAD.z));

  addFace(body, d);
  addButtons(body, d);
  if (d.scarf) addScarf(body, d);
  if (d.arms) addArms(body, d);
  addHat(body, d);

  return root;
}

function addFace(body, d) {
  const eyeG = geo('eye', () => new THREE.SphereGeometry(0.062, 16, 12));
  const arcG = geo('arc', () => new THREE.TorusGeometry(0.065, 0.019, 8, 16, Math.PI));
  const eye = (side, type) => {
    const p = onSphere(HEAD, HEAD_R, 20 * side, 13);
    if (type === 'coal') { body.add(m(eyeG, coal(), p.x, p.y, p.z)); return; }
    const a = m(arcG, coal(), p.x, p.y, p.z); facing(a, HEAD);
    if (type === 'sleepy') { a.rotateZ(Math.PI); a.position.y -= 0.02; }
    body.add(a);
  };
  const map = { coal: ['coal', 'coal'], happy: ['happy', 'happy'], sleepy: ['sleepy', 'sleepy'], wink: ['coal', 'happy'] };
  const [l, r] = map[d.eyes]; eye(-1, l); eye(1, r);

  // nose
  const nose = m(geo('nose', () => new THREE.ConeGeometry(0.075, 0.42, 14)), std('#ff7a1a', { emissive: '#7a2a00', emissiveIntensity: 0.35 }), 0, HEAD.y - 0.01, HEAD_R + 0.17);
  nose.rotation.x = Math.PI / 2; body.add(nose);

  // mouth
  if (d.mouth === 'smile') {
    const g = geo('mouthDot', () => new THREE.SphereGeometry(0.034, 10, 8));
    for (let i = -2; i <= 2; i++) {
      const yaw = i * 11; const pitch = -19 + Math.pow(Math.abs(i) / 2, 2) * 7;
      const p = onSphere(HEAD, HEAD_R + 0.005, yaw, pitch); body.add(m(g, coal(), p.x, p.y, p.z));
    }
  } else if (d.mouth === 'grin') {
    const p = onSphere(HEAD, HEAD_R, 0, -14);
    const a = m(geo('grin', () => new THREE.TorusGeometry(0.13, 0.026, 8, 20, Math.PI)), std('#3a1010'), p.x, p.y, p.z);
    facing(a, HEAD); a.rotateZ(Math.PI); body.add(a);
  } else {
    const p = onSphere(HEAD, HEAD_R, 0, -20);
    const o = m(geo('oMouth', () => new THREE.TorusGeometry(0.05, 0.02, 8, 16)), coal(), p.x, p.y, p.z);
    facing(o, HEAD); body.add(o);
  }

  if (d.cheeks) {
    const g = geo('cheek', () => new THREE.SphereGeometry(0.085, 14, 10));
    const cm = mat('cheek', () => new THREE.MeshStandardMaterial({ color: '#ff8fa8', transparent: true, opacity: 0.6, roughness: 1 }));
    for (const s of [-1, 1]) {
      const p = onSphere(HEAD, HEAD_R - 0.01, 33 * s, -6);
      const c = m(g, cm, p.x, p.y, p.z); facing(c, HEAD); c.scale.set(1, 0.8, 0.35); body.add(c);
    }
  }
}

function addButtons(body, d) {
  const g = geo('btn', () => new THREE.SphereGeometry(0.07, 14, 10));
  const pitches = [[], [5], [16, -6], [24, 4, -16]][d.buttons];
  for (const pt of pitches) { const p = onSphere(MID, MID_R, 0, pt); body.add(m(g, coal(), p.x, p.y, p.z)); }
}

function addScarf(body, d) {
  const sm = std(d.scarfColor, { roughness: 0.95 });
  const ring = m(geo('scarf', () => new THREE.TorusGeometry(0.46, 0.12, 12, 32)), sm, 0, 2.73, 0);
  ring.rotation.x = Math.PI / 2; ring.scale.set(1, 1, 0.85); body.add(ring);
  const tail = geo('tail', () => new THREE.BoxGeometry(0.2, 0.62, 0.07));
  const t1 = m(tail, sm, 0.26, 2.42, 0.5); t1.rotation.set(-0.35, 0, 0.12); body.add(t1);
  const t2 = m(tail, sm, 0.4, 2.47, 0.42); t2.rotation.set(-0.3, -0.5, 0.28); t2.scale.y = 0.8; body.add(t2);
  const fr = geo('fringe', () => new THREE.BoxGeometry(0.2, 0.06, 0.075));
  const stripe = std('#ffffff', { roughness: 0.95 });
  const f = m(fr, stripe, 0, -0.2, 0); t1.add(f);
}

function addArms(body, d) {
  const len = 1.15;
  const armG = geo('arm', () => { const g = new THREE.CylinderGeometry(0.03, 0.045, len, 6); g.translate(0, len / 2, 0); return g; });
  const twigG = geo('twig', () => { const g = new THREE.CylinderGeometry(0.018, 0.025, 0.32, 5); g.translate(0, 0.16, 0); return g; });
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    const p = onSphere(MID, MID_R - 0.08, 90 * s, 18);
    arm.position.copy(p);
    arm.rotation.z = -s * (Math.PI / 2 - 0.55);
    arm.rotation.y = s * -0.25;
    arm.add(m(armG, stick()));
    const tw = m(twigG, stick(), 0, len * 0.68, 0); tw.rotation.z = s * 0.7; arm.add(tw);
    const tw2 = m(twigG, stick(), 0, len, 0); tw2.rotation.z = -s * 0.5; tw2.scale.setScalar(0.7); arm.add(tw2);
    body.add(arm);
    if (s === 1 && d.item !== 'none') {
      const it = makeItem(d.item); it.position.set(0.02, len * 0.84, 0.06);
      it.rotation.z = -arm.rotation.z; it.rotation.y = -arm.rotation.y; arm.add(it);
    }
  }
  if (!d.arms && d.item !== 'none') { /* no arms → no item */ }
}

function makeItem(kind) {
  const g = new THREE.Group();
  if (kind === 'gift') {
    const box = m(geo('giftBox', () => new THREE.BoxGeometry(0.34, 0.3, 0.34)), std('#e0344a', { roughness: 0.5 }), 0, 0.12, 0); g.add(box);
    const rb1 = m(geo('rb1', () => new THREE.BoxGeometry(0.36, 0.31, 0.07)), gold()); rb1.position.y = 0.12; g.add(rb1);
    const rb2 = m(geo('rb2', () => new THREE.BoxGeometry(0.07, 0.31, 0.36)), gold()); rb2.position.y = 0.12; g.add(rb2);
    const bow = geo('bow', () => new THREE.TorusGeometry(0.06, 0.02, 6, 12));
    const b1 = m(bow, gold(), -0.05, 0.31, 0); b1.rotation.y = Math.PI / 2; b1.rotation.z = 0.6; g.add(b1);
    const b2 = m(bow, gold(), 0.05, 0.31, 0); b2.rotation.y = Math.PI / 2; b2.rotation.z = -0.6; g.add(b2);
  } else if (kind === 'candy') {
    const tube = geo('candyTube', () => {
      const path = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(0, 0.2, 0), new THREE.Vector3(0.03, 0.33, 0),
        new THREE.Vector3(0.12, 0.38, 0), new THREE.Vector3(0.2, 0.32, 0), new THREE.Vector3(0.21, 0.22, 0),
      ]);
      return new THREE.TubeGeometry(path, 40, 0.035, 10, false);
    });
    g.add(m(tube, candyMat(), 0, 0.15, 0));
  } else if (kind === 'star') {
    const st = m(geo('handStar', () => starGeometry(0.2, 0.085, 0.05)), mat('starGlow', () => new THREE.MeshStandardMaterial({ color: '#ffd34d', emissive: '#ffb800', emissiveIntensity: 1.6, metalness: 0.4, roughness: 0.3 })), 0, 0.28, 0);
    g.add(st); g.add(m(geo('wand', () => new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6)), gold(), 0, 0.08, 0));
  } else if (kind === 'mug') {
    g.add(m(geo('mugBody', () => new THREE.CylinderGeometry(0.12, 0.1, 0.24, 20)), std('#d62839', { roughness: 0.4 }), 0, 0.1, 0));
    const h = m(geo('mugHandle', () => new THREE.TorusGeometry(0.065, 0.02, 8, 14)), std('#d62839', { roughness: 0.4 }), 0.13, 0.1, 0); g.add(h);
    const top = m(geo('cocoa', () => new THREE.CircleGeometry(0.105, 20)), std('#5a3220', { roughness: 0.3 }), 0, 0.215, 0); top.rotation.x = -Math.PI / 2; g.add(top);
    const mm = geo('marsh', () => new THREE.BoxGeometry(0.05, 0.04, 0.05));
    [[-0.03, 0.02], [0.04, -0.02], [0, 0.05]].forEach(([x, z], i) => { const o = m(mm, white(), x, 0.235, z); o.rotation.y = i; g.add(o); });
  }
  return g;
}

function addHat(body, d) {
  const hc = d.hatColor;
  const band = hc === '#d62839' ? '#f4c430' : '#d62839';
  const hm = std(hc, { roughness: 0.6 });
  if (d.hat === 'top') {
    const h = new THREE.Group(); h.position.set(0, 3.53, 0); h.rotation.z = 0.12;
    h.add(m(geo('brim', () => new THREE.CylinderGeometry(0.56, 0.56, 0.05, 32)), hm));
    h.add(m(geo('crownT', () => new THREE.CylinderGeometry(0.36, 0.38, 0.62, 32)), hm, 0, 0.33, 0));
    h.add(m(geo('bandT', () => new THREE.CylinderGeometry(0.386, 0.386, 0.11, 32)), std(band), 0, 0.09, 0));
    body.add(h);
  } else if (d.hat === 'beanie') {
    const b = m(geo('beanie', () => new THREE.SphereGeometry(0.555, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2)), hm, 0, 3.17, 0); b.scale.y = 1.08; body.add(b);
    const rim = m(geo('beanieRim', () => new THREE.TorusGeometry(0.54, 0.09, 10, 32)), std(band, { roughness: 0.95 }), 0, 3.2, 0); rim.rotation.x = Math.PI / 2; body.add(rim);
    body.add(m(geo('pom', () => new THREE.SphereGeometry(0.15, 16, 12)), white(), 0, 3.8, 0));
  } else if (d.hat === 'santa') {
    const h = new THREE.Group(); h.position.set(0, 3.44, 0); h.rotation.z = -0.32;
    h.add(m(geo('santaCone', () => new THREE.ConeGeometry(0.48, 1.05, 28)), hm, 0, 0.5, 0));
    const rim = m(geo('santaRim', () => new THREE.TorusGeometry(0.47, 0.11, 10, 32)), white()); rim.rotation.x = Math.PI / 2; h.add(rim);
    h.add(m(geo('pom', () => new THREE.SphereGeometry(0.15, 16, 12)), white(), 0, 1.05, 0));
    body.add(h);
  } else if (d.hat === 'crown') {
    const h = new THREE.Group(); h.position.set(0, 3.52, 0);
    const bandG = geo('crownBand', () => new THREE.CylinderGeometry(0.33, 0.33, 0.22, 28, 1, true));
    const gm = mat('goldDS', () => { const x = gold().clone(); x.side = THREE.DoubleSide; return x; });
    h.add(m(bandG, gm));
    const sp = geo('spike', () => new THREE.ConeGeometry(0.06, 0.2, 8));
    const gem = geo('gem', () => new THREE.OctahedronGeometry(0.045));
    const gems = ['#e0344a', '#1f6feb', '#2a9d4b'];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      h.add(m(sp, gm, Math.sin(a) * 0.32, 0.2, Math.cos(a) * 0.32));
      const ge = m(gem, std(gems[i % 3], { metalness: 0.3, roughness: 0.15, emissive: gems[i % 3], emissiveIntensity: 0.5 }), Math.sin(a) * 0.335, 0, Math.cos(a) * 0.335);
      h.add(ge);
    }
    body.add(h);
  }
}

/* ------------------------------------------------------------------ */
/* Name label sprite                                                   */
/* ------------------------------------------------------------------ */
export function makeLabel(text) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.font = '500 54px Kanit, sans-serif';
  let t = text; while (g.measureText(t).width > 440 && t.length > 1) t = t.slice(0, -1);
  if (t !== text) t = t.slice(0, -1) + '…';
  const w = Math.min(480, g.measureText(t).width + 56);
  const x = (512 - w) / 2;
  g.fillStyle = 'rgba(12,20,44,0.62)';
  g.beginPath(); g.roundRect(x, 20, w, 88, 44); g.fill();
  g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(t, 256, 66);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(2.2, 0.55, 1);
  return sp;
}
