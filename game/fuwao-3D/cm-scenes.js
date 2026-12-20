// ---- CM用シーン集：ゲームのモデル・ライティング・トゥーン表現をそのまま使い、
// ゲームのカメラやルールにしばられない「演出家視点」の固定カメラで、絵コンテ #1〜#7 を順番に流すだけの専用ページ。
// 音・文字は入れない（録画して編集側で付ける）。?debug のような操作UIも出さない。
//
// 操作（録り直しの都合用。画面には出さない）：
//   1〜7 … その番号のシーンへ飛ぶ　Space … 一時停止/再開　R … 今のシーンの頭から　H … 操作メニューを隠す/出す（録画用）
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { createAnimeStyle } from './anime.js';
import { createDaytime, skyUniforms } from './daytime.js';

const lin = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
const ANIM_FPS = 24;
// ゲーム内のジェット飛行の物理定数（main.js と同じ値。#5の飛び方をゲームに合わせるため）
const JET_SPEED = 16, JET_ACCEL = 2.5, JET_SINK = 0.6;
const JET_RISE_DELAY = 0.8, JET_RISE_TIME = 2.5, JET_RISE_MAX = 3.5, JET_TILT = 0.3;
const JET_CLIMB_FROM = 5, JET_CLIMB_TIME = 1.5, JET_CLIMB_MAX = 4, JET_CLIMB_TILT = 0.15;
const JET_START = 230;   // ジェットのサブクリップの開始フレーム（元アニメ上の番号）
const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);

// THREE.Fog は 100% まで霞むので、main.js と同じく最大値を抑える
const FOG_MAX = 0.55;
THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace(
  'mix( gl_FragColor.rgb, fogColor, fogFactor )',
  `mix( gl_FragColor.rgb, fogColor, fogFactor * ${FOG_MAX.toFixed(3)} )`
);

// ---- レンダラー・シーン（main.js と同じ見た目になるよう、値をそのまま合わせる） ----
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = Math.pow(2, 0.2);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const fogColor = lin(0.88, 0.80, 0.68);
scene.fog = new THREE.Fog(fogColor, 60, 1000);
scene.background = fogColor;

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.05, 3000);
camera.rotation.order = 'YXZ';

const SHADOW_RANGE = 55;
const sunDir = new THREE.Vector3(-0.468, 0.469, 0.749).normalize();
skyUniforms.uSun.value = sunDir;
const lightDir = sunDir.clone();
const sun = new THREE.DirectionalLight(lin(1.0, 0.78, 0.52), 3.0);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -SHADOW_RANGE, right: SHADOW_RANGE, top: SHADOW_RANGE, bottom: -SHADOW_RANGE, near: 1, far: 700 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
const SUN_DISTANCE = 300;
function followShadow(center) {
  sun.target.position.copy(center);
  sun.position.copy(center).addScaledVector(lightDir, SUN_DISTANCE);
}

const fill = new THREE.DirectionalLight(lin(0.65, 0.75, 1.0), 0.3);
fill.position.set(0.527, 0.574, -0.628).multiplyScalar(100);
scene.add(fill);

const ambient = lin(0.80, 0.72, 0.62);
const hemi = new THREE.HemisphereLight(ambient, ambient.clone().multiplyScalar(0.55), 0.7);
scene.add(hemi);

// 夜用（createDaytime が要求するだけの、使わないダミーのランプ）
const lamp = new THREE.PointLight(0xffddaa, 0, 10);
scene.add(lamp);

const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 48, 24), new THREE.MeshBasicMaterial({ color: 0x9fc7ff }));
sky.renderOrder = -1;
scene.add(sky);

const time = { value: 0 };
const style = createAnimeStyle({ renderer, scene, camera, sun, fill, hemi, sky, sunDir, time });
style.set(true);
const daytime = createDaytime({ sun, lightDir, sunDir, fill, hemi, scene, style, lamp, glowMats: [] });
daytime.set(17.5);   // 夕焼け

// ---- 水面（川・滝だけ。泡やしぶきは省略） ----
const waterUniforms = { uTime: { value: 0 } };
const isWater = (mat) => /water/i.test(mat.name);
function makeWater(mat) {
  mat.roughness = 0.15;
  mat.metalness = 0.0;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
        uniform float uTime;
        varying vec3 vWPos;
        float wave(vec2 p) {
          vec2 q = p * vec2(0.9, 0.35) + vec2(0.0, -uTime * 0.8);
          float a = sin(q.x * 3.1 + sin(q.y * 1.7) * 1.4) * sin(q.y * 2.3 + sin(q.x * 1.3 + uTime * 0.5));
          return a * 0.5;
        }`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        diffuseColor.rgb *= 0.88 + 0.2 * wave(vWPos.xz);`);
  };
  mat.needsUpdate = true;
}

// distant.glb（と town.glb の同名材質）は色が書き出されず、Blender の既定の灰色（0.8）のままになっている。
// main.js の fixUnexportedColor と同じ仮の色を当てる（これが無いと町や山が灰色っぽく見える）
const DISTANT_COLORS = {
  EXP_DS_castle_wall: 0xe6d8bc, EXP_DS_castle_roof: 0x6f8cc4, EXP_DS_castle_window: 0x4a4658,
  EXP_DS_flag: 0xd4503c, EXP_DS_hill: 0xa4b07c, EXP_DS_tree: 0x6a8a52,
  EXP_AP_grass: 0x9fb06e, EXP_CL_rock: 0x9c8f7c,
};
function fixUnexportedColor(mat) {
  const hex = DISTANT_COLORS[mat.name];
  const c = mat.color;
  if (hex !== undefined && c && Math.abs(c.r - 0.8) < 1e-3 && c.r === c.g && c.g === c.b) c.setHex(hex);
}
function fixColors(root) {
  root.traverse((o) => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(fixUnexportedColor); });
}

// ---- 読み込み ----
const loadingEl = document.getElementById('loading');
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const FILES = {
  town: 'models/town.glb', distant: 'models/distant.glb', pancannon: 'models/pancannon.glb',
  germboss: 'models/germboss.glb', workshop: 'models/workshop.glb',
  grandpa: 'models/grandpa.glb', girl: 'models/girl.glb', grandma: 'models/grandma.glb', bread: 'models/bread.glb',
};
async function loadAll() {
  const entries = Object.entries(FILES);
  const out = {};
  let done = 0;
  await Promise.all(entries.map(async ([key, url]) => {
    out[key] = await loader.loadAsync(url);
    done++;
    loadingEl.textContent = `読み込み中… ${done}/${entries.length}`;
  }));
  return out;
}

// ---- 地面の高さを調べる（当たり判定の BVH は作らず、直接レイキャスト。起動時に数回しか呼ばないので十分速い） ----
const raycaster = new THREE.Raycaster();
raycaster.far = 800;
function groundY(root, x, z, fallback = 0) {
  raycaster.set(new THREE.Vector3(x, 400, z), DOWN);
  const hit = raycaster.intersectObject(root, true)[0];
  return hit ? hit.point.y : fallback;
}

// ---- アニメ用の補助 ----
function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
function lerp(a, b, t) { return a + (b - a) * t; }
function lerp3(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
// シーン#1：位置・アングルをユーザーが手動調整するための状態（キー操作で動かす。値は起動後コンソールにも出せる）
const shot1Manual = {
  fx: -7.34, fy: 61.90, fz: -152.65, frot: -0.510,  // ふわおの位置・向き（ユーザーが手動調整して決定）
  ang: -0.200, R: 2.80, H: 0.60, lookDrop: 0.20,     // カメラ開始点：ふわおの顔が見える近さから開始（中間点・終了点はshot1CameraKeyframes参照）
};
window.__cmShot1 = shot1Manual;

// 各シーンのカメラ操作系は #1 と共通（中心点 cx,cy,cz からの相対角度 ang・距離 R・高さ H・注視点の下げ量 lookDrop）
function makeOrbitManual(v) { return { cx: 0, cy: 0, cz: 0, ang: 0, R: 5, H: 0, lookDrop: 0, inited: false, ...v }; }
function orbitCam(m, fov) {
  return {
    pos: [m.cx + m.R * Math.sin(m.ang), m.cy + m.H, m.cz + m.R * Math.cos(m.ang)],
    look: [m.cx, m.cy - m.lookDrop, m.cz],
    fov,
  };
}
// シーン#2：始点→終点のドリー（ユーザー確定値）
const shot2Manual = makeOrbitManual({ cx: 6, cy: 4.91, cz: 8, ang: 1.9771, R: 9.058, H: 0.38, inited: true });
const shot2EndManual = makeOrbitManual({ cx: 6, cy: 4.91, cz: 8, ang: 2.3238, R: 5.235, H: 0.38, inited: true });
// シーン#3：始点→終点のドリー（ユーザー確定値）
// 歩く場所を橋の上(x=21→15,z=6.15)から橋を渡った先の通り(x=12→5,z=6)に変更。
// 旧カメラは橋の周りの開けた空間に合わせた値だったため、この通りの建物の軒先に埋まってしまう。
// 暫定値（要・ユーザー手動調整）：通りの高さに合わせて低めに置き直した
const shot3Manual = makeOrbitManual({ cx: 8.5, cy: 3.8, cz: 6, ang: -1.0679, R: 7, H: 1.8, inited: true });
const shot3EndManual = makeOrbitManual({ cx: 7.5, cy: 3.8, cz: 6, ang: 1.1915, R: 5, H: 1, inited: true });
// シーン#4（アラシ出現）：カメラは本編と同じ自動演出（3カット切り替え）のままで、
// cx,cy,cz/H は自動カメラ位置への追加オフセット、ang は注視点を軸にした追加の回り込み、
// R は注視点からの距離の伸び縮み、lookDrop は注視点の高さ調整として効く（全カット共通）
const shot4Manual = makeOrbitManual({ cz: 29.50, ang: 1.050, R: -3.60, H: 1.80, inited: true });
// シーン#5（新規・ジェット飛行）：メカは毎フレーム移動するので cx,cy,cz は使わず、常にメカの現在位置を中心にする。
// 効く値は ang・R・H・lookDrop（＝メカからの相対オフセット）だけ
const shotJetManual = makeOrbitManual({ cz: -2.00, ang: 2.588, R: 7.46, H: 0.95, lookDrop: 0, inited: true });
// 以下、変数名は旧シーン番号のまま（#5→#6,#6→#7,#7→#8 に表示上繰り下がる）
// シーン#5：始点→終点のドリー（ユーザー確定値。#2,#3と同じ構造）
const shot5Manual = makeOrbitManual({ cx: 5.5, cy: 5.09, cz: 7.5, ang: 0.938, R: 1.86, H: 0.15, inited: true });
const shot5EndManual = makeOrbitManual({ cx: -25.50, cy: 12.49, cz: 6.50, ang: 1.088, R: 1.86, H: -0.45, lookDrop: 0, inited: true });
// シーン#6：月が見える夜の遠景（固定カメラ。以前#5後半だったものを独立したカットに分離）
const shot6Manual = makeOrbitManual({ cx: 10, cy: 60, cz: 9, ang: -2.2236, R: 149.807, H: 0, inited: true });
window.__cmShot2 = shot2Manual;
window.__cmShot2b = shot2EndManual;
window.__cmShot3 = shot3Manual;
window.__cmShot3b = shot3EndManual;
window.__cmShot4 = shot4Manual;
window.__cmShotJet = shotJetManual;
window.__cmShot5 = shot5Manual;
window.__cmShot5b = shot5EndManual;
window.__cmShot6 = shot6Manual;

// 2点間をゆっくり動くカメラ（演出家の基本：ゆっくりドリー＋パン）
function dolly({ from, to, fov = 50, easeFn = ease }) {
  return (t) => {
    const e = easeFn(t);
    return { pos: lerp3(from.pos, to.pos, e), look: lerp3(from.look, to.look, e), fov };
  };
}
// その場に止まって、見る先だけゆっくり動く（静かな芝居を見せるときに使う）
function still({ pos, lookFrom, lookTo, fov = 50, easeFn = ease }) {
  return (t) => ({ pos, look: lerp3(lookFrom, lookTo, easeFn(t)), fov });
}

// ルート（PC_Rig_Root）の移動をアニメから消す（main.js と同じ処理）。
// これをしないと歩きクリップ自体が前進し続け、ループの継ぎ目でポーズが大きく崩れて見える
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

const WINDMILL_SPEED = 0.5;   // 風車の羽根（main.js と同じ値）
function takeWindmillRotor(root) {
  root.updateMatrixWorld(true);
  const parts = [];
  root.traverse((o) => { if (/^WM_(Hub|Sail\d)$/.test(o.name)) parts.push(o); });
  const hub = parts.find((o) => o.name === 'WM_Hub');
  const pivot = new THREE.Group();
  pivot.name = 'WM_Rotor';
  if (hub) hub.getWorldPosition(pivot.position);
  pivot.updateMatrixWorld();
  for (const o of parts) {
    pivot.attach(o);
    o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  }
  return pivot;
}

function clipsFromExtras(root, clips) {
  const all = new THREE.AnimationClip('all', -1, clips.flatMap((c) => c.tracks));
  const ranges = JSON.parse(root.userData.clips || '{}');
  const out = {};
  for (const [name, [a, b]] of Object.entries(ranges)) out[name] = THREE.AnimationUtils.subclip(all, name, a, b, ANIM_FPS);
  return out;
}

function castShadows(root) {
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
}

// ---- 組み立て ----
async function main() {
  const g = await loadAll();
  loadingEl.remove();

  // 町（復興済みの見た目のまま使う。廃墟の重ね合わせは行わない）
  const town = g.town.scene;
  castShadows(town);
  fixColors(town);
  town.traverse((o) => { if (o.isMesh && isWater(o.material)) makeWater(o.material); });
  scene.add(town);
  const windmill = takeWindmillRotor(town);
  scene.add(windmill);
  const distant = g.distant.scene;
  distant.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  fixColors(distant);
  scene.add(distant);
  town.updateMatrixWorld(true);

  // メカ（ふわお搭乗）：歩きクリップだけ取り出して、必要なシーンで再生する
  const model = g.pancannon.scene;
  castShadows(model);
  model.traverse((o) => { if (/^FX_/.test(o.name)) o.visible = false; });
  const mechaMixer = new THREE.AnimationMixer(model);
  const allClips = new THREE.AnimationClip('all', -1, g.pancannon.animations.flatMap((c) => c.tracks));
  const walkClip = THREE.AnimationUtils.subclip(allClips, 'walk', 1, 97, ANIM_FPS);
  stripRootMotion(walkClip, [0, 2]);   // その場で足踏み（上下の弾みは残す）。移動はコードで行う
  const walkAction = mechaMixer.clipAction(walkClip);
  walkAction.play();
  const fireClip = THREE.AnimationUtils.subclip(allClips, 'fire', 100, 170, ANIM_FPS);
  const fireAction = mechaMixer.clipAction(fireClip);
  fireAction.setLoop(THREE.LoopOnce, 1);
  fireAction.clampWhenFinished = true;
  const muzzle = model.getObjectByName('PC_Muzzle');

  // ジェット飛行（#5 用）：姿勢クリップと、炎・煙クリップ（常にループ）を分けて持つ（main.js と同じ切り出し方）
  const jetClipRaw = THREE.AnimationUtils.subclip(allClips, 'jet', JET_START, 302, ANIM_FPS);
  stripRootMotion(jetClipRaw, [0, 1, 2]);   // 位置はコードで動かす
  const isJetFx = (t) => t.name.startsWith('FX_Jet') || t.name.startsWith('FX_Smoke');
  const jetFxClip = new THREE.AnimationClip('jetFx', jetClipRaw.duration, jetClipRaw.tracks.filter(isJetFx));
  jetClipRaw.tracks = jetClipRaw.tracks.filter((t) => !isJetFx(t));
  const jetAction = mechaMixer.clipAction(jetClipRaw);
  jetAction.setLoop(THREE.LoopRepeat, Infinity);
  const jetFxAction = mechaMixer.clipAction(jetFxClip);
  jetFxAction.setLoop(THREE.LoopRepeat, Infinity);
  // 炎・煙のメッシュは読み込み時に全部非表示にしているので、このシーンの間だけ見せる
  const jetFxMeshes = [];
  model.traverse((o) => { if (/^FX_Jet|^FX_Smoke/.test(o.name)) jetFxMeshes.push(o); });

  scene.add(model);
  model.visible = false;

  // ひとりのふわお（工房の作業台の上。メカには乗っていない）
  const workshop = g.workshop.scene;
  castShadows(workshop);
  scene.add(workshop);
  workshop.updateMatrixWorld(true);
  const standTop = workshop.getObjectByName('WI_Stand_Top');
  const soloFuwao = new THREE.Group();
  const soloBody = model.getObjectByName('MP_Rig').clone(true);
  soloBody.position.set(0, 0, 0);
  castShadows(soloBody);
  soloFuwao.add(soloBody);
  if (standTop) standTop.getWorldPosition(soloFuwao.position);
  soloFuwao.rotation.y = Math.PI * 0.15;
  scene.add(soloFuwao);
  workshop.visible = false;

  // ボス（アラシ）
  const bossRoot = g.germboss.scene;
  castShadows(bossRoot);
  const bossMixer = new THREE.AnimationMixer(bossRoot);
  const bossRig = bossRoot.getObjectByName('GB_Root') || bossRoot;
  const bossClips = clipsFromExtras(bossRig, g.germboss.animations);
  const bossActions = {};
  for (const [name, clip] of Object.entries(bossClips)) {
    const a = bossMixer.clipAction(clip);
    if (name !== 'idle') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    bossActions[name] = a;
  }
  bossActions.idle?.play();
  const BOSS_POS = [88, 0, 22], BOSS_YAW = -Math.PI / 2;
  bossRoot.position.set(BOSS_POS[0], groundY(town, BOSS_POS[0], BOSS_POS[2], 14), BOSS_POS[2]);
  bossRoot.rotation.y = BOSS_YAW;
  scene.add(bossRoot);
  bossRoot.visible = false;

  // 住民（おじいちゃん・女の子・おばあちゃん）
  function makeResident(gltf, x, z, rotY) {
    const root = cloneSkinned(gltf.scene);
    root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
    root.position.set(x, groundY(town, x, z, 0), z);
    root.rotation.y = rotY;
    scene.add(root);
    const mixer = new THREE.AnimationMixer(root);
    const clip = (name) => THREE.AnimationClip.findByName(gltf.animations, name);
    const idle = clip('Idle') && mixer.clipAction(clip('Idle'));
    const hungryIdle = clip('Hungry') && mixer.clipAction(clip('Hungry'));
    const faceSmile = clip('Face_Smile') && mixer.clipAction(clip('Face_Smile'));
    const faceSad = clip('Face_Sad') && mixer.clipAction(clip('Face_Sad'));
    const joy = clip('Joy') && mixer.clipAction(clip('Joy'));
    const eat = clip('Eat') && mixer.clipAction(clip('Eat'));
    for (const a of [joy, eat]) if (a) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    idle?.play();
    return {
      root, mixer, idle, hungryIdle, faceSmile, faceSad, joy, eat,
      setHappy(on) {
        if (on) { hungryIdle?.stop(); idle?.play(); faceSad?.stop(); faceSmile?.reset().play(); }
        else { idle?.stop(); hungryIdle?.play(); faceSmile?.stop(); faceSad?.reset().play(); }
      },
      playJoy() { if (joy) { idle?.stop(); joy.reset().play(); } },
      playEat() { if (eat) { idle?.stop(); eat.reset().play(); } },
    };
  }
  const grandpa = makeResident(g.grandpa, 15, 7.5, Math.PI * 0.7);
  const girl = makeResident(g.girl, 6, 8, -Math.PI * 0.3);
  const grandma = makeResident(g.grandma, 5, 7, Math.PI * 0.2);
  for (const r of [grandpa, girl, grandma]) r.root.visible = false;

  // パン（住民のそばに置く。メカの砲弾用の大きさ（BREAD_SCALE=2）ではなく、人物サイズに合わせる）
  const bread = g.bread.scene;
  castShadows(bread);
  bread.scale.setScalar(1.2);
  scene.add(bread);
  bread.visible = false;

  const actors = {
    town, distant, model, mechaMixer, walkAction, fireAction, muzzle, soloFuwao, workshop, bossRoot, bossMixer,
    bossActions, grandpa, girl, grandma, bread, windmill,
    jetAction, jetFxAction, jetFxMeshes,
  };

  // シーンを切り替えて初めて使う値・マテリアル（朝夕以外の daytime.set や、#2以降のFOVなど）は、
  // 最初にそれを使うシーン切り替えの瞬間にまとめて準備が走り、一瞬ガタつく（#5の冒頭が
  // ガタつくのはこれが原因で、実際には「シーンを切り替えて初めて」起きる現象なので、
  // 他のシーンを経由せずいきなり#5から見ると、そのガタつきが#5の冒頭に出てしまう）。
  // そのため本番と同じ手順ですべてのシーンを一度ずつ無音で流し、表示前にあらかじめ準備しておく
  const culledMeshes = [];
  scene.traverse((o) => { if (o.isMesh && o.frustumCulled) { culledMeshes.push(o); o.frustumCulled = false; } });
  for (const shot of buildShots(actors)) {
    const cur = shot.setup();
    camera.fov = shot.fov;
    camera.updateProjectionMatrix();
    const cam = cur.camera(0);
    camera.position.set(...cam.pos);
    camera.lookAt(...cam.look);
    cur.update?.(0.016, 0);
    style.render();
  }
  for (const o of culledMeshes) o.frustumCulled = true;

  window.__cm = actors;
  window.__cmView = { camera, renderer, style };
  startPlayback(actors);
}

// ---- 絵コンテ #1〜#7 ----
function buildShots(a) {
  const hideAll = () => {
    daytime.set(17.5);   // 既定は夕焼け（#3だけ朝の光に上書きする）
    a.town.visible = true;
    a.distant.visible = true;
    a.model.visible = false;
    a.model.rotation.x = 0;   // ジェットシーンの機首上げ姿勢が次のシーンに残らないようにリセット
    a.workshop.visible = false;
    a.soloFuwao.visible = false;
    a.bossRoot.visible = false;
    a.bread.visible = false;
    for (const r of [a.grandpa, a.girl, a.grandma]) r.root.visible = false;
    for (const o of a.jetFxMeshes) o.visible = false;
    a.jetAction.stop();
    a.jetFxAction.stop();
    // #5(ジェット)では歩きからジェットへ少しずつウェイトを移すため、#5を見た後だと
    // walkActionの重みが下がったまま残り、次に#3などへ来たときに歩かない（ことがある）
    // 原因になっていた。シーンが変わるたびに必ずフルの重みへ戻しておく
    a.walkAction.setEffectiveWeight(1);
  };

  return [
    // #1 「ひとりで、戦い続けてきた。小さなヒーローがいた。」：山の木の上に乗ったふわお。
    // 位置・カメラの3つのキーフレーム（開始・中間・終了）はユーザーが手動調整して確定済み
    // （shot1Manual=開始、MID=中間（3秒）、END=終了（シーン終わり20秒））
    {
      name: '#1 木の上から町を見下ろす', duration: 20, fov: 42,
      setup() {
        hideAll();
        a.town.visible = true;
        a.distant.visible = true;
        a.soloFuwao.visible = true;
        const m = shot1Manual;
        a.soloFuwao.position.set(m.fx, m.fy, m.fz);
        a.soloFuwao.rotation.y = m.frot;
        followShadow(a.soloFuwao.position);
        const MID = { ang: 2.350, R: 6.00, H: 1.60, lookDrop: 0.20 };
        const END = { ang: 3.500, R: 6.00, H: 1.60, lookDrop: 0.20 };
        const DURATION = 20, MID_SECONDS = 3;
        return {
          camera: (u) => {
            const p = a.soloFuwao.position;
            const tSec = u * DURATION;
            let ang, R, H, lookDrop;
            if (tSec <= MID_SECONDS) {
              const e = ease(tSec / MID_SECONDS);
              ang = lerp(m.ang, MID.ang, e);
              R = lerp(m.R, MID.R, e);
              H = lerp(m.H, MID.H, e);
              lookDrop = lerp(m.lookDrop, MID.lookDrop, e);
            } else {
              const e2 = (tSec - MID_SECONDS) / (DURATION - MID_SECONDS);
              ang = lerp(MID.ang, END.ang, e2);
              R = lerp(MID.R, END.R, e2);
              H = lerp(MID.H, END.H, e2);
              lookDrop = lerp(MID.lookDrop, END.lookDrop, e2);
            }
            return {
              pos: [p.x + R * Math.sin(ang), p.y + H, p.z + R * Math.cos(ang)],
              look: [p.x, p.y - lookDrop, p.z],
              fov: 42,
            };
          },
        };
      },
    },
    // #2 「町は、ヨゴレに蝕まれていく。ふわおの特殊な製法のパンだけが、町民を救う。」：
    // 斜め上のカメラアングルから、ふわお（メカ）がパンを発射し、女の子が食べて喜ぶ
    {
      name: '#2 パンが町を救う', duration: 20, fov: 45,
      setup() {
        hideAll();
        daytime.set(8.0);   // このシーンも朝の光
        a.girl.root.visible = true;
        a.girl.setHappy(false);
        a.model.visible = true;
        a.bread.visible = false;

        const gp = a.girl.root.position;
        const mx = gp.x + 4.5, mz = gp.z - 3.5;
        const my = groundY(a.town, mx, mz, gp.y);
        a.model.position.set(mx, my, mz);
        a.model.rotation.y = Math.atan2(gp.x - mx, gp.z - mz);   // 女の子のほうを向く
        a.girl.root.rotation.y = Math.atan2(mx - gp.x, mz - gp.z);   // 女の子もふわおのほうを向く
        a.walkAction.stop();
        a.fireAction.reset().play();
        followShadow(gp);

        // 発射アニメの実際のマズルフレームに合わせてパンを出す（main.js と同じ判定）
        const muzzleFrame = a.muzzle.userData.spawn_frame || 110;
        const FIRE_AT = (muzzleFrame - 100) / ANIM_FPS;
        let fired = false, arrived = false, happy = false, breadVel = null, eatT = 0;
        // main.js の発射物理そのままだとCM用のじっくり見せるカットには速すぎるため、ゆっくり山なりに飛ばす
        const BREAD_SPEED = 5, BREAD_LIFT = 1.4, BREAD_GRAVITY = 2.2;

        // メカの真後ろから、発射方向の先にいる女の子を見通すアングル（何をしているか分かりやすい構図）
        const dx = gp.x - mx, dz = gp.z - mz;
        const dlen = Math.hypot(dx, dz);
        const dirx = dx / dlen, dirz = dz / dlen;
        return {
          camera: (u) => {
            // イーズイン(2乗)だと最初の数秒がほぼ止まって見える＝発射アニメの間カメラが動かないように見えるので、ここは等速で最初から動かす
            const camA = orbitCam(shot2Manual, 45), camB = orbitCam(shot2EndManual, 45);
            return { pos: lerp3(camA.pos, camB.pos, u), look: lerp3(camA.look, camB.look, u), fov: 45 };
          },
          update(dt) {
            a.mechaMixer.update(dt);
            a.girl.mixer.update(dt);
            if (a.fireAction.time >= FIRE_AT && !fired) {
              fired = true;
              a.bread.visible = true;
              a.bread.position.copy(a.muzzle.getWorldPosition(new THREE.Vector3()));
              breadVel = new THREE.Vector3(dirx, 0, dirz).multiplyScalar(BREAD_SPEED);
              breadVel.y = BREAD_LIFT;
            }
            if (fired && !arrived) {
              breadVel.y -= BREAD_GRAVITY * dt;
              a.bread.position.addScaledVector(breadVel, dt);
              a.bread.rotation.x += dt * 8;
              if (a.bread.position.distanceTo(new THREE.Vector3(gp.x, gp.y + 1.0, gp.z)) < 1.1) {
                arrived = true;
                a.bread.visible = false;
                a.girl.playEat();   // まず食べるモーション。喜ぶのはそれが終わってから
              }
            }
            if (arrived && !happy) {
              eatT += dt;
              if (eatT >= (a.girl.eat?.getClip().duration ?? 1.7)) {
                happy = true;
                a.girl.setHappy(true);
                a.girl.playJoy();
              }
            }
          },
        };
      },
    },
    // #3 「メカに乗り込み、住民を飢えから救え！」：復興した町を、メカで進む（朝の風景）
    {
      name: '#3 メカで進む', duration: 20, fov: 55,
      setup() {
        hideAll();
        daytime.set(8.0);   // このシーンだけ朝の光
        a.model.visible = true;
        // 橋の上はアーチ部分の出っ張りに足がめり込んで見えるため、橋を渡り終えた先の通り（TW_Road_W）を歩かせる
        // 足の接地はこの道だけを見る（物干しなど宙に浮いた小物を拾うと高さが飛ぶため）
        const roadW = a.town.getObjectByName('TW_Road_W');
        const roadZ = 6, xStart = 12, xEnd = 5;
        a.model.position.set(xStart, groundY(roadW, xStart, roadZ, 0), roadZ);
        a.model.rotation.y = -Math.PI / 2;   // -X向き＝歩く方向
        a.fireAction.stop();   // シーン2の発射ポーズが残ったままだと歩きと混ざって姿勢が崩れる
        a.walkAction.reset().play();
        // 本編の歩行速度（WALK_SPEED=2.2）と、以前の超スロー移動（0.35）のちょうど中間くらいの速さにする。
        // 歩数（timeScale）も同じ比率で合わせ、足が滑って見えないようにする
        const WALK_SPEED_CM = 1.2, WALK_ANIM_RATE_CM = 1.75 * (WALK_SPEED_CM / 2.2);
        a.walkAction.timeScale = WALK_ANIM_RATE_CM;
        let x = xStart, arrived = false;
        followShadow(a.model.position);
        return {
          camera: (u) => {
            const camA = orbitCam(shot3Manual, 55), camB = orbitCam(shot3EndManual, 55);
            const e = ease(u);
            return { pos: lerp3(camA.pos, camB.pos, e), look: lerp3(camA.look, camB.look, e), fov: 55 };
          },
          update(dt) {
            a.mechaMixer.update(dt);
            // 到着後も脚を止めず足踏みを続ける（カメラはこの後も20秒間ドリーし続けるため、
            // 歩きを止めて静止ポーズのままにすると不自然に固まって見える）
            if (!arrived) {
              x -= WALK_SPEED_CM * dt;
              if (x <= xEnd) { x = xEnd; arrived = true; }
            }
            a.model.position.x = x;
            a.model.position.y = groundY(roadW, x, roadZ, a.model.position.y);
          },
        };
      },
    },
    // #4 「立ちはだかる、巨大ボス、アラシ。」：本編の出現演出をそのまま再現
    // （空から落ちる→地面にめりこみ土煙と画面ゆれ→浮かび上がる→爪をたたきつけて威嚇。カメラも本編と同じ3カットの切り替え）
    {
      name: '#4 巨大ボス、アラシ', duration: 11, fov: 58,
      setup() {
        hideAll();
        a.bossRoot.visible = true;
        followShadow(a.bossRoot.position);
        const BODY_Y = 14, SINK = 8;   // 本編の BOSSES[0]（GB_Root）と同じ値
        const FALL_FROM = 1.0, LAND = 2.7, FALL_H = 170, RISE = [5.2, 7.6], SLAM = 7.7, END = 10.4;
        const home = a.bossRoot.position.clone();
        const yaw = a.bossRoot.rotation.y;
        const out = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));   // 町から外へ向く向き
        const side = new THREE.Vector3(-out.z, 0, out.x);
        const _il = new THREE.Vector3(), _target = new THREE.Vector3();
        // 本編と同じ、体が木や建物に隠れない位置をさがすカメラ配置（町の側・低い位置から見上げる）
        const findCam = (back, s0, up, bodyY) => {
          const tries = [];
          for (const dh of [0, 3, 7]) for (const db of [0, -6, 8]) for (const ds of [0, 7, -7, 14, -14, 21, -21]) tries.push([ds, db, dh]);
          let first = null;
          for (const [ds, db, dh] of tries) {
            const p = home.clone().addScaledVector(out, -(back + db)).addScaledVector(side, s0 + ds);
            p.y = Math.max(groundY(a.town, p.x, p.z, home.y), home.y) + up + dh;
            first ||= p;
            const blocked = [[0, 0], [-9, 0], [9, 0], [0, 9], [-6, -4], [6, -4]].some(([sx, sy]) => {
              _target.set(home.x, home.y + bodyY + sy, home.z).addScaledVector(side, sx);
              const dir = _target.clone().sub(p);
              const len = dir.length();
              raycaster.set(p, dir.normalize());
              raycaster.far = Math.max(0.01, len - 3);
              const hit = raycaster.intersectObject(a.town, true)[0];
              raycaster.far = 800;
              return !!hit;
            });
            if (!blocked) return p;
          }
          return first;
        };
        const camA = findCam(48, 22, 2.5, BODY_Y);
        const camB = findCam(38, -12, 1.2, BODY_Y - SINK);
        const camC = findCam(34, 3, 1.5, BODY_Y);
        const mkDustRing = (color, size) => {
          const mesh = new THREE.Mesh(new THREE.RingGeometry(0.55, 1, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
          mesh.rotation.x = -Math.PI / 2;
          mesh.position.copy(home).setY(home.y + 0.6);
          mesh.userData.size = size;
          mesh.visible = false;
          scene.add(mesh);
          return mesh;
        };
        const mkDustCloud = () => {
          const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xcdb89a, transparent: true, opacity: 0.7, depthWrite: false }));
          mesh.position.copy(home);
          mesh.visible = false;
          scene.add(mesh);
          return mesh;
        };
        const p = a.bossRoot.position;
        a.bossActions.idle?.stop();
        let t = 0, landed = false, slammed = false, quake = 0;
        const dust = [];
        const cutB = { done: false }, cutC = { done: false };
        const curPos = camA.clone();
        const curLook = home.clone().setY(home.y + FALL_H * 0.6);
        let curFov = 58;
        const camShake = new THREE.Vector3();
        const _shotPos = new THREE.Vector3(), _shotDir = new THREE.Vector3();
        return {
          camera: () => {
            const m = shot4Manual;
            _shotPos.copy(curPos).add(camShake);
            _shotDir.copy(_shotPos).sub(curLook);
            const dist = Math.max(0.1, _shotDir.length() + m.R);
            _shotDir.normalize();
            const cosA = Math.cos(m.ang), sinA = Math.sin(m.ang);
            const rx = _shotDir.x * cosA - _shotDir.z * sinA;
            const rz = _shotDir.x * sinA + _shotDir.z * cosA;
            const pos = curLook.clone().addScaledVector(new THREE.Vector3(rx, _shotDir.y, rz), dist);
            pos.x += m.cx; pos.y += m.H + m.cy; pos.z += m.cz;
            return {
              pos: [pos.x, pos.y, pos.z],
              look: [curLook.x, curLook.y - m.lookDrop, curLook.z],
              fov: curFov,
            };
          },
          update(dt) {
            a.bossMixer.update(dt);
            t += dt;
            quake *= Math.exp(-2.5 * dt);
            if (!landed) {
              const u = THREE.MathUtils.clamp((t - FALL_FROM) / (LAND - FALL_FROM), 0, 1);
              p.y = home.y + FALL_H - (FALL_H + SINK) * u * u;
              a.bossRoot.scale.set(1 - 0.08 * u, 1 + 0.12 * u, 1 - 0.08 * u);
              if (t >= LAND) {
                landed = true;
                p.y = home.y - SINK;
                quake = 2.2;
                dust.push({ mesh: mkDustRing(0xd9c6a5, 55), tt: 0, life: 1.6 });
                dust.push({ mesh: mkDustRing(0xb9a284, 34), tt: -0.15, life: 1.4 });
                dust.push({ mesh: mkDustCloud(), tt: 0, life: 2.4, cloud: true });
              }
            } else {
              const s2 = t - LAND;
              const w = Math.exp(-2.2 * s2) * Math.cos(s2 * 9);
              a.bossRoot.scale.set(1 + 0.22 * w, 1 - 0.3 * w, 1 + 0.22 * w);
              const r = THREE.MathUtils.smootherstep(t, RISE[0], RISE[1]);
              const bob = Math.sin(Math.max(0, t - RISE[0]) * 3) * 0.4 * r * (1 - THREE.MathUtils.smoothstep(t, RISE[1], RISE[1] + 1));
              p.y = home.y - SINK * (1 - r) + bob;
              a.bossRoot.rotation.z = Math.sin(t * 1.7) * 0.2 * r * (1 - r);
            }
            if (!slammed && t >= SLAM) {
              slammed = true;
              a.bossActions.attack_slam?.reset().play();
            }
            if (slammed && (a.bossActions.attack_slam?.time ?? 0) >= 0.9 && quake < 1.2) quake = 1.2;
            for (const d of dust) {
              d.tt += dt;
              const u = THREE.MathUtils.clamp(d.tt / d.life, 0, 1);
              if (d.cloud) {
                const k = 1 - Math.pow(1 - u, 3);
                d.mesh.scale.set(6 + 30 * k, 3 + 14 * k, 6 + 30 * k);
                d.mesh.material.opacity = 0.7 * (1 - u);
              } else {
                const k = 1 - Math.pow(1 - u, 2);
                d.mesh.scale.setScalar(Math.max(0.01, d.mesh.userData.size * k));
                d.mesh.material.opacity = 0.85 * (1 - u);
              }
              d.mesh.visible = d.tt > 0 && u < 1;
            }
            // カメラ：落ちてくる間は見上げ→着地後は寄る→威嚇でさらに寄る、の3カット（本編と同じ）
            _il.copy(p).setY(p.y + BODY_Y);
            if (t < LAND + 0.9) {
              curPos.copy(camA);
              if (t > FALL_FROM - 0.2) curLook.lerp(_il, 1 - Math.exp(-6 * dt));
              curFov = t < LAND ? 58 : 58 + 10 * Math.exp(-4 * (t - LAND));
            } else if (t < SLAM - 0.2) {
              const u = THREE.MathUtils.smoothstep(t, LAND + 0.9, SLAM - 0.2);
              curPos.copy(camB).lerp(home, 0.22 * u);
              if (!cutB.done) { cutB.done = true; curLook.copy(_il); }
              curLook.lerp(_il, 1 - Math.exp(-4 * dt));
              curFov = 48 + 8 * u;
            } else {
              const u = THREE.MathUtils.smoothstep(t, SLAM - 0.2, END);
              curPos.copy(camC).lerp(home, 0.12 * u);
              if (!cutC.done) { cutC.done = true; curLook.copy(_il); }
              curLook.lerp(_il, 1 - Math.exp(-4 * dt));
              curFov = 62;
            }
            const s = t * 7;
            camShake.set(
              quake > 0.01 ? Math.sin(s * 1.3) * 0.35 * quake : 0,
              quake > 0.01 ? Math.sin(s * 1.9 + 2) * 0.35 * quake : 0,
              quake > 0.01 ? Math.sin(s * 1.1 + 4) * 0.35 * quake * 0.6 : 0,
            );
          },
        };
      },
    },
    // #5（新規）「その力を振り絞り、ジェットで空へ！」：炎を噴かしながら町の上空を駆け抜ける爽快カット。
    // メカはその場に置くのではなく飛行経路に沿って移動させ、カメラは常にメカの背後・上空から追いかける（チェイスカム）
    {
      name: '#5 ジェットで空を翔ける', duration: 7, fov: 45,
      setup() {
        hideAll();
        a.model.visible = true;
        a.fireAction.stop();
        for (const o of a.jetFxMeshes) o.visible = true;
        // 点火フレーム(236)は本編でも継ぎ目のポーズが前後と合っておらず、いきなり全ウェイトで
        // 出すとその場だけ一瞬ガタつく（本編ではジャンプ→噴射の切り替わりで同じ継ぎ目を通るが、
        // jetWeight を徐々に上げる形でブレンドして目立たなくしている）。
        // CM側も同じように、直前のポーズ(歩き終わりの静止姿勢)からジェットへ徐々にウェイトを移す
        a.walkAction.enabled = true;
        a.walkAction.paused = false;
        a.walkAction.setEffectiveWeight(1);
        a.jetAction.reset().play().setEffectiveWeight(0);
        a.jetFxAction.reset().play();
        // ゲーム内の updatePlayer() のジェット物理をそのまま移植（水平：JET_ACCEL で加速、
        // 垂直：最初は少し沈み、あおられて徐々に上昇、5秒を過ぎるとさらに上昇。機首もそれに応じて上がる）
        const heading = -2.45;   // 町の広場からヨゴレの丘（開けた空）へ向かう固定の進行方向
        // 屋根の間の低空から始めるとカメラ（チェイスカム）が屋根に埋まるため、すでに屋根より高い位置から始める
        // （屋根をすり抜けて見えるとの指摘を受け、さらに高めに調整）
        const pos = new THREE.Vector3(18, 27, 10);
        let jetTime = 0, jetSpeed = 0, velY = 0, tilt = 0, jetWeight = 0;
        a.model.position.copy(pos);
        a.model.rotation.set(0, heading, 0);
        followShadow(a.model.position);
        return {
          camera: () => {
            const p = a.model.position, m = shotJetManual, ang = a.model.rotation.y + m.ang;
            return {
              pos: [p.x + m.R * Math.sin(ang), p.y + m.H, p.z + m.R * Math.cos(ang)],
              look: [p.x, p.y - m.lookDrop, p.z],
              fov: 45,
            };
          },
          update(dt) {
            jetTime += dt;
            // フレーム送り：236→253で点火、以降は253〜283(30フレーム)だけを繰り返す。
            // 本編のソース(main.js)は252〜282をループ境界にしていたが、実際のボーンの
            // ポーズを比較すると252と282は完全には一致しておらず(ズレ量0.13)、
            // 253と283が完全に一致する(ズレ0)本当の継ぎ目だった。本編側の1フレームずれた
            // ミスをそのまま移植していたのが、ループのたびに起きていたガタつきの原因
            const f = 236 + jetTime * ANIM_FPS;
            const frame = f < 253 ? f : 253 + ((f - 253) % 30);
            a.jetAction.time = (frame - JET_START) / ANIM_FPS;
            a.jetFxAction.time = a.jetAction.time;
            // 本編と同じ重み(blend=1-exp(-12*dt))で歩きからジェットへ滑らかに移す
            jetWeight += (1 - jetWeight) * (1 - Math.exp(-12 * dt));
            a.jetAction.setEffectiveWeight(jetWeight);
            a.walkAction.setEffectiveWeight(1 - jetWeight);
            if (jetWeight > 0.999 && a.walkAction.enabled) a.walkAction.stop();
            a.mechaMixer.update(dt);
            jetSpeed += (JET_SPEED - jetSpeed) * (1 - Math.exp(-JET_ACCEL * dt));
            const t = THREE.MathUtils.smoothstep(jetTime, JET_RISE_DELAY, JET_RISE_DELAY + JET_RISE_TIME);
            const lift = t * JET_RISE_MAX * (jetSpeed / JET_SPEED);
            const climb = THREE.MathUtils.smoothstep(jetTime, JET_CLIMB_FROM, JET_CLIMB_FROM + JET_CLIMB_TIME)
              * JET_CLIMB_MAX * (jetSpeed / JET_SPEED);
            const target = lift + climb - JET_SINK * (1 - t);
            velY += (target - velY) * (1 - Math.exp(-3 * dt));
            tilt = JET_TILT * lift / JET_RISE_MAX + JET_CLIMB_TILT * climb / JET_CLIMB_MAX;
            pos.x += Math.sin(heading) * jetSpeed * dt;
            pos.z += Math.cos(heading) * jetSpeed * dt;
            pos.y += velY * dt;
            a.model.position.copy(pos);
            a.model.rotation.x += (-tilt - a.model.rotation.x) * (1 - Math.exp(-3 * dt));
            followShadow(a.model.position);
          },
        };
      },
    },
    // #6 「独自のトゥーンシェーディングが描く、小さな、それでも心がキュッとする物語。」：
    // 人物は出さず、#1と同じく夜の町並みだけを見せる背景カット（通りをゆっくりドリー）
    {
      name: '#6 トゥーンシェーディングの世界観', duration: 20, fov: 38,
      setup() {
        hideAll();
        daytime.set(21.0);   // このシーンだけ夜
        return {
          camera: (u) => {
            const camA = orbitCam(shot5Manual, 38), camB = orbitCam(shot5EndManual, 38);
            const e = ease(u);
            return { pos: lerp3(camA.pos, camB.pos, e), look: lerp3(camA.look, camB.look, e), fov: 38 };
          },
        };
      },
    },
    // #7 月が見える夜の遠景（#6の続きの夜カット。町を遠くから見渡し、月を見せる）
    {
      name: '#7 月が見える夜の遠景', duration: 20, fov: 50,
      setup() {
        hideAll();
        daytime.set(21.0);   // このシーンも夜
        return {
          // 中心点・距離・高さは固定のまま、角度だけゆっくり回り込む（ぐるっと回る感じ）
          camera: (u) => orbitCam({ ...shot6Manual, ang: shot6Manual.ang + lerp(0, 0.8, ease(u)) }, 50),
        };
      },
    },
  ];
}

// ---- 再生 ----
function startPlayback(a) {
  const SHOTS = buildShots(a);
  let index = 0, t = 0, paused = false, cur = null, uiHidden = false;
  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;left:8px;bottom:8px;color:#fff;background:rgba(0,0,0,.55);'
    + 'font:12px/1.5 monospace;padding:8px 10px;white-space:pre;display:none;z-index:10;';
  document.body.appendChild(panel);
  function shot1PanelText() {
    const m = shot1Manual;
    return `#1 手動調整（1キーでこのシーンへ）\n`
      + `位置 WASD / 高さ Z,X : fx=${m.fx.toFixed(2)} fy=${m.fy.toFixed(2)} fz=${m.fz.toFixed(2)}\n`
      + `向き Q,E              : frot=${m.frot.toFixed(3)}\n`
      + `カメラ角度 ←,→        : ang=${m.ang.toFixed(3)}\n`
      + `カメラ高さ ↑,↓        : H=${m.H.toFixed(2)}\n`
      + `カメラ距離 PgUp,PgDn  : R=${m.R.toFixed(2)}\n`
      + `注視点の下げ量 [ , ]  : lookDrop=${m.lookDrop.toFixed(2)}\n`
      + `(Shiftで細かく調整／Pでコンソールに値を出力)`;
  }
  const simpleManuals = {
    1: shot2Manual, 2: shot3Manual, 3: shot4Manual, 4: shotJetManual, 5: shot5Manual, 6: shot6Manual,
  };
  // #2,#3,#6（始点→終点のドリー）は2つの状態を持つので、Tabでどちらを編集中か切替
  const dualManuals = {
    1: { a: shot2Manual, b: shot2EndManual, labelA: '始点', labelB: '終点' },
    2: { a: shot3Manual, b: shot3EndManual, labelA: '始点', labelB: '終点' },
    5: { a: shot5Manual, b: shot5EndManual, labelA: '始点', labelB: '終点' },
  };
  const dualHalf = {};   // シーンindex -> 0(A編集中) / 1(B編集中)
  function activeManual(i) {
    const d = dualManuals[i];
    if (d) return (dualHalf[i] || 0) === 0 ? d.a : d.b;
    return simpleManuals[i];
  }
  // #1 と共通の操作系（中心点の移動 WASD/Z,X・カメラ角度 ←,→・高さ ↑,↓・距離 PgUp,PgDn・注視点の下げ量 [,]）
  function simplePanelText(i) {
    const m = activeManual(i);
    const d = dualManuals[i];
    const half = d ? `（${(dualHalf[i] || 0) === 0 ? d.labelA : d.labelB} / Tabで切替）` : '';
    return `#${i + 1} 手動調整（${i + 1}キーでこのシーンへ）${half}\n`
      + `中心点 WASD / 高さ Z,X : cx=${m.cx.toFixed(2)} cy=${m.cy.toFixed(2)} cz=${m.cz.toFixed(2)}\n`
      + `カメラ角度 ←,→        : ang=${m.ang.toFixed(3)}\n`
      + `カメラ高さ ↑,↓        : H=${m.H.toFixed(2)}\n`
      + `カメラ距離 PgUp,PgDn  : R=${m.R.toFixed(2)}\n`
      + `注視点の下げ量 [ , ]  : lookDrop=${m.lookDrop.toFixed(2)}\n`
      + `(Shiftで細かく調整／Pでコンソールに値を出力)`;
  }
  function enter(i) {
    index = ((i % SHOTS.length) + SHOTS.length) % SHOTS.length;
    t = 0;
    cur = SHOTS[index].setup();
    camera.fov = SHOTS[index].fov;
    camera.updateProjectionMatrix();
    updatePanelVisibility();
    updateDebugBar();
  }
  // 録画時は H キーで操作メニュー（上のボタン列・手動調整パネル）をまとめて隠せる
  function updatePanelVisibility() {
    if (uiHidden) { panel.style.display = 'none'; return; }
    if (index === 0) { panel.style.display = 'block'; panel.textContent = shot1PanelText(); }
    else if (simpleManuals[index]) { panel.style.display = 'block'; panel.textContent = simplePanelText(index); }
    else panel.style.display = 'none';
  }

  // デバッグ用：シーンスキップ操作（スマホなどキーボードが無い端末向けのタッチボタン）
  const bar = document.createElement('div');
  bar.style.cssText = 'position:fixed;left:0;right:0;top:0;display:flex;align-items:center;justify-content:center;'
    + 'gap:8px;padding:8px;z-index:20;font:14px/1 sans-serif;';
  const btnStyle = 'background:rgba(0,0,0,.6);color:#fff;border:1px solid rgba(255,255,255,.4);'
    + 'border-radius:6px;padding:10px 14px;font:14px/1 sans-serif;';
  function makeButton(label, onClick) {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = btnStyle;
    b.addEventListener('click', onClick);
    return b;
  }
  const label = document.createElement('span');
  label.style.cssText = 'color:#fff;background:rgba(0,0,0,.6);border-radius:6px;padding:10px 12px;min-width:7em;text-align:center;';
  const playBtn = makeButton('⏸', () => { paused = !paused; playBtn.textContent = paused ? '▶' : '⏸'; });
  bar.append(
    makeButton('◀ 前', () => enter(index - 1)),
    playBtn,
    makeButton('次 ▶', () => enter(index + 1)),
    makeButton('⟲ 頭', () => { t = 0; }),
    label,
  );
  document.body.appendChild(bar);
  function updateDebugBar() {
    label.textContent = `${index + 1}/${SHOTS.length} ${SHOTS[index].name}`;
    playBtn.textContent = paused ? '▶' : '⏸';
    bar.style.display = uiHidden ? 'none' : 'flex';
  }
  enter(0);

  // 携帯などキーボードが無い端末向け：画面を素早く2回タップでも H キーと同じくパネルを隠す・戻すができるようにする
  // （ボタン列・手動調整パネルの上でのタップは対象外。ダブルタップ標準のズームは邪魔になるので打ち消す）
  let lastTapTime = 0;
  window.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'touch' || bar.contains(e.target) || panel.contains(e.target)) return;
    const now = performance.now();
    if (now - lastTapTime < 350) {
      e.preventDefault();
      uiHidden = !uiHidden; updateDebugBar(); updatePanelVisibility();
      lastTapTime = 0;
    } else {
      lastTapTime = now;
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') { paused = !paused; e.preventDefault(); updateDebugBar(); }
    else if (e.code === 'KeyR') t = 0;
    else if (e.code === 'KeyH') { uiHidden = !uiHidden; updateDebugBar(); updatePanelVisibility(); }
    else if (/^Digit[1-7]$/.test(e.code)) enter(Number(e.code.slice(5)) - 1);
    if (index === 0) {
      const m = shot1Manual;
      const big = e.shiftKey ? 0.05 : 0.5;
      const rot = e.shiftKey ? 0.01 : 0.05;
      let used = true;
      if (e.code === 'KeyW') m.fz -= big;
      else if (e.code === 'KeyS') m.fz += big;
      else if (e.code === 'KeyA') m.fx -= big;
      else if (e.code === 'KeyD') m.fx += big;
      else if (e.code === 'KeyZ') m.fy -= (e.shiftKey ? 0.05 : 0.2);
      else if (e.code === 'KeyX') m.fy += (e.shiftKey ? 0.05 : 0.2);
      else if (e.code === 'KeyQ') m.frot -= rot;
      else if (e.code === 'KeyE') m.frot += rot;
      else if (e.code === 'ArrowLeft') m.ang -= rot;
      else if (e.code === 'ArrowRight') m.ang += rot;
      else if (e.code === 'ArrowUp') m.H += (e.shiftKey ? 0.05 : 0.2);
      else if (e.code === 'ArrowDown') m.H -= (e.shiftKey ? 0.05 : 0.2);
      else if (e.code === 'PageUp') m.R += (e.shiftKey ? 0.05 : 0.2);
      else if (e.code === 'PageDown') m.R -= (e.shiftKey ? 0.05 : 0.2);
      else if (e.code === 'BracketLeft') m.lookDrop -= 0.1;
      else if (e.code === 'BracketRight') m.lookDrop += 0.1;
      else if (e.code === 'KeyP') console.log(JSON.stringify(m, null, 2));
      else used = false;
      if (used) {
        e.preventDefault();
        // 調整中にシーンの持ち時間が経過して自動的に次シーンへ進んでしまうと、
        // 操作している最中に別シーンのパラメータを触っているように見えてしまうため、
        // 手動調整のキーを押したら自動再生を止める
        if (!paused) { paused = true; updateDebugBar(); }
        panel.textContent = shot1PanelText();
      }
    }
    if (dualManuals[index] && e.code === 'Tab') {
      e.preventDefault();
      const half = (dualHalf[index] || 0) === 0 ? 1 : 0;
      dualHalf[index] = half;
      t = half === 0 ? 0 : SHOTS[index].duration - 0.01;   // 始点/終点のプレビューへ飛ぶ
      panel.textContent = simplePanelText(index);
    }
    if (simpleManuals[index]) {
      const m = activeManual(index);
      const big = e.shiftKey ? 0.05 : 0.5;
      const rot = e.shiftKey ? 0.01 : 0.05;
      let used = true;
      if (e.code === 'KeyW') m.cz -= big;
      else if (e.code === 'KeyS') m.cz += big;
      else if (e.code === 'KeyA') m.cx -= big;
      else if (e.code === 'KeyD') m.cx += big;
      else if (e.code === 'KeyZ') m.cy -= (e.shiftKey ? 0.05 : 0.2);
      else if (e.code === 'KeyX') m.cy += (e.shiftKey ? 0.05 : 0.2);
      else if (e.code === 'ArrowLeft') m.ang -= rot;
      else if (e.code === 'ArrowRight') m.ang += rot;
      else if (e.code === 'ArrowUp') m.H += (e.shiftKey ? 0.05 : 0.2);
      else if (e.code === 'ArrowDown') m.H -= (e.shiftKey ? 0.05 : 0.2);
      else if (e.code === 'PageUp') m.R += (e.shiftKey ? 0.05 : 0.2);
      else if (e.code === 'PageDown') m.R -= (e.shiftKey ? 0.05 : 0.2);
      else if (e.code === 'BracketLeft') m.lookDrop -= 0.1;
      else if (e.code === 'BracketRight') m.lookDrop += 0.1;
      else if (e.code === 'KeyP') console.log(JSON.stringify(m, null, 2));
      else used = false;
      if (used) {
        e.preventDefault();
        if (!paused) { paused = true; updateDebugBar(); }
        panel.textContent = simplePanelText(index);
      }
    }
  });
  let freeCam = null;   // デバッグ用：カメラを直接指定して固定する（null に戻すと通常のシーン演出に戻る）
  window.__cmPlayer = {
    enter, setPaused: (v) => { paused = v; }, setT: (v) => { t = v; },
    get index() { return index; }, get t() { return t; }, get paused() { return paused; },
    get shotName() { return SHOTS[index].name; },
    setFreeCam: (v) => { freeCam = v; }, get freeCam() { return freeCam; },
  };
  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    style.setSize();
  });

  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const shot = SHOTS[index];
    if (!paused) {
      t += dt;
      if (t > shot.duration) { enter(index + 1); }
    }
    if (freeCam) {
      camera.position.set(freeCam.pos[0], freeCam.pos[1], freeCam.pos[2]);
      if (freeCam.fov !== camera.fov) { camera.fov = freeCam.fov; camera.updateProjectionMatrix(); }
      camera.lookAt(freeCam.look[0], freeCam.look[1], freeCam.look[2]);
    } else {
      const u = Math.min(1, t / SHOTS[index].duration);
      // update()を先に実行してから camera() を読む（逆だとカメラは常に1フレーム前の
      // モデル位置を基準にしてしまい、#5のように毎フレーム移動するシーンを追いかける
      // チェイスカムだと、被写体だけ1コマ先にずれて見える＝ガタつきの原因になる）
      if (!paused) {
        cur.update?.(dt, u);
        waterUniforms.uTime.value += dt;
        time.value += dt;
        a.windmill.rotation.z += WINDMILL_SPEED * dt;
      }
      const cam = cur.camera(u);
      camera.position.set(cam.pos[0], cam.pos[1], cam.pos[2]);
      if (cam.fov !== camera.fov) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
      camera.lookAt(cam.look[0], cam.look[1], cam.look[2]);
    }
    style.render();
  }
  requestAnimationFrame(frame);
}

main().catch((e) => { loadingEl.textContent = `読み込みエラー: ${e.message}`; console.error(e); });
