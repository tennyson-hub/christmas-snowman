import './style.css';
import * as THREE from 'three';
import { createWorld, DESIGN_SPOT, isMobile, mulberry32, softDot } from './scene.js';
import { buildSnowman, makeLabel, sanitizeDesign, randomDesign, DEFAULT_DESIGN, OPTIONS, COLORS } from './snowman.js';
import { fetchSnowmen, countSnowmen, addSnowman, subscribeNew } from './db.js';
import { hasBadWords, hasLink } from './filter.js';
import { t, getLang, setLang } from './i18n.js';
import { toggleMusic, chime } from './music.js';

const $ = (id) => document.getElementById(id);
const world = createWorld($('scene'));
const { scene, camera, controls, composer, renderer } = world;

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */
let state = 'home';
let design = { ...DEFAULT_DESIGN };
let designer = null;               // the snowman being edited
let activeTab = 'hat';
let total = 0;
let lastPlaced = null;             // { row, group }
const field = new Map();           // id -> { row, group, pos }
const fieldGroup = new THREE.Group(); scene.add(fieldGroup);
const COOLDOWN_MS = 30000;

/* ------------------------------------------------------------------ */
/* Tweens                                                              */
/* ------------------------------------------------------------------ */
const tweens = [];
const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
function tween(dur, fn, e = ease) { return new Promise((res) => tweens.push({ t: 0, dur, fn, e, res })); }
function flyTo(pos, target, dur = 1.6) {
  const p0 = camera.position.clone(), t0 = controls.target.clone();
  controls.enabled = false;
  return tween(dur, (k) => {
    camera.position.lerpVectors(p0, pos, k);
    controls.target.lerpVectors(t0, target, k);
  }).then(() => { controls.enabled = true; });
}

/* ------------------------------------------------------------------ */
/* Camera presets                                                      */
/* ------------------------------------------------------------------ */
const portrait = () => innerHeight > innerWidth * 1.1;
function homeView() {
  return portrait()
    ? { pos: new THREE.Vector3(0, 11, 40), target: new THREE.Vector3(0, 4.5, 0) }
    : { pos: new THREE.Vector3(0, 8.5, 29), target: new THREE.Vector3(0, 3.2, 0) };
}
const sidePanel = () => innerWidth >= 900;
function designView() {
  // portrait: snowman in the upper half (bottom sheet below); wide: snowman left of the side panel
  if (portrait()) return { pos: new THREE.Vector3(0, 4.0, DESIGN_SPOT.z + 12.2), target: new THREE.Vector3(0, 0.25, DESIGN_SPOT.z) };
  if (sidePanel()) return { pos: new THREE.Vector3(2.3, 3.1, DESIGN_SPOT.z + 7.4), target: new THREE.Vector3(2.3, 2.0, DESIGN_SPOT.z) };
  return { pos: new THREE.Vector3(0, 3.6, DESIGN_SPOT.z + 9), target: new THREE.Vector3(0, 0.9, DESIGN_SPOT.z) };
}
function setControlLimits(mode) {
  if (mode === 'design') {
    controls.minDistance = 4.5; controls.maxDistance = 14; controls.maxPolarAngle = 1.55; controls.autoRotate = false;
  } else {
    controls.minDistance = 5; controls.maxDistance = portrait() ? 60 : 46; controls.maxPolarAngle = 1.42;
  }
}

/* ------------------------------------------------------------------ */
/* Field of snowmen                                                    */
/* ------------------------------------------------------------------ */
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

function findSpot(id) {
  const r = mulberry32(hashStr(id));
  const taken = [...field.values()].map((f) => f.pos);
  let rMin = 5.6, rMax = 15.5;
  for (let tries = 0; tries < 160; tries++) {
    if (tries && tries % 40 === 0) rMax += 2.5;
    const a = r() * Math.PI * 2;
    const d = rMin + Math.sqrt(r()) * (rMax - rMin);
    const p = new THREE.Vector3(Math.sin(a) * d, 0, Math.cos(a) * d);
    if (Math.abs(p.x) < 2.2 && p.z > 14) continue;              // keep design spot clear
    if (taken.every((q) => q.distanceTo(p) > 1.9)) return p;
  }
  const a = r() * Math.PI * 2; return new THREE.Vector3(Math.sin(a) * (rMax + 2), 0, Math.cos(a) * (rMax + 2));
}

function addToField(row, { pop = false } = {}) {
  if (field.has(row.id)) return field.get(row.id);
  const g = buildSnowman(sanitizeDesign(row.design));
  const pos = findSpot(row.id);
  g.position.copy(pos);
  g.rotation.y = Math.atan2(pos.x, pos.z) + (mulberry32(hashStr(row.id) + 1)() - 0.5) * 0.6;
  g.scale.setScalar(0.85);
  const label = makeLabel(row.name); label.position.y = 5.1; label.scale.multiplyScalar(0.85); g.add(label);
  g.userData.row = row;
  fieldGroup.add(g);
  const entry = { row, group: g, pos };
  field.set(row.id, entry);
  if (pop) {
    g.scale.setScalar(0.001);
    tween(0.7, (k) => g.scale.setScalar(0.85 * k), (k) => 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2));
  }
  return entry;
}

async function loadField() {
  try {
    const [rows, n] = await Promise.all([fetchSnowmen(120), countSnowmen()]);
    rows.reverse().forEach((r) => addToField(r));
    total = n; renderCount();
  } catch (e) {
    console.error(e); toast(t('errLoad'));
  }
  subscribeNew((row) => {
    if (field.has(row.id) || (lastPlaced && lastPlaced.row.id === row.id)) return;
    addToField(row, { pop: true }); total++; renderCount();
  });
}

/* ------------------------------------------------------------------ */
/* Sparkle burst                                                       */
/* ------------------------------------------------------------------ */
const bursts = [];
const sparkTex = softDot(32);
function burst(at, n = 140) {
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), vel = [];
  const pal = ['#ffd84d', '#ff5a6e', '#7ad1ff', '#ffffff', '#9dff9a'].map((c) => new THREE.Color(c));
  for (let i = 0; i < n; i++) {
    pos.set([at.x, at.y, at.z], i * 3);
    const c = pal[i % pal.length]; col.set([c.r * 2, c.g * 2, c.b * 2], i * 3);
    const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.2, Math.random() - 0.5).normalize().multiplyScalar(3 + Math.random() * 4);
    vel.push(v);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.PointsMaterial({ size: 0.28, map: sparkTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const p = new THREE.Points(g, m); scene.add(p);
  bursts.push({ p, vel, life: 0 });
}
function updateBursts(dt) {
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i]; b.life += dt;
    const a = b.p.geometry.attributes.position;
    for (let j = 0; j < b.vel.length; j++) {
      const v = b.vel[j]; v.y -= 6 * dt; v.multiplyScalar(1 - 1.2 * dt);
      a.setXYZ(j, a.getX(j) + v.x * dt, Math.max(0.05, a.getY(j) + v.y * dt), a.getZ(j) + v.z * dt);
    }
    a.needsUpdate = true;
    b.p.material.opacity = Math.max(0, 1 - b.life / 1.8);
    if (b.life > 1.8) { scene.remove(b.p); b.p.geometry.dispose(); b.p.material.dispose(); bursts.splice(i, 1); }
  }
}

/* ------------------------------------------------------------------ */
/* Designer                                                            */
/* ------------------------------------------------------------------ */
function rebuildDesigner(bounce = true) {
  const rotY = designer ? designer.rotation.y : 0;
  if (designer) scene.remove(designer);
  designer = buildSnowman(design);
  designer.position.copy(DESIGN_SPOT);
  designer.rotation.y = rotY;
  scene.add(designer);
  if (bounce) {
    const body = designer.userData.body;
    tween(0.35, (k) => { const s = 1 + Math.sin(k * Math.PI) * 0.06; body.scale.set(s, 1 / s, s); });
  }
}

const TABS = ['hat', 'scarf', 'face', 'extra'];
const EMO = {
  hat_none: '🚫', hat_top: '🎩', hat_beanie: '🧶', hat_santa: '🎅', hat_crown: '👑',
  eyes_coal: '⚫', eyes_happy: '😊', eyes_sleepy: '😌', eyes_wink: '😉',
  mouth_smile: '🙂', mouth_grin: '😁', mouth_o: '😮',
  item_none: '✋', item_gift: '🎁', item_candy: '🍬', item_star: '⭐', item_mug: '☕',
};

function renderTabs() {
  $('tabs').innerHTML = TABS.map((k) => `<button class="tab ${k === activeTab ? 'active' : ''}" data-tab="${k}">${t('tab_' + k)}</button>`).join('');
}
function chips(field, values, labelPrefix) {
  return `<div class="chips">${values.map((v) => `
    <button class="chip" data-field="${field}" data-value="${v}" aria-pressed="${design[field] === v}">
      <span class="emo">${EMO[`${labelPrefix}_${v}`] ?? v}</span>${t(`${labelPrefix}_${v}`)}
    </button>`).join('')}</div>`;
}
function toggle(field, onKey = 'on', offKey = 'off', emoOn = '✅', emoOff = '🚫') {
  return `<div class="chips">
    <button class="chip" data-field="${field}" data-value="true" aria-pressed="${design[field] === true}"><span class="emo">${emoOn}</span>${t(onKey)}</button>
    <button class="chip" data-field="${field}" data-value="false" aria-pressed="${design[field] === false}"><span class="emo">${emoOff}</span>${t(offKey)}</button>
  </div>`;
}
function swatches(field) {
  return `<div class="swatches">${COLORS.map((c) => `<button class="swatch" style="background:${c}" data-field="${field}" data-value="${c}" aria-pressed="${design[field] === c}" aria-label="${c}"></button>`).join('')}</div>`;
}
const label = (k) => `<div class="group-label">${t(k)}</div>`;

function renderOptions() {
  let h = '';
  if (activeTab === 'hat') {
    h = label('lbl_style') + chips('hat', OPTIONS.hat, 'hat');
    if (design.hat !== 'none' && design.hat !== 'crown') h += label('lbl_color') + swatches('hatColor');
  } else if (activeTab === 'scarf') {
    h = label('lbl_scarf') + toggle('scarf', 'on', 'off', '🧣', '🚫');
    if (design.scarf) h += label('lbl_color') + swatches('scarfColor');
  } else if (activeTab === 'face') {
    h = label('lbl_eyes') + chips('eyes', OPTIONS.eyes, 'eyes') + label('lbl_mouth') + chips('mouth', OPTIONS.mouth, 'mouth') + label('lbl_cheeks') + toggle('cheeks', 'yes', 'no', '🌸', '🚫');
  } else {
    h = label('lbl_item') + chips('item', OPTIONS.item, 'item')
      + label('lbl_arms') + toggle('arms', 'yes', 'no', '🌿', '🚫')
      + label('lbl_buttons') + `<div class="chips">${OPTIONS.buttons.map((n) => `<button class="chip" data-field="buttons" data-value="${n}" aria-pressed="${design.buttons === n}"><span class="emo">${n ? '⚫'.repeat(n) : '🚫'}</span>${n}</button>`).join('')}</div>`;
  }
  $('options').innerHTML = h;
}

$('tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]'); if (!b) return;
  activeTab = b.dataset.tab; renderTabs(); renderOptions();
});
$('options').addEventListener('click', (e) => {
  const b = e.target.closest('[data-field]'); if (!b) return;
  const f = b.dataset.field; let v = b.dataset.value;
  if (v === 'true') v = true; else if (v === 'false') v = false; else if (f === 'buttons') v = Number(v);
  design[f] = v;
  if (f === 'hat' && v === 'santa' && ['#1f1f2e', '#ffffff'].includes(design.hatColor)) design.hatColor = '#d62839';
  if (f === 'item' && v !== 'none' && !design.arms) { design.arms = true; toast(t('needArms')); }
  if (f === 'arms' && v === false) design.item = 'none';
  rebuildDesigner(); renderOptions();
});
$('btnRandom').addEventListener('click', () => { design = randomDesign(); if (!design.arms) design.item = 'none'; rebuildDesigner(); renderOptions(); });

/* ------------------------------------------------------------------ */
/* Flow                                                                */
/* ------------------------------------------------------------------ */
function show(id, on) { $(id).classList.toggle('hidden', !on); }

function goHome() {
  state = 'home';
  show('panelHome', true); show('panelDesign', false); show('panelGreet', false); show('ending', false); hideCard();
  world.spot.visible = false;
  if (designer) { scene.remove(designer); designer = null; }
  setControlLimits('home');
  const v = homeView(); flyTo(v.pos, v.target, 1.8);
}

function goDesign() {
  state = 'design';
  show('panelHome', false); show('panelGreet', false); show('ending', false); show('panelDesign', true); hideCard();
  world.spot.visible = true;
  if (!designer) rebuildDesigner(false);
  renderTabs(); renderOptions();
  setControlLimits('design');
  const v = designView(); flyTo(v.pos, v.target, 1.6);
}

function goGreet() {
  state = 'greet';
  show('panelDesign', false); show('panelGreet', true);
  $('greetError').textContent = '';
  if (!isMobile) setTimeout(() => $('inName').focus(), 300);
}

async function place() {
  const name = $('inName').value.trim(), message = $('inMsg').value.trim();
  const err = (k, v) => { $('greetError').textContent = t(k, v); };
  if (!name || !message) return err('errEmpty');
  if (hasBadWords(name) || hasBadWords(message)) return err('errBad');
  if (hasLink(name) || hasLink(message)) return err('errLink');
  let last = 0; try { last = Number(localStorage.getItem('lastPost') || 0); } catch {}
  const wait = COOLDOWN_MS - (Date.now() - last);
  if (wait > 0) return err('errCooldown', { s: Math.ceil(wait / 1000) });

  const btn = $('btnPlace'); btn.disabled = true; btn.textContent = t('placing');
  let row;
  try {
    row = await addSnowman({ name, message, design: sanitizeDesign(design) });
  } catch (e) {
    console.error(e); btn.disabled = false; btn.textContent = t('place'); err('errNet'); $('greetError').textContent += e && (e.code || e.message) ? ` (${e.code || e.message})` : ''; return;
  }
  try { localStorage.setItem('lastPost', String(Date.now())); } catch {}
  btn.disabled = false; btn.textContent = t('place');
  state = 'placing'; show('panelGreet', false); world.spot.visible = false;

  // hop from the design spot to its place in the field
  const g = designer; designer = null;
  const target = findSpot(row.id);
  const from = g.position.clone();
  const r0 = g.rotation.y, r1 = Math.atan2(target.x, target.z);
  const out = target.clone().setY(0).normalize();
  // high, outside view so other snowmen don't block it
  const camPos = target.clone().add(out.clone().multiplyScalar(portrait() ? 9 : 7)).add(new THREE.Vector3(0, portrait() ? 8.5 : 6.5, 0));
  const camTgt = target.clone().add(new THREE.Vector3(0, portrait() ? 0.6 : 1.6, 0));
  flyTo(camPos, camTgt, 2.6);
  const hops = Math.max(3, Math.round(from.distanceTo(target) / 2.5));
  await tween(2.6, (k) => {
    g.position.lerpVectors(from, target, k);
    g.position.y = Math.abs(Math.sin(k * Math.PI * hops)) * 0.9 * (1 - k * 0.4);
    g.rotation.y = r0 + (r1 - r0) * k;
    g.scale.setScalar(1 - 0.15 * k);
  }, (k) => k);
  scene.remove(g);
  const entry = addToField(row);
  lastPlaced = entry; total++; renderCount();
  burst(target.clone().add(new THREE.Vector3(0, 2.6, 0)));
  chime();

  setTimeout(() => showEnding(row), 900);
}

function showEnding(row) {
  state = 'done';
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  $('endWish').innerHTML = `“${esc(row.message)}”<span class="from">— ${t('from')} ${esc(row.name)}</span>`;
  show('ending', true);
  const e = lastPlaced; if (e) setTimeout(() => burst(e.pos.clone().add(new THREE.Vector3(0, 3, 0)), 90), 400);
}

$('btnStart').addEventListener('click', () => { design = { ...DEFAULT_DESIGN }; activeTab = 'hat'; goDesign(); });
$('btnBack1').addEventListener('click', goHome);
$('btnNext').addEventListener('click', goGreet);
$('btnBack2').addEventListener('click', () => { state = 'design'; show('panelGreet', false); show('panelDesign', true); });
$('btnPlace').addEventListener('click', place);
$('btnHome').addEventListener('click', goHome);
$('btnSeeAll').addEventListener('click', goHome);
$('btnAgain').addEventListener('click', () => { $('inMsg').value = ''; updateMsgCount(); design = randomDesign(); if (!design.arms) design.item = 'none'; goDesign(); });
const updateMsgCount = () => { $('msgCount').textContent = `${$('inMsg').value.length}/200`; };
$('inMsg').addEventListener('input', updateMsgCount);

/* save / share */
$('btnSave').addEventListener('click', () => {
  show('ending', false);
  requestAnimationFrame(() => {
    composer.render();
    const url = renderer.domElement.toDataURL('image/png');
    show('ending', true);
    const a = document.createElement('a'); a.href = url; a.download = 'my-snowman.png'; a.click();
    toast(t('saved'));
  });
});
$('btnShare').addEventListener('click', async () => {
  const data = { title: 'Merry Christmas ⛄', text: t('shareText'), url: location.origin };
  try {
    if (navigator.share) await navigator.share(data);
    else { await navigator.clipboard.writeText(location.origin); toast(t('copied')); }
  } catch {}
});

/* ------------------------------------------------------------------ */
/* Tap a snowman → wish card                                           */
/* ------------------------------------------------------------------ */
const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
let down = null;
renderer.domElement.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) return;
  if (state !== 'home' && state !== 'done') return;
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObject(fieldGroup, true)[0];
  if (!hit) { hideCard(); return; }
  let o = hit.object; while (o && !o.userData.row) o = o.parent;
  if (o) openCard(o);
});
function openCard(g) {
  const row = g.userData.row;
  $('cardName').textContent = row.name;
  $('cardMsg').textContent = row.message;
  const d = new Date(row.created_at);
  $('cardDate').textContent = isNaN(d) ? '' : d.toLocaleString(getLang() === 'th' ? 'th-TH' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' });
  show('card', true);
  const body = g.children.find((c) => c.userData && c === g.userData.body) || g.userData.body;
  if (body) tween(0.45, (k) => { body.position.y = Math.sin(k * Math.PI) * 0.5; });
}
function hideCard() { show('card', false); }
$('cardClose').addEventListener('click', hideCard);

/* ------------------------------------------------------------------ */
/* Top bar                                                             */
/* ------------------------------------------------------------------ */
$('btnSound').classList.add('muted');
$('btnSound').addEventListener('click', () => { const on = toggleMusic(); $('btnSound').classList.toggle('muted', !on); });
$('btnLang').addEventListener('click', () => { setLang(getLang() === 'th' ? 'en' : 'th'); applyI18n(); });
$('btnSupport').addEventListener('click', () => show('modalSupport', true));
$('supportClose').addEventListener('click', () => show('modalSupport', false));
$('modalSupport').addEventListener('click', (e) => { if (e.target.id === 'modalSupport') show('modalSupport', false); });
$('qr').addEventListener('error', () => { $('qr').classList.add('hidden'); $('qrSoon').classList.remove('hidden'); });
$('qr').addEventListener('load', () => { $('qrSoon').classList.add('hidden'); });

function renderCount() { $('count').textContent = total ? t('count', { n: total.toLocaleString() }) : ''; }
function applyI18n() {
  document.documentElement.lang = getLang();
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('.lang [data-l]').forEach((el) => el.classList.toggle('active', el.dataset.l === getLang()));
  $('inName').placeholder = t('namePh'); $('inMsg').placeholder = t('msgPh');
  renderCount();
  if (state === 'design') { renderTabs(); renderOptions(); }
}

let toastTimer;
function toast(msg) {
  const el = $('toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

/* ------------------------------------------------------------------ */
/* Loop                                                                */
/* ------------------------------------------------------------------ */
const clock = new THREE.Clock();
function frame() {
  const raw = clock.getDelta(), dt = Math.min(raw, 0.05), time = clock.elapsedTime;
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i]; tw.t += Math.min(raw, 0.25); const k = Math.min(tw.t / tw.dur, 1);
    tw.fn(tw.e(k)); if (k >= 1) { tweens.splice(i, 1); tw.res(); }
  }
  if (designer && state === 'design') designer.userData.body.position.y = Math.sin(time * 2) * 0.04;
  world.update(dt, time);
  updateBursts(dt);
  controls.update();
  composer.render();
  requestAnimationFrame(frame);
}

/* ------------------------------------------------------------------ */
/* Start                                                               */
/* ------------------------------------------------------------------ */
addEventListener('resize', () => {
  if (state === 'home') { const v = homeView(); camera.position.copy(v.pos); controls.target.copy(v.target); }
  if (state === 'design' || state === 'greet') { const v = designView(); camera.position.copy(v.pos); controls.target.copy(v.target); }
});

(async function start() {
  applyI18n();
  const v = homeView();
  camera.position.copy(v.pos).add(new THREE.Vector3(0, 6, 14)); controls.target.copy(v.target);
  setControlLimits('home');
  frame();
  try { await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 2500))]); } catch {}
  $('loading').classList.add('done');
  flyTo(v.pos, v.target, 2.4);
  loadField();
})();
