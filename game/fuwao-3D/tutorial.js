// ---- 操作練習用ページ：何もない白い平面の上で、本編と同じ移動・ジェット・パン発射を試せる専用ページ ----
// 本編（main.js）は改造せず、同じ値・同じアニメの切り出し方だけをこちらにコピーして使う。
// 地面が平らな白い板1枚だけなので、本編にある壁・水・天井の当たり判定はすべて省いてある。
//
// できること：
//   - ふわお（メカ）の移動・視点移動（本編と同じ操作感）
//   - 工場長に近づいて話す（話しかけるたびに操作をひとつずつ教えてくれる。セリフは仮。CHIEF_LESSONS を書き換える）
//   - ジェットアタック練習用のヨゴレ（TUTORIAL_GERMS で高さ・位置を調整できる。本編と同じ体当たり演出：
//     やられモーション・効果音・はね返り・画面の揺れ。しばらくすると再出現する）
//   - パンの発射（弾数無限。ヨゴレに当てても「やられ」になる。遊び用の追加ルールで本編にはない）
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createTouchControls } from './touch.js';

const ANIM_FPS = 24;
const JUMP_START = 180, JET_START = 230;
const UP = new THREE.Vector3(0, 1, 0);

// ---- 値は docs/scene-notes.md・main.js よりそのまま（練習の操作感を本編と合わせるため） ----
const EYE_HEIGHT = 1.55;
const WALK_SPEED = 2.2;
const RUN_SPEED = 4.5;
const WALK_ANIM_RATE = 1.75;
const RUN_ANIM_RATE = 2.5;
const CAM_DISTANCE = 4.2;
const CAM_TARGET_HEIGHT = 1.4;
const MOUSE_SENS = 0.0025;
const GRAVITY = 18;
const FUWAO_HEIGHT = 1.62;
const JUMP_HEIGHT = FUWAO_HEIGHT * 3;
const JUMP_SPEED = Math.sqrt(2 * GRAVITY * JUMP_HEIGHT);
const JET_SPEED = 16, JET_ACCEL = 2.5, JET_TURN = 2.2, JET_SINK = 0.6;
const JET_RISE_DELAY = 0.8, JET_RISE_TIME = 2.5, JET_RISE_MAX = 3.5, JET_TILT = 0.3;
const JET_MAX_ALT = 25, JET_CLIMB_FROM = 5, JET_CLIMB_TIME = 1.5, JET_CLIMB_MAX = 4, JET_CLIMB_TILT = 0.15;
const JET_START_UP = 1.0, JET_HOVER = 0.9, JET_HOVER_PULL = 5;
const FIRE_SHOT_FRAME = 107;
const RECOIL_SPEED = 4, RECOIL_DAMP = 8, RECOIL_DAMP_WATER = 3, RECOIL_SHAKE = 0.06;
const FIRE_KICK_PEAK = 1, FIRE_KICK_DECAY = 10;
const LAND_TIME = 0.35, JET_END_TIME = 0.25;
const STICK_RUN = 0.85;
const BREAD_SCALE = 2, BREAD_SPEED = 14, BREAD_LIFT = 0.8, BREAD_GRAVITY = 3, BREAD_MAX_FLIGHT = 6;
const ROBOT_HEIGHT = 1.75, RADIUS = 0.4;
const GERM_SCALE = 0.5;
const GERM_HIT_RADIUS = 1.3;   // パンとヨゴレの中心が、だいたいこれより近ければ当たり（練習用なので当てやすめ）
const GERM_RESPAWN = 2.2;      // 「やられ」のあと、また練習できるようになるまで（秒）
// ジェット体当たり（本編と同じ値。これより速く飛んでいるときに、ロボの体とヨゴレが触れると倒せる）
const RAM_MIN_SPEED = 7;
const GERM_HIT = 1.0 * GERM_SCALE, GERM_HIT_BELOW = 1.2 * GERM_SCALE, GERM_HIT_ABOVE = 1.5 * GERM_SCALE;
const GERM_BOUNCE = 6;
const TALK_RANGE = 2.6;        // 工場長からこの距離まで近づくと「話す」が出せる

// ---- ジェットアタック練習用のヨゴレ：ここを書き換えれば位置・高さを自由に調整できる ----
// x, z：スタート地点を基準にした位置（m）　y：地面からの高さ（m。0 なら地上、高いほどジェットで近づく練習になる）
const TUTORIAL_GERMS = [
  { x: 4, z: -2, y: 0 },
  { x: 7, z: 2, y: 2 },
  { x: 10, z: -4, y: 4 },
  { x: 13, z: 3, y: 7 },
  { x: 16, z: -1, y: 11 },
];

// ---- 工場長のセリフ（仮。あとで差し替える） ----
// 話しかけるたびに、ひとつずつ操作を教えてくれる（CHIEF_LESSONS を順番に）。
// 教え終わったら CHIEF_IDLE_LINES をくり返す（何度でも話しかけられる）
const CHIEF_LESSONS = [
  ['おお、来たな。ここは練習用の白い世界だ。', '少しずつ操作を教えていこう。'],
  ['WASD（スマホは画面の左側をドラッグ）で歩ける。Shiftを押しながらだと走るぞ。'],
  ['マウス（スマホは画面の右側をドラッグ）でカメラを回せる。Vで一人称・三人称を切り替えられるぞ。'],
  ['Spaceでジャンプ。空中でもう一度押し続けるとジェット噴射で飛べる。高いところのヨゴレにも届くはずだ。', 'この白い世界では燃料は無限だ。本編では限りがあるから、そのつもりで練習するといい。'],
  ['ジェットで勢いよく飛んでいるときにヨゴレへぶつかると、体当たりで倒せる。やってみるといい。'],
  ['Fキー（スマホは発射ボタン）でパンを撃てる。この白い世界では弾数は気にしなくていい、いくらでも撃てる。本編では限りがあるから忘れないようにな。'],
  ['一通り教えたな。あとは自由に動き回って、体に覚えさせてくれ。'],
];
const CHIEF_IDLE_LINES = [
  '調子はどうだ？　ジェットは空中でSpaceを押し続けるのがコツだぞ。',
  '高いヨゴレには、ジェットで勢いをつけてぶつかるといい。',
  '焦らず、できることから少しずつ試してみてくれ。',
];
let chiefLessonIndex = 0, chiefIdleIndex = 0;

// ---- レンダラー・シーン（白い平面だけ。本編の空・霧・トゥーン演出はここでは使わない） ----
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xffffff);

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.05, 2000);
camera.rotation.order = 'YXZ';
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const sun = new THREE.DirectionalLight(0xffffff, 2.4);
sun.position.set(40, 60, 30);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 300 });
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0xffffff, 0xdadada, 1.1));

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(2000, 2000),
  new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// ---- 読み込み ----
const loadingEl = document.getElementById('loading');
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const FILES = {
  pancannon: 'models/pancannon.glb', bread: 'models/bread.glb', germmini: 'models/germmini.glb', chief: 'models/chief.glb',
};
async function loadAll() {
  const entries = Object.entries(FILES);
  const out = {};
  await Promise.all(entries.map(async ([key, url]) => { out[key] = await loader.loadAsync(url); }));
  return out;
}
function clipsFromExtras(root, clips) {
  const all = new THREE.AnimationClip('all', -1, clips.flatMap((c) => c.tracks));
  const ranges = JSON.parse(root.userData.clips || '{}');
  const out = {};
  for (const [name, [a, b]] of Object.entries(ranges)) out[name] = THREE.AnimationUtils.subclip(all, name, a, b, ANIM_FPS);
  return out;
}
// ルート（PC_Rig_Root）の移動をアニメから消す（main.js と同じ処理。歩き・ジャンプ・ジェットはその場で再生し、移動は物理で行う）
const NOT_UNDER_ROOT = /^(PC_Rig_Foot_[LR]|FX_JetPuff_\d+)\.position$/;
function stripRootMotion(clip, axes) {
  const root = clip.tracks.find((t) => t.name === 'PC_Rig_Root.position');
  if (!root) return;
  const rootAt = root.createInterpolant();
  for (const track of clip.tracks) {
    if (!NOT_UNDER_ROOT.test(track.name)) continue;
    for (let k = 0; k < track.times.length; k++) {
      const r = rootAt.evaluate(track.times[k]);
      for (const a of axes) track.values[k * 3 + a] -= r[a];
    }
  }
  for (let i = 0; i < root.values.length; i += 3) for (const a of axes) root.values[i + a] = 0;
}
function castShadows(root) { root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); }

// ---- プレイヤー（メカ） ----
const player = new THREE.Group();
let model = null, mixer = null;
let walkAction = null, idleAction = null, fireAction = null, airAction = null, jetAction = null, jetFxAction = null;
let fireDone = false;
const fireOffset = new THREE.Vector3();
function setupAnimations(clips) {
  const all = new THREE.AnimationClip('all', -1, clips.flatMap((c) => c.tracks));
  const walk = THREE.AnimationUtils.subclip(all, 'walk', 1, 97, ANIM_FPS);
  const fire = THREE.AnimationUtils.subclip(all, 'fire', 100, 170, ANIM_FPS);
  const air = THREE.AnimationUtils.subclip(all, 'air', JUMP_START, 220, ANIM_FPS);
  const jet = THREE.AnimationUtils.subclip(all, 'jet', JET_START, 302, ANIM_FPS);
  stripRootMotion(walk, [0, 2]);
  stripRootMotion(air, [0, 1, 2]);
  stripRootMotion(jet, [0, 1, 2]);
  const isJetFx = (t) => t.name.startsWith('FX_Jet');
  const jetFx = new THREE.AnimationClip('jetFx', jet.duration, jet.tracks.filter(isJetFx));
  for (const clip of [walk, fire, air, jet]) clip.tracks = clip.tracks.filter((t) => !isJetFx(t));
  const fireRoot = fire.tracks.find((t) => t.name === 'PC_Rig_Root.position');
  if (fireRoot) fireOffset.set(-fireRoot.values[0], 0, -fireRoot.values[2]);
  const idle = walk.clone();
  idle.name = 'idle';
  walkAction = mixer.clipAction(walk);
  idleAction = mixer.clipAction(idle);
  fireAction = mixer.clipAction(fire);
  airAction = mixer.clipAction(air);
  jetAction = mixer.clipAction(jet);
  jetFxAction = mixer.clipAction(jetFx);
  walkAction.play().setEffectiveWeight(0);
  idleAction.play().setEffectiveWeight(1);
  idleAction.paused = true;
  for (const a of [airAction, jetAction]) { a.play().setEffectiveWeight(0); a.paused = true; }
  jetFxAction.play().setEffectiveWeight(1);
  jetFxAction.paused = true;
  fireAction.setLoop(THREE.LoopOnce, 1);
  fireAction.timeScale = 1.4;
  fireAction.clampWhenFinished = true;
  mixer.addEventListener('finished', (e) => { if (e.action === fireAction) fireDone = true; });
}

// ---- パン（発射） ----
let breadTemplate = null, breadClips = null, muzzle = null, muzzleFrame = 110;
let shotSpawned = false;
const breads = [];
const _bp = new THREE.Vector3(), _bq = new THREE.Quaternion(), _bstep = new THREE.Vector3();
function setupBread(gltf) {
  breadTemplate = gltf.scene;
  breadTemplate.traverse((o) => {
    const assoc = gltf.parser.associations.get(o);
    if (o.isMesh && assoc && assoc.nodes === undefined) o.name = `${o.parent.name}#${assoc.primitives ?? 0}`;
  });
  breadTemplate.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  breadClips = clipsFromExtras(breadTemplate.getObjectByName('BR_Root') || breadTemplate, gltf.animations);
  muzzle = model.getObjectByName('PC_Muzzle');
  if (muzzle?.userData.spawn_frame) muzzleFrame = muzzle.userData.spawn_frame;
}
function spawnBread() {
  if (!breadTemplate || !muzzle) return;
  muzzle.updateWorldMatrix(true, false);
  muzzle.getWorldPosition(_bp);
  muzzle.getWorldQuaternion(_bq);
  const root = breadTemplate.clone();
  root.position.copy(_bp);
  root.scale.setScalar(BREAD_SCALE);
  root.rotation.y = heading;
  scene.add(root);
  const bmixer = new THREE.AnimationMixer(root);
  const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(_bq).setY(0).normalize();
  const b = { root, mixer: bmixer, time: 0, vel: dir.multiplyScalar(BREAD_SPEED).setY(BREAD_LIFT), done: false };
  const float = breadClips.float && bmixer.clipAction(breadClips.float);
  if (float) float.play();
  breads.push(b);
}
function updateBreads(dt) {
  for (const b of breads) {
    if (b.done) continue;
    b.time += dt;
    b.vel.y -= BREAD_GRAVITY * dt;
    b.root.position.addScaledVector(b.vel, dt);
    b.mixer.update(dt);
    // ヨゴレに当たったか（練習用なので、球の距離だけで簡単に判定する）
    for (const g of germs) {
      if (g.state !== 'idle') continue;
      if (b.root.position.distanceTo(g.hitPoint) < GERM_HIT_RADIUS) { hitGerm(g); b.done = true; break; }
    }
    if (!b.done && (b.root.position.y < 0 || b.time > BREAD_MAX_FLIGHT)) b.done = true;
  }
  for (let i = breads.length - 1; i >= 0; i--) {
    if (!breads[i].done) continue;
    scene.remove(breads[i].root);
    breads[i].mixer.uncacheRoot(breads[i].root);
    breads.splice(i, 1);
  }
}

// ---- ヨゴレ（ジェットアタック練習の的） ----
let germTemplate = null, germClips = null, germBody = 0.8;
const germs = [];
function setupGerms(gltf) {
  germTemplate = gltf.scene;
  germTemplate.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const pivot = germTemplate.getObjectByName('GM_Body_Pivot');
  if (pivot) germBody = pivot.position.y * GERM_SCALE;
  germClips = clipsFromExtras(germTemplate.getObjectByName('GM_Root') || germTemplate, gltf.animations);
}
function spawnTutorialGerm(cfg) {
  const root = germTemplate.clone(true);
  root.scale.setScalar(GERM_SCALE);
  root.position.set(cfg.x, cfg.y, cfg.z);
  scene.add(root);
  const gmixer = new THREE.AnimationMixer(root);
  const act = {};
  for (const [name, clip] of Object.entries(germClips)) act[name] = gmixer.clipAction(clip);
  if (act.defeat) { act.defeat.setLoop(THREE.LoopOnce, 1); act.defeat.clampWhenFinished = true; }
  const g = { root, mixer: gmixer, act, state: 'idle', current: null, respawnT: 0, hitPoint: new THREE.Vector3() };
  g.hitPoint.set(cfg.x, cfg.y + germBody, cfg.z);
  playGerm(g, act.idle ? 'idle' : Object.keys(act)[0]);
  germs.push(g);
}
function playGerm(g, name) {
  if (!g.act[name] || g.current === name) return;
  const next = g.act[name];
  next.reset().play();
  if (g.current && g.act[g.current]) g.act[g.current].crossFadeTo(next, 0.15, false);
  g.current = name;
}
// 効果音：本編の playSfx と同じ仕組み（AudioContext + 事前デコード）。<audio> タグの自動再生制限に
// 引っかからないよう、最初のキー入力・タップのときに読み込む（initAudio）
let audioCtx = null, germGoneBuf = null;
function initAudio() {
  if (audioCtx) return;
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  fetch('sounds/germ_gone.mp3').then((r) => r.arrayBuffer()).then((buf) => audioCtx.decodeAudioData(buf)).then((b) => { germGoneBuf = b; }).catch(() => {});
}
function playGermGoneSound() {
  if (!audioCtx || !germGoneBuf) return;
  const src = audioCtx.createBufferSource();
  src.buffer = germGoneBuf;
  const g = audioCtx.createGain();
  g.gain.value = 0.7;
  src.connect(g).connect(audioCtx.destination);
  src.start();
}
// ram が true のとき（ジェット体当たり）は、本編と同じ演出（やられアニメ・効果音・はね返り・画面の揺れ）を出す
function hitGerm(g, ram) {
  if (g.state !== 'idle') return;
  g.state = 'hit';
  g.respawnT = GERM_RESPAWN;
  playGerm(g, g.act.defeat ? 'defeat' : g.current);
  playGermGoneSound();
  if (ram) {
    jetting = false;
    jetEndTime = 0;
    jetSpeed = 0;
    const away = new THREE.Vector3(feet.x - g.hitPoint.x, 0, feet.z - g.hitPoint.z);
    if (away.lengthSq() < 1e-4) away.set(-Math.sin(heading), 0, -Math.cos(heading));
    jetVel.copy(away.normalize()).multiplyScalar(GERM_BOUNCE);
    velY = Math.max(velY, 3);
    shake = Math.max(shake, 1);
  }
}
function updateGerms(dt) {
  for (const g of germs) {
    g.mixer.update(dt);
    if (g.state === 'idle' && jetVel.length() > RAM_MIN_SPEED) {
      const dy = g.hitPoint.y - feet.y;
      const dist = Math.hypot(g.hitPoint.x - feet.x, g.hitPoint.z - feet.z);
      if (dy > -GERM_HIT_BELOW && dy < ROBOT_HEIGHT + GERM_HIT_ABOVE && dist < GERM_HIT + RADIUS) hitGerm(g, true);
    }
    if (g.state === 'hit') {
      g.respawnT -= dt;
      if (g.respawnT <= 0) { g.state = 'idle'; playGerm(g, g.act.idle ? 'idle' : g.current); }
    }
  }
}

// ---- 工場長（話しかけると仮のセリフを出す） ----
const CHIEF_POS = new THREE.Vector3(2.4, 0, 1.2);
let chiefMixer = null, chiefActs = {}, chiefNow = null;
function setupChief(gltf) {
  const root = gltf.scene;
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  root.position.copy(CHIEF_POS);
  root.rotation.y = Math.PI;
  scene.add(root);
  chiefMixer = new THREE.AnimationMixer(root);
  for (const name of ['Idle', 'Talk']) {
    const c = THREE.AnimationClip.findByName(gltf.animations, name);
    if (c) chiefActs[name] = chiefMixer.clipAction(c);
  }
  chiefNow = chiefActs.Idle;
  chiefNow?.play();
}
function chiefPlay(name) {
  const next = chiefActs[name] || chiefActs.Idle;
  if (!next || next === chiefNow) return;
  next.reset().play();
  chiefNow?.crossFadeTo(next, 0.3, false);
  chiefNow = next;
}

// ---- 会話（簡易版。本編の talk.js は使わず、このページ専用の最小限の仕組み） ----
const talkHintEl = document.getElementById('talkHint');
const talkBoxEl = document.getElementById('talkBox');
const talkLineEl = talkBoxEl.querySelector('.line');
let talkActive = false, talkLines = null, talkIndex = 0, nearChief = false;
function startTalk() {
  talkActive = true;
  talkIndex = 0;
  // 教えていないレッスンが残っていれば次のひとつ、なければ雑談をくり返す
  if (chiefLessonIndex < CHIEF_LESSONS.length) {
    talkLines = CHIEF_LESSONS[chiefLessonIndex];
  } else {
    talkLines = [CHIEF_IDLE_LINES[chiefIdleIndex % CHIEF_IDLE_LINES.length]];
    chiefIdleIndex++;
  }
  talkBoxEl.classList.add('on');
  talkHintEl.classList.remove('on');
  talkLineEl.textContent = talkLines[0];
  chiefPlay('Talk');
}
function advanceTalk() {
  talkIndex++;
  if (talkIndex >= talkLines.length) { endTalk(); return; }
  talkLineEl.textContent = talkLines[talkIndex];
}
function endTalk() {
  if (talkLines === CHIEF_LESSONS[chiefLessonIndex]) chiefLessonIndex++;
  talkActive = false;
  talkBoxEl.classList.remove('on');
  chiefPlay('Idle');
}
talkBoxEl.addEventListener('pointerdown', (e) => { e.stopPropagation(); advanceTalk(); });
function updateTalkProximity() {
  const d = Math.hypot(feet.x - CHIEF_POS.x, feet.z - CHIEF_POS.z);
  nearChief = d < TALK_RANGE;
  if (!talkActive) talkHintEl.classList.toggle('on', nearChief);
}

// ---- 入力 ----
const keys = new Set();
const view = { yaw: Math.PI, pitch: 0.25, distance: CAM_DISTANCE, thirdPerson: true };
let heading = 0;
const feet = new THREE.Vector3(0, 0, -4);
const START_POS = feet.clone();
let velY = 0, onGround = true, landTime = 0;
let moveSpeed = 0;
let spaceHeld = false, jumpLocked = false;
let jetting = false, jetTime = 0, jetSpeed = 0, jetVel = new THREE.Vector3(), jetTilt = 0, jetEndTime = 1;
let recoiled = false, recoilVel = new THREE.Vector3(), shake = 0, fireKick = 0;
let firing = false;
let walkWeight = 0, airWeight = 0, jetWeight = 0;
const crosshair = null;

function turnToward(a, b, t) {
  const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + diff * t;
}
const frameTime = (f, start) => (f - start) / ANIM_FPS;

function fire() {
  if (!fireAction || (firing && !shotSpawned)) return;
  firing = true;
  recoiled = false;
  shotSpawned = false;
  fireAction.reset().setEffectiveWeight(1).play();
}

function lookBy(dYaw, dPitch) {
  view.yaw -= dYaw;
  const [lo, hi] = view.thirdPerson ? [-0.35, 1.2] : [-1.4, 1.4];
  view.pitch = THREE.MathUtils.clamp(view.pitch + dPitch, lo, hi);
}
let recentering = false, recenterYaw = 0;
function recenterCamera() { recentering = view.thirdPerson; recenterYaw = heading + Math.PI; }
function updateRecenter(dt) {
  if (!recentering) return;
  const k = 1 - Math.exp(-10 * dt);
  view.yaw = turnToward(view.yaw, recenterYaw, k);
  view.pitch += (0.25 - view.pitch) * k;
  if (Math.abs(Math.atan2(Math.sin(recenterYaw - view.yaw), Math.cos(recenterYaw - view.yaw))) < 0.01) recentering = false;
}
function toggleView() { view.thirdPerson = !view.thirdPerson; view.pitch = view.thirdPerson ? 0.25 : 0; }
function respawnPlayer() { feet.copy(START_POS); velY = 0; onGround = true; jetting = false; jetVel.set(0, 0, 0); }

const _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _move = new THREE.Vector3();
function updatePlayer(dt) {
  _fwd.set(-Math.sin(view.yaw), 0, -Math.cos(view.yaw));
  _right.set(Math.cos(view.yaw), 0, -Math.sin(view.yaw));
  _move.set(0, 0, 0);
  if (keys.has('KeyW') || keys.has('ArrowUp')) _move.add(_fwd);
  if (keys.has('KeyS') || keys.has('ArrowDown')) _move.sub(_fwd);
  if (keys.has('KeyD') || keys.has('ArrowRight')) _move.add(_right);
  if (keys.has('KeyA') || keys.has('ArrowLeft')) _move.sub(_right);
  const { stick } = touch;
  let stickRun = false, stickScale = 1;
  if (stick.mag > 0) {
    _move.addScaledVector(_fwd, -stick.y).addScaledVector(_right, stick.x);
    stickRun = stick.mag > STICK_RUN;
    stickScale = stickRun ? 1 : Math.max(0.4, stick.mag / STICK_RUN);
  }
  const fast = keys.has('ShiftLeft') || keys.has('ShiftRight') || stickRun;
  const speed = fast ? RUN_SPEED : WALK_SPEED;
  if (jetting) {
    const hasInput = _move.lengthSq() > 0;
    if (hasInput || !view.thirdPerson) {
      const target = view.thirdPerson ? Math.atan2(_move.x, _move.z) : view.yaw + Math.PI;
      const diff = Math.atan2(Math.sin(target - heading), Math.cos(target - heading));
      heading += THREE.MathUtils.clamp(diff, -JET_TURN * dt, JET_TURN * dt);
    }
    jetSpeed += (JET_SPEED - jetSpeed) * (1 - Math.exp(-JET_ACCEL * dt));
    jetVel.set(Math.sin(heading), 0, Math.cos(heading)).multiplyScalar(jetSpeed);
    _move.copy(jetVel).multiplyScalar(dt);
  } else {
    if (_move.lengthSq() > 0) {
      _move.normalize();
      const target = view.thirdPerson ? Math.atan2(_move.x, _move.z) : view.yaw + Math.PI;
      heading = turnToward(heading, target, 1 - Math.exp(-12 * dt));
      _move.multiplyScalar(speed * stickScale * dt);
    } else if (!view.thirdPerson) {
      heading = view.yaw + Math.PI;
    }
    _move.addScaledVector(jetVel, dt);
    jetVel.multiplyScalar(Math.exp(-(onGround ? 10 : 1.2) * dt));
  }

  if (firing && !recoiled && fireAction.time >= (FIRE_SHOT_FRAME - 100) / ANIM_FPS) {
    recoiled = true;
    recoilVel.set(-Math.sin(heading), 0, -Math.cos(heading)).multiplyScalar(RECOIL_SPEED);
    shake = 1;
    fireKick = FIRE_KICK_PEAK;
  }
  if (firing && !shotSpawned && fireAction.time >= (muzzleFrame - 100) / ANIM_FPS) {
    shotSpawned = true;
    spawnBread();
  }
  _move.addScaledVector(recoilVel, dt);
  recoilVel.multiplyScalar(Math.exp(-(jetting ? RECOIL_DAMP_WATER : RECOIL_DAMP) * dt));
  shake *= Math.exp(-10 * dt);
  fireKick *= Math.exp(-FIRE_KICK_DECAY * dt);

  feet.x += _move.x;
  feet.z += _move.z;
  moveSpeed = dt > 0 ? Math.hypot(_move.x, _move.z) / dt : 0;

  const space = keys.has('Space');
  const spacePressed = space && !spaceHeld;
  spaceHeld = space;
  if (!space) jumpLocked = false;
  if (onGround && !firing && space && !jumpLocked) { velY = JUMP_SPEED; onGround = false; }
  else if (!onGround && spacePressed && !jetting) { jetting = true; jetTime = 0; jetSpeed = moveSpeed; velY = Math.min(velY, JET_START_UP); }
  if (jetting && !space) { jetting = false; jetEndTime = 0; }

  if (jetting) {
    jetTime += dt;
    // 練習ページでは燃料は無限（本編の FUEL_JET 消費はしない）
    const t = THREE.MathUtils.smoothstep(jetTime, JET_RISE_DELAY, JET_RISE_DELAY + JET_RISE_TIME);
    const lift = t * JET_RISE_MAX * (jetSpeed / JET_SPEED);
    const climb = THREE.MathUtils.smoothstep(jetTime, JET_CLIMB_FROM, JET_CLIMB_FROM + JET_CLIMB_TIME) * JET_CLIMB_MAX * (jetSpeed / JET_SPEED);
    const tooHigh = feet.y > JET_MAX_ALT;
    const target = tooHigh ? 0 : lift + climb - JET_SINK * (1 - t);
    velY += (target - velY) * (1 - Math.exp(-3 * dt));
    if (feet.y < JET_HOVER) velY = Math.max(velY, (JET_HOVER - feet.y) * JET_HOVER_PULL);
    jetTilt = tooHigh ? 0 : JET_TILT * lift / JET_RISE_MAX + JET_CLIMB_TILT * climb / JET_CLIMB_MAX;
  } else {
    jetTilt = 0;
    velY -= GRAVITY * dt;
    jetEndTime += dt;
  }
  feet.y += velY * dt;

  if (feet.y <= 0) {
    if (jetting) { feet.y = 0; velY = Math.max(velY, 0); onGround = false; }
    else {
      if (!onGround) landTime = 0;
      feet.y = 0; velY = 0; onGround = true;
    }
  } else onGround = false;
  if (feet.y < -30) respawnPlayer();
}

function updateAnimation(dt) {
  if (!walkAction) return;
  if (fireDone) {
    fireDone = false;
    firing = false;
    fireAction.stop();
    jetWeight = jetting ? 1 : 0;
    airWeight = !onGround && !jetting ? 1 : 0;
  }
  landTime += dt;
  const blend = 1 - Math.exp(-12 * dt);
  let airFrame;
  if (!onGround) {
    const k = THREE.MathUtils.clamp(velY / JUMP_SPEED, -1, 1);
    airFrame = k > 0 ? 184 + 16 * (1 - k) : 200 - 8 * k;
  } else {
    airFrame = 208 + 12 * Math.min(1, landTime / LAND_TIME);
  }
  airAction.time = frameTime(airFrame, JUMP_START);
  const jetShown = jetting || jetEndTime < JET_END_TIME;
  if (jetting) {
    const f = 236 + jetTime * ANIM_FPS;
    jetAction.time = frameTime(f < 252 ? f : 252 + ((f - 252) % 30), JET_START);
  } else {
    jetAction.time = frameTime(282 + 6 * Math.min(1, jetEndTime / JET_END_TIME), JET_START);
  }
  jetFxAction.time = jetShown ? jetAction.time : 0;
  const stillFiring = firing && moveSpeed <= 0.2;
  if (firing) fireAction.setEffectiveWeight(stillFiring ? 1 : 0);
  const inAir = !onGround || landTime < LAND_TIME;
  jetWeight += ((jetShown && !stillFiring ? 1 : 0) - jetWeight) * blend;
  airWeight += ((inAir && !jetShown && !stillFiring ? 1 : 0) - airWeight) * blend;
  const walking = moveSpeed > 0.2 && onGround;
  walkWeight += ((walking ? 1 : 0) - walkWeight) * (1 - Math.exp(-10 * dt));
  walkAction.timeScale = Math.min(RUN_ANIM_RATE, (moveSpeed / WALK_SPEED) * WALK_ANIM_RATE);
  const groundW = stillFiring ? 0 : Math.max(0, 1 - airWeight - jetWeight);
  walkAction.setEffectiveWeight(groundW * walkWeight);
  idleAction.setEffectiveWeight(groundW * (1 - walkWeight));
  airAction.setEffectiveWeight(airWeight);
  jetAction.setEffectiveWeight(jetWeight);
  model.rotation.x += (-jetTilt - model.rotation.x) * (1 - Math.exp(-3 * dt));
  model.rotation.z = 0;
  if (stillFiring) model.position.copy(fireOffset).applyEuler(model.rotation);
  else if (fireKick > 1e-3 && fireOffset.lengthSq() > 0) model.position.copy(fireOffset).setLength(fireKick).applyEuler(model.rotation);
  else model.position.set(0, 0, 0);
  mixer.update(dt);
}

const _target = new THREE.Vector3(), _lookDir = new THREE.Vector3();
function updateCamera() {
  player.position.copy(feet);
  player.rotation.y = heading;
  if (!view.thirdPerson) {
    model.visible = false;
    camera.position.set(feet.x, feet.y + EYE_HEIGHT, feet.z);
    camera.rotation.set(-view.pitch, view.yaw, 0);
  } else {
    model.visible = true;
    const cp = Math.cos(view.pitch);
    _lookDir.set(-Math.sin(view.yaw) * cp, -Math.sin(view.pitch), -Math.cos(view.yaw) * cp);
    _target.set(feet.x, feet.y + CAM_TARGET_HEIGHT, feet.z);
    camera.position.copy(_target).addScaledVector(_lookDir, -view.distance);
    camera.lookAt(_target);
  }
  if (shake > 0.01) {
    const t = clock.elapsedTime * 60;
    camera.position.x += Math.sin(t * 1.7) * RECOIL_SHAKE * shake;
    camera.position.y += Math.sin(t * 2.3 + 1) * RECOIL_SHAKE * shake;
  }
  sun.target.position.copy(feet);
  sun.position.set(feet.x + 40, feet.y + 60, feet.z + 30);
}

// ---- マウス・キーボード ----
window.addEventListener('pointerdown', initAudio, { once: true });
window.addEventListener('keydown', initAudio, { once: true });
let dragging = false, downX = 0, downY = 0, downTime = 0;
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch') return;
  if (!document.pointerLockElement) { try { renderer.domElement.requestPointerLock()?.catch?.(() => {}); } catch { /* 非対応 */ } }
  dragging = true;
  downX = e.clientX; downY = e.clientY; downTime = performance.now();
});
window.addEventListener('pointerup', (e) => {
  if (dragging && Math.hypot(e.clientX - downX, e.clientY - downY) < 6 && performance.now() - downTime < 400) {
    if (talkActive) advanceTalk(); else if (nearChief) startTalk();
  }
  dragging = false;
});
window.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch' || !(document.pointerLockElement || dragging)) return;
  lookBy(e.movementX * MOUSE_SENS, e.movementY * MOUSE_SENS);
});
window.addEventListener('wheel', (e) => {
  if (!view.thirdPerson) return;
  view.distance = THREE.MathUtils.clamp(view.distance + Math.sign(e.deltaY) * 0.5, 2.0, 9.0);
}, { passive: true });
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'KeyF') fire();
  if (e.code === 'KeyV') toggleView();
  if (e.code === 'KeyC') recenterCamera();
  if (e.code === 'KeyE' && !e.repeat) { if (talkActive) advanceTalk(); else if (nearChief) startTalk(); }
  if (e.code === 'Space') e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

// ---- タッチ操作（本編と同じ touch.js。練習に要らないボタンは HTML 側で隠してある） ----
const touch = createTouchControls({
  press: (code) => keys.add(code),
  release: (code) => keys.delete(code),
  fire: () => fire(),
  look: lookBy,
  tap: () => { if (talkActive) advanceTalk(); else if (nearChief) startTalk(); },
  recenter: () => recenterCamera(),
  toggleView,
  respawn: () => respawnPlayer(),
  pause: () => {},
  title: () => {},
  effect: () => {},
  isPlaying: () => true,
});

// ---- 組み立て・メインループ ----
const clock = new THREE.Clock();
async function main() {
  const g = await loadAll();
  loadingEl.remove();

  model = g.pancannon.scene;
  castShadows(model);
  player.add(model);
  scene.add(player);
  mixer = new THREE.AnimationMixer(model);
  setupAnimations(g.pancannon.animations);
  setupBread(g.bread);
  setupGerms(g.germmini);
  TUTORIAL_GERMS.forEach(spawnTutorialGerm);
  setupChief(g.chief);

  respawnPlayer();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(0.05, clock.getDelta());
    updatePlayer(dt);
    updateRecenter(dt);
    updateAnimation(dt);
    updateBreads(dt);
    updateGerms(dt);
    updateTalkProximity();
    updateCamera();
    renderer.render(scene, camera);
  });
}
main().catch((e) => { loadingEl.textContent = `読み込みに失敗しました: ${e.message}`; console.error(e); });
