// The 3D engine: renderer, frame loop, input, aim and world updates.
import * as THREE from 'three';
import { getItem, getModel, getPort, canPlace, devicePose, shopItems } from '../sim/index.js';
import { getSite } from '../content/index.js';
import { PAL, MAT, Builder, disposeTree } from './materials.js';
import { World } from './world.js';
import { DeviceLayer, modelObject, poseMatrix, faceGlow } from './devices.js';
import { CableLayer, cableEnd, buildPlug, moduleBody, tube } from './cables.js';
import { Player, EYE, CROUCH } from './player.js';
import { Picker, REACH } from './picking.js';
import { createAudio } from './audio.js';

// Colours pass through untouched up to 0.75; above that a soft shoulder keeps lit walls and labels from clipping.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  `vec3 CustomToneMapping( vec3 color ) {
    color *= toneMappingExposure;
    float peak = max( color.r, max( color.g, color.b ) );
    if ( peak < 0.75 ) return color;
    float n = 1.0 - 0.0625 / ( peak - 0.5 );
    color *= n / peak;
    return mix( color, vec3( n ), 1.0 - 1.0 / ( 0.12 * ( peak - n ) + 1.0 ) );
  }`,
);

const HOTKEYS = { KeyB: 'shop', KeyI: 'inventory', KeyJ: 'brief', KeyM: 'netmap', KeyK: 'codex', KeyT: 'terminal', KeyV: 'wifi', KeyR: 'results', KeyH: 'help' };
const same = (a, b) => a === b || (!!a && !!b && a.kind === b.kind && a.deviceId === b.deviceId && a.portId === b.portId && a.mountId === b.mountId && a.slot === b.slot && a.linkId === b.linkId);

/** Twelve bars round a box, for highlights. */
function boxFrame(w, h, d, t, color) {
  const b = new Builder('f');
  for (const a of [-1, 1]) for (const c of [-1, 1]) {
    b.box(w + t, t, t, color, { y: (a * h) / 2, z: (c * d) / 2, m: 'glow' });
    b.box(t, h, t, color, { x: (a * w) / 2, z: (c * d) / 2, m: 'glow' });
    b.box(t, t, d, color, { x: (a * w) / 2, y: (c * h) / 2, m: 'glow' });
  }
  return b.meshes({ cast: false, receive: false })[0];
}

export function createEngine({ canvas, game }) {
  const { bus, store, actions, interact } = game;
  const params = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
  const nolock = params.has('nolock') && params.get('nolock') !== '0';

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch { throw new Error('webgl-unavailable'); }
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.autoClear = false;
  renderer.info.autoReset = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(72, 1, 0.04, 700);
  const world = new World(scene);
  const layer = new DeviceLayer(scene);
  const cables = new CableLayer(scene);
  const player = new Player(camera);
  const picker = new Picker(world, layer, cables);
  const audio = createAudio(() => store.get().settings.volume);
  player.onStep = () => audio.play('step');

  // --- things held close to the eye live in their own scene, so walls never cut them
  const handScene = new THREE.Scene();
  const handCam = new THREE.PerspectiveCamera(50, 1, 0.01, 5);
  handScene.add(new THREE.HemisphereLight('#ffffff', '#b8ab94', 2.1));
  const key = new THREE.DirectionalLight('#fff3dc', 1.6);
  key.position.set(-0.6, 1, 0.7);
  handScene.add(key);
  const hand = new THREE.Group();
  handScene.add(hand);
  let handKey = '', handSway = 0, handDrop = 1;

  const ghostMat = { ok: new THREE.MeshLambertMaterial({ color: '#59C06A', emissive: '#2f7a3d', transparent: true, opacity: 0.55, depthWrite: false }), bad: new THREE.MeshLambertMaterial({ color: PAL.fault, emissive: '#7a1d12', transparent: true, opacity: 0.55, depthWrite: false }) };
  let ghost = null, ghostKey = '';
  const hilite = new THREE.Group();
  scene.add(hilite);
  let hiliteKey = '';
  const pointer = new THREE.Group();
  {
    const b = new Builder('arrow');
    b.cyl(0.0001, 0.075, 0.13, 6, PAL.yellow, { y: 0.065, m: 'glow' });
    b.cyl(0.03, 0.03, 0.09, 6, PAL.yellow, { y: 0.175, m: 'glow' });
    for (const m of b.meshes({ cast: false })) {
      // The target is often in another room, so the arrow has to show through walls.
      m.material = m.material.clone();
      Object.assign(m.material, { depthTest: false, depthWrite: false, transparent: true, fog: false });
      m.renderOrder = 50;
      pointer.add(m);
    }
    pointer.visible = false;
    scene.add(pointer);
  }
  let tutorial = null, tutorialAt = null;

  let running = false, raf = 0, last = 0, time = 0;
  let site = null, siteState = null, title = false;
  let locked = nolock, lockWanted = false;
  let target = null, promptKey = '', zoom = 0, aimClock = 0;
  let dirty = { all: false, devices: false, lights: false, markers: false };
  let quality = 'high';
  let frames = 0, fpsAt = 0, fps = 0;
  let ready, readyDone, waitFrames = 0;
  const armReady = () => { ready = new Promise((r) => { readyDone = r; }); waitFrames = 1; };
  armReady();

  const st = () => store.get();
  const panelOpen = () => !!st().ui.panel;
  const active = () => locked && !panelOpen() && !title && !!site;
  const heldModel = () => { const id = st().hand.item; return id && getItem(id).type === 'device' ? id : null; };
  const reduced = () => !!st().settings.reducedMotion;

  // ---------------------------------------------------------------- world
  function enter(def, state, asTitle) {
    title = asTitle;
    site = def; siteState = state;
    layer.clear(); cables.reset(); clearGhost(); setTarget(null, true);
    tutorial = null; tutorialAt = null; pointer.visible = false;
    if (!site) { world.clear(); return; }
    world.build(site);
    faceGlow(world.dark ? 0.3 : 0.1);
    picker.setSite(site);
    player.setWorld(world, site.layout.bounds);
    const sp = site.layout.spawn;
    player.keys.clear();
    player.place(sp.pos[0], sp.pos[1], sp.yaw || 0, 0);
    writePlayer();
    dirty = { all: false, devices: true, lights: true, markers: true };
    flush();
    armReady();
  }

  function flush() {
    if (!site || !siteState) return;
    if (dirty.devices) {
      layer.rebuild(site, siteState);
      cables.rebuild(site, siteState, layer, world);
      renderer.shadowMap.needsUpdate = true;
      hiliteKey = null; tutorialAt = null;
      dirty.lights = dirty.markers = true;
      dirty.devices = false;
    }
    if (dirty.lights) { layer.refreshLights(title ? null : safeAnalysis()); dirty.lights = false; }
    if (dirty.markers) { world.markers(siteState, title ? null : heldModel()); dirty.markers = false; }
  }
  function safeAnalysis() { try { return game.analysis(); } catch (e) { console.error(e); return null; } }

  function enterCurrent() {
    const s = game.site?.();
    if (s && s === site && siteState && !title && game.siteState() === siteState) { dirty.devices = true; return; }
    if (s) enter(s, game.siteState(), false);
  }

  function enterTitle() {
    if (title && site) return;
    const hub = getSite('hub');
    enter(hub, { devices: {}, links: {}, inventory: {} }, true);
  }

  function writePlayer() {
    const p = st().player;
    if (!p) return;
    p.pos = [player.pos.x, player.eye, player.pos.z];
    p.yaw = player.yaw; p.pitch = player.pitch;
  }

  // ---------------------------------------------------------------- aim
  function computeTarget() {
    if (!site || title) return null;
    flush();
    const o = camera.getWorldPosition(new THREE.Vector3()), d = camera.getWorldDirection(new THREE.Vector3());
    const hit = picker.pick(o, d, siteState, heldModel());
    return hit ? hit.target : null;
  }

  function setTarget(t, silent) {
    const prompt = t ? interact.prompt(t) : null;
    const k = t ? JSON.stringify([t, prompt]) : '';
    const moved = !same(t, target);
    if (!moved && k === promptKey) return;
    target = t; promptKey = k;
    if (!silent || k) bus.emit('aim:change', { target: t, prompt });
  }

  function clearGhost() { if (ghost) { ghost.removeFromParent(); ghost = null; } ghostKey = ''; }

  function updateGhost() {
    const model = heldModel();
    let t = target;
    if (!model || !site || title || !t) return clearGhost();
    if (t.kind === 'device') { // hovering kit in a rack still shows where the held item would clash
      const it = layer.items.get(t.deviceId);
      if (it?.mount?.kind !== 'rack') return clearGhost();
      t = { kind: 'mount', mountId: it.device.mount, slot: it.device.slot };
    }
    if (t.kind !== 'mount') return clearGhost();
    const m = site.layout.mounts.find((x) => x.id === t.mountId);
    const def = getModel(model);
    if (m.kind === 'rack' && !def.u) return clearGhost();
    const units = m.units || 12;
    const slot = m.kind === 'rack' ? Math.min(t.slot ?? 1, units - def.u + 1) : null;
    const c = canPlace(site, siteState, model, t.mountId, t.slot);
    const k = [model, t.mountId, slot, c.ok].join();
    if (k === ghostKey) return;
    clearGhost();
    ghostKey = k;
    ghost = modelObject(model, c.ok ? ghostMat.ok : ghostMat.bad);
    poseMatrix(devicePose(site, { model, mount: t.mountId, slot }), ghost.matrix);
    ghost.matrixAutoUpdate = false;
    ghost.renderOrder = 3;
    scene.add(ghost);
  }

  function updateHighlight() {
    const holding = heldModel();
    const k = target && !title ? `${target.kind}|${target.deviceId || target.linkId || target.mountId}|${target.portId || target.slot}|${holding || ''}` : '';
    if (k === hiliteKey) return;
    hiliteKey = k;
    while (hilite.children.length) disposeTree(hilite.children[0]);
    if (!k) return;
    let mesh = null;
    if (target.kind === 'port' || target.kind === 'device') {
      const it = layer.items.get(target.deviceId);
      if (!it) return;
      if (target.kind === 'port') {
        const p = getPort(it.device.model, target.portId);
        mesh = boxFrame(p.w + 0.004, p.h + 0.004, 0.001, 0.0016, PAL.yellow);
        mesh.matrix.makeTranslation(p.x, p.y, 0.0035).premultiply(it.matrix);
      } else {
        const [w, h, d] = it.kit.size;
        mesh = boxFrame(w + 0.012, h + 0.008, d + 0.01, 0.0035, PAL.yellow);
        mesh.matrix.makeTranslation(0, 0, -d / 2).premultiply(it.matrix);
      }
    } else if (target.kind === 'cable') {
      const g = cables.sleeve(target.linkId);
      if (!g) return;
      mesh = new THREE.Mesh(g, MAT.glow);
    } else if (target.kind === 'mount' && !holding) {
      const m = site.layout.mounts.find((x) => x.id === target.mountId);
      if (m.kind === 'rack') {
        if (!target.slot) return;
        mesh = boxFrame(0.5, 0.072, 0.004, 0.004, PAL.yellow);
        poseMatrix(devicePose(site, { model: 'server-rack', mount: m.id, slot: target.slot }), mesh.matrix);
      } else {
        mesh = m.kind === 'desk' ? boxFrame(0.26, 0.002, 0.2, 0.004, PAL.yellow) : m.kind === 'wall' ? boxFrame(0.16, 0.16, 0.004, 0.004, PAL.yellow) : boxFrame(0.2, 0.004, 0.2, 0.004, PAL.yellow);
        const yaw = m.yaw || 0, f = m.kind === 'wall' ? 0.012 : 0;
        poseMatrix({ pos: [m.pos[0] + Math.sin(yaw) * f, m.pos[1] + (m.kind === 'desk' ? 0.006 : m.kind === 'ceiling' ? -0.02 : 0), m.pos[2] + Math.cos(yaw) * f], yaw, pitch: 0 }, mesh.matrix);
      }
    }
    if (!mesh) return;
    mesh.matrixAutoUpdate = false;
    hilite.add(mesh);
  }

  const _t = new THREE.Vector3();
  function updatePreview() {
    const h = st().hand;
    if (!h.pending || !site || title) { cables.preview.visible = false; return; }
    const end = cableEnd(layer, h.pending);
    if (!end) { cables.preview.visible = false; return; }
    if (target?.kind === 'port' && !(target.deviceId === h.pending.dev && target.portId === h.pending.port)) {
      const e = cableEnd(layer, { dev: target.deviceId, port: target.portId });
      cables.setPreview(end, e.p.clone().addScaledVector(e.n, 0.02), h.cable, e.n);
    } else {
      _t.set(0.13, -0.13, -0.42).applyMatrix4(camera.matrixWorld);
      if (_t.distanceTo(end.p) > 14) _t.lerp(end.p, 0).clampLength(0, 1e6);
      cables.setPreview(end, _t, h.cable, null);
    }
  }

  // ---------------------------------------------------------------- hand model
  function updateHandModel() {
    const h = st().hand;
    const k = title || !site ? '' : h.item ? `i:${h.item}` : h.tool === 'cable' ? `c:${h.cable}` : h.tool === 'tester' ? 't' : '';
    if (k === handKey) return;
    handKey = k; handDrop = 1;
    while (hand.children.length) disposeTree(hand.children[0]);
    if (!k) return;
    const b = new Builder('hand');
    const glove = (x, y, z, ry = 0) => { // a work glove round whatever sits at the origin
      b.push(x, y, z, ry);
      b.box(0.075, 0.07, 0.1, '#D9A23A', { y: -0.05, z: 0.03, c: 0.018 });
      for (let i = 0; i < 4; i++) b.box(0.019, 0.052, 0.026, '#C48F2C', { x: -0.03 + i * 0.02, y: -0.012, z: -0.024 + (i === 0 || i === 3 ? 0.005 : 0), rx: -0.25, c: 0.006 });
      b.box(0.022, 0.05, 0.03, '#C48F2C', { x: -0.042, y: -0.014, z: 0.026, rz: -0.5, c: 0.007 });
      b.box(0.085, 0.075, 0.04, PAL.gun, { y: -0.058, z: 0.095, c: 0.012 });
      b.box(0.1, 0.09, 0.24, PAL.green, { y: -0.075, z: 0.22, rx: -0.12, c: 0.02 });
      b.pop();
    };
    if (h.item) {
      const it = getItem(h.item);
      if (it.type === 'device') {
        const o = modelObject(h.item), s = it.def.size, big = Math.max(...s);
        const f = Math.min(1, 0.21 / big);
        o.scale.setScalar(f);
        o.position.set(0.2 - Math.max(0, s[0] * f - 0.2) * 0.1, -0.17, -0.55);
        o.rotation.set(0.34, -0.4, 0.03);
        hand.add(o);
        glove(0.3, -0.24, -0.46, -0.3);
      } else {
        b.push(0.15, -0.13, -0.4, -0.7, 0.35, 0, 2.4);
        moduleBody(b, h.item, { w: 0.024, h: 0.018 });
        b.box(0.0185, 0.0125, 0.04, '#a4acac', { z: -0.033 });
        b.pop();
        glove(0.175, -0.165, -0.35, -0.15);
      }
    } else if (h.tool === 'cable') {
      const c = getItem(h.cable).def;
      b.push(0.125, -0.095, -0.44, 0.32, 0.2, 0, 2.2);
      buildPlug(b, h.cable);
      b.pop();
      const pts = [new THREE.Vector3(0.143, -0.106, -0.385), new THREE.Vector3(0.155, -0.118, -0.35), new THREE.Vector3(0.17, -0.14, -0.31)];
      for (let i = 0; i <= 44; i++) { // a small coil hanging from the wrist
        const a0 = (i / 16) * Math.PI * 2 + 1.2;
        pts.push(new THREE.Vector3(0.2 + i * 0.0007, -0.165 + Math.sin(a0) * 0.05, -0.29 + Math.cos(a0) * 0.05));
      }
      tube(b.bucket('lit'), pts, 0.0042, c.color, 6);
      glove(0.165, -0.125, -0.36, 0.1);
    } else {
      b.push(0.17, -0.12, -0.42, -0.32, -0.35);
      b.box(0.085, 0.17, 0.032, PAL.yellow, { c: 0.01 });
      b.box(0.068, 0.062, 0.004, PAL.dark, { y: 0.038, z: 0.0165 });
      b.box(0.06, 0.054, 0.002, '#b9d6b4', { y: 0.038, z: 0.019, m: 'glow' });
      for (let i = 0; i < 8; i++) b.box(0.004, 0.02, 0.001, '#1c3a24', { x: -0.0225 + i * 0.0064, y: 0.032, z: 0.0205, m: 'glow' });
      b.box(0.044, 0.005, 0.001, '#1c3a24', { y: 0.055, z: 0.0205, m: 'glow' });
      b.cyl(0.013, 0.013, 0.005, 10, PAL.green, { y: -0.022, z: 0.018, rx: Math.PI / 2 });
      for (const x of [-0.022, 0, 0.022]) b.box(0.014, 0.01, 0.005, PAL.gun, { x, y: -0.054, z: 0.017 });
      b.box(0.02, 0.012, 0.016, PAL.gun, { y: 0.09 });
      b.pop();
      glove(0.185, -0.165, -0.37, -0.1);
    }
    for (const m of b.meshes({ cast: false, receive: false })) hand.add(m);
  }

  // ---------------------------------------------------------------- tutorial pointer
  function locate(t) {
    if (!t || !site) return null;
    const [kind, a, c] = t.split(':');
    if (kind === 'npc') { const p = site.contact?.pos; return p ? { p: new THREE.Vector3(p[0], 2.2, p[1]) } : null; }
    if (kind === 'van') { const v = site.layout.van; return v ? { p: new THREE.Vector3(v.pos[0], 2.6, v.pos[1]) } : null; }
    if (kind === 'mount') {
      const m = site.layout.mounts.find((x) => x.id === a);
      if (!m) return null;
      const up = m.kind === 'rack' ? 0.2 + 0.08 * (m.units || 12) : m.kind === 'ceiling' ? -0.4 : 0.16;
      return { p: new THREE.Vector3(m.pos[0], m.pos[1] + up, m.pos[2]) };
    }
    const it = layer.items.get(a);
    if (!it) return null;
    const def = kind === 'port' ? getPort(it.device.model, c) : null;
    const [, h, d] = it.kit.size;
    if (it.mount?.kind === 'ceiling') return { p: new THREE.Vector3(0, 0, 0.36).applyMatrix4(it.matrix), port: def && { it, def } };
    const p = def ? new THREE.Vector3(def.x, h / 2 + 0.06, 0.03) : new THREE.Vector3(0, h / 2 + 0.07, -d / 2);
    return { p: p.applyMatrix4(it.matrix), port: def && { it, def } };
  }
  let portPulse = null;
  function updatePointer() {
    if (tutorial && !tutorialAt) {
      tutorialAt = locate(tutorial) || { none: true };
      if (portPulse) { disposeTree(portPulse); portPulse = null; }
      if (tutorialAt.port) {
        const { it, def } = tutorialAt.port;
        portPulse = boxFrame(def.w + 0.006, def.h + 0.006, 0.001, 0.0024, PAL.yellow);
        portPulse.matrixAutoUpdate = false;
        portPulse.matrix.makeTranslation(def.x, def.y, 0.004).premultiply(it.matrix);
        scene.add(portPulse);
      }
    }
    if (!tutorial && portPulse) { disposeTree(portPulse); portPulse = null; }
    pointer.visible = !!(tutorial && tutorialAt?.p) && !title;
    const beat = reduced() ? 0 : Math.sin(time * 4);
    if (portPulse) portPulse.visible = reduced() || beat > -0.4;
    if (pointer.visible) {
      const far = Math.min(1.5, Math.max(0.32, camera.position.distanceTo(tutorialAt.p) * 0.22));
      pointer.scale.setScalar(far * (1 + beat * 0.07));
      pointer.position.copy(tutorialAt.p);
      pointer.position.y += (0.02 + 0.03 * (beat + 1)) * far;
      pointer.rotation.y = reduced() ? 0 : time * 1.4;
    }
  }

  // ---------------------------------------------------------------- input
  const listeners = [];
  const on = (el, ev, fn, opt) => { el.addEventListener(ev, fn, opt); listeners.push(() => el.removeEventListener(ev, fn, opt)); };

  function requestLock() {
    if (nolock || title || panelOpen() || !running) return;
    lockWanted = true;
    if (document.pointerLockElement === canvas) return;
    try {
      const r = canvas.requestPointerLock();
      if (r?.catch) r.catch(() => refused());
    } catch { refused(); }
  }
  function refused() { lockWanted = false; if (!locked) bus.emit('pointer:locked', { locked: false }); }
  function onLockChange() {
    const now = document.pointerLockElement === canvas;
    if (nolock || now === locked) return;
    locked = now;
    player.keys.clear(); zoom = 0;
    if (now && (panelOpen() || title)) { document.exitPointerLock(); return; }
    bus.emit('pointer:locked', { locked: now });
    if (!now && !panelOpen() && !title) actions.openPanel('pause');
  }

  function doVerb(verb) {
    if (verb !== 'cancel') setTarget(computeTarget());
    interact.perform(verb, target);
    dirty.markers = true;
  }

  function cycle(step) {
    const h = st().hand, inv = siteState?.inventory || {};
    const have = shopItems().filter((x) => (inv[x.id] || 0) > 0);
    if (h.tool === 'cable') {
      const list = have.filter((x) => x.type === 'cable').map((x) => x.id);
      if (!list.length) return;
      const i = list.indexOf(h.cable);
      const next = list[(i + step + list.length) % list.length];
      if (next !== h.cable) actions.selectCable(next);
    } else if (h.tool === 'hands') {
      const list = [null, ...have.filter((x) => x.type !== 'cable').map((x) => x.id)];
      if (list.length < 2) return;
      const i = Math.max(0, list.indexOf(h.item));
      actions.holdItem(list[(i + step + list.length) % list.length]);
    }
  }

  const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.target?.isContentEditable;
  on(window, 'keydown', (e) => {
    audio.unlock();
    if (typing(e) || e.ctrlKey || e.metaKey || e.altKey || !active()) return;
    const c = e.code;
    if (c === 'Tab') return;
    player.keys.add(c);
    if (/^(Key[WASDCZQ]|Arrow|Space|Shift)/.test(c)) e.preventDefault();
    if (e.repeat) return;
    if (c === 'KeyE') doVerb('primary');
    else if (c === 'KeyF') doVerb('configure');
    else if (c === 'KeyX') doVerb('remove');
    else if (c === 'KeyQ') cycle(1);
    else if (c === 'Digit1') actions.selectTool('hands');
    else if (c === 'Digit2') actions.selectTool('cable');
    else if (c === 'Digit3') actions.selectTool('tester');
    else if (c === 'Escape' || c === 'KeyP') actions.openPanel('pause');
    else if (HOTKEYS[c]) {
      const p = c === 'KeyT' && target?.deviceId ? { deviceId: target.deviceId } : {};
      actions.openPanel(HOTKEYS[c], p);
      // the same key press must not reach the panel that has just opened
      e.preventDefault(); e.stopImmediatePropagation();
    }
  });
  on(window, 'keyup', (e) => player.keys.delete(e.code));
  on(window, 'blur', () => player.keys.clear());
  on(document, 'pointerlockchange', onLockChange);
  on(document, 'pointerlockerror', refused);
  on(document, 'visibilitychange', () => { player.keys.clear(); last = 0; });
  let drag = false;
  on(document, 'mousemove', (e) => {
    if (!active() || (nolock && document.pointerLockElement !== canvas && !drag)) return;
    // some browsers report one huge jump when the lock starts
    if (Math.abs(e.movementX) > 600 || Math.abs(e.movementY) > 600) return;
    const s = st().settings;
    player.look(e.movementX, e.movementY, s.sensitivity, s.invertY, zoom > 0.5);
  });
  on(canvas, 'mousedown', (e) => {
    audio.unlock();
    if (panelOpen() || title) return;
    if (!locked) { requestLock(); return; }
    if (nolock) drag = true;
    if (e.button === 0) doVerb('primary');
    else if (e.button === 2) doVerb('cancel');
  });
  on(window, 'mouseup', () => { drag = false; });
  on(window, 'pointerdown', () => audio.unlock());
  on(document, 'contextmenu', (e) => { if (e.target === canvas || active()) e.preventDefault(); });
  let wheelAt = 0;
  on(window, 'wheel', (e) => {
    if (!active() || performance.now() - wheelAt < 120 || !e.deltaY) return;
    wheelAt = performance.now();
    cycle(e.deltaY > 0 ? 1 : -1);
  }, { passive: true });
  on(canvas, 'webglcontextlost', (e) => e.preventDefault());

  // ---------------------------------------------------------------- game events
  const offs = [
    bus.on('site:enter', () => { title = false; site = null; enterCurrent(); }),
    bus.on('state:mode', ({ mode }) => { if (mode === 'title') enterTitle(); }),
    bus.on('site:changed', ({ reason }) => { siteState = game.siteState() || siteState; if (reason === 'config' || reason === 'answer') dirty.lights = true; else dirty.devices = true; }),
    bus.on('hand:changed', () => { dirty.markers = true; hiliteKey = null; ghostKey = ''; }),
    bus.on('tutorial:target', ({ target: t }) => { tutorial = t || null; tutorialAt = null; }),
    bus.on('ui:open', () => { player.keys.clear(); zoom = 0; lockWanted = false; if (!nolock && document.pointerLockElement === canvas) document.exitPointerLock(); }),
    bus.on('ui:close', () => { if (!title) requestLock(); }),
    bus.on('settings:changed', () => applySettings()),
    bus.on('sfx', ({ name }) => audio.play(name)),
  ];

  // ---------------------------------------------------------------- frame
  function applySettings() {
    const s = st().settings;
    setQuality(s.quality);
  }
  function setQuality(q) {
    quality = q === 'low' ? 'low' : 'high';
    const shadows = quality === 'high';
    if (renderer.shadowMap.enabled !== shadows) {
      renderer.shadowMap.enabled = shadows;
      world.sun.castShadow = shadows;
      world.shadowAt = null;
    }
    world.setLamps(shadows ? 7 : 4);
    world.flat(!shadows);
    resize();
  }
  function resize() {
    const w = Math.max(1, canvas.clientWidth || window.innerWidth), h = Math.max(1, canvas.clientHeight || window.innerHeight);
    renderer.setPixelRatio(quality === 'low' ? 1 : Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(w, h, false);
    camera.aspect = handCam.aspect = w / h;
    camera.updateProjectionMatrix(); handCam.updateProjectionMatrix();
  }

  function orbit() {
    const [cx, cz] = world.centre;
    // keep to the open side of the hub if there is no ceiling to see past
    const a = reduced() ? 0.7 : 0.7 + time * 0.045, r = Math.min(15, world.half * 1.15 + 3);
    camera.position.set(cx + Math.sin(a) * r, 5.2 + Math.sin(time * 0.07) * 0.6, cz + Math.cos(a) * r);
    camera.lookAt(cx, 0.7, cz);
    camera.updateMatrixWorld();
  }

  const _dir = new THREE.Vector3();
  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
    last = now;
    time += dt;
    tick(dt);
    frames++;
    if (now - fpsAt > 1000) { fps = Math.round((frames * 1000) / (now - fpsAt)); frames = 0; fpsAt = now; }
  }

  function tick(dt) {
    if (!site) { renderer.clear(); return; }
    flush();
    if (title) orbit();
    else {
      player.update(dt, active());
      writePlayer();
    }
    const wantZoom = active() && player.keys.has('KeyZ') ? 1 : 0;
    zoom += (wantZoom - zoom) * (1 - Math.exp(-dt * 14));
    const base = title ? 50 : st().settings.fov;
    const fov = base + (28 - base) * zoom;
    if (Math.abs(fov - camera.fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }

    aimClock -= dt;
    if (title || panelOpen()) { if (target && title) setTarget(null); } else if (aimClock <= 0) { setTarget(computeTarget()); aimClock = 0; }
    updateGhost(); updateHighlight(); updatePreview(); updateHandModel(); updatePointer();
    layer.tick(reduced() ? 0 : time);
    camera.getWorldDirection(_dir);
    const lowPoly = title ? 16 : 13;
    world.update(dt, camera.position, _dir, { shadows: quality === 'high', span: lowPoly, renderer, still: reduced(), time, unread: !title && !site.hub && siteState && !siteState.briefRead });
    render(dt);
    if (waitFrames > 0 && --waitFrames === 0) readyDone();
  }

  function render(dt) {
    renderer.info.reset();
    renderer.clear();
    renderer.render(scene, camera);
    if (hand.children.length && !title && zoom < 0.5) {
      const v = Math.hypot(player.vel.x, player.vel.z);
      handSway += dt * v * 2.4;
      handDrop += (0 - handDrop) * (1 - Math.exp(-dt * 12));
      const k = reduced() ? 0 : Math.min(1, v / 3.6);
      hand.position.set(Math.sin(handSway) * 0.006 * k, -Math.abs(Math.cos(handSway)) * 0.007 * k - handDrop * 0.12, 0);
      renderer.clearDepth();
      renderer.render(handScene, handCam);
    }
  }

  // ---------------------------------------------------------------- finding a place to stand
  function aimPoint(t) {
    if (t.kind === 'port' || t.kind === 'device') {
      const it = layer.items.get(t.deviceId);
      if (!it) return null;
      const def = t.kind === 'port' ? getPort(it.device.model, t.portId) : null;
      const [w, h, d] = it.kit.size;
      const n = new THREE.Vector3(0, 0, 1).transformDirection(it.matrix);
      const spots = def ? [[def.x, def.y, 0.004]] : [[0, 0, 0], [0, h * 0.42, 0], [-w * 0.42, 0, 0], [w * 0.42, 0, 0], [w * 0.4, h * 0.4, 0], [-w * 0.4, h * 0.4, 0], [-w * 0.485, 0, 0], [0, h * 0.47, 0], [0, -h * 0.47, 0], [0, h / 2, -d / 2]];
      const inner = it.kit.ports.slice(0, 12).flatMap((p) => [[p.x + p.w * 0.85, 0, 0], [p.x, p.y + p.h, 0]]);
      return { points: (def ? spots : [...spots, ...inner]).map((s) => new THREE.Vector3(...s).applyMatrix4(it.matrix)), n, near: def ? 0.75 : 1 };
    }
    if (t.kind === 'mount') {
      const m = site.layout.mounts.find((x) => x.id === t.mountId);
      if (!m) return null;
      const n = m.kind === 'ceiling' ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(Math.sin(m.yaw || 0), 0, Math.cos(m.yaw || 0));
      if (m.kind === 'rack') {
        const used = new Set();
        for (const it of layer.items.values()) if (it.device.mount === m.id) for (let i = 0; i < (it.kit.model.u || 1); i++) used.add(it.device.slot + i);
        const slots = t.slot ? [t.slot] : Array.from({ length: m.units || 12 }, (_, i) => i + 1).filter((s) => !used.has(s)).sort((a, b) => Math.abs(a - 12) - Math.abs(b - 12));
        return { points: slots.map((s) => new THREE.Vector3(...devicePose(site, { model: 'server-rack', mount: m.id, slot: s }).pos)), n, near: 1 };
      }
      const p = new THREE.Vector3(...m.pos);
      if (m.kind === 'desk') p.y += 0.03; else if (m.kind === 'wall') p.addScaledVector(n, 0.02); else p.y -= 0.03;
      return { points: [p], n, near: 1 };
    }
    if (t.kind === 'cable') {
      const r = cables.runs.get(t.linkId);
      if (!r) return null;
      const pts = r.lines.flat();
      return { points: [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9, 0.05, 0.95].map((f) => pts[Math.floor(f * (pts.length - 1))]), n: null, near: 1 };
    }
    const c = world.colliders.find((x) => x.kind === t.kind);
    if (!c) return null;
    const pt = new THREE.Vector3(c.x, t.kind === 'van' ? 1.2 : 1.35, c.z);
    return { points: [pt], n: new THREE.Vector3(c.sin, 0, c.cos), near: Math.max(c.hw, c.hd) + 0.9 };
  }

  const _e = new THREE.Vector3(), _f = new THREE.Vector3();
  const matches = (hit, t) => !!hit && hit.target.kind === t.kind && ['deviceId', 'portId', 'mountId', 'linkId'].every((k) => t[k] == null || hit.target[k] === t[k]) && (t.slot == null || hit.target.slot === t.slot);

  /** A place from which the target can be aimed at: {x, z, yaw, pitch, crouch, t} or null. */
  function vantage(t) {
    flush();
    const a = aimPoint(t);
    if (!a) return null;
    const flat = a.n && Math.hypot(a.n.x, a.n.z) > 0.3;
    const yaw0 = flat ? Math.atan2(a.n.x, a.n.z) : player.yaw;
    const turns = flat ? [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2, 1.5, -1.5] : Array.from({ length: 12 }, (_, i) => (i * Math.PI) / 6);
    if (t.kind === 'van') for (let i = 1; i < 8; i++) turns.push((i * Math.PI) / 4);
    for (const p of a.points) for (const r of [a.near, a.near + 0.3, a.near + 0.7, a.near * 0.7, a.near * 0.5, a.near + 1.2, a.near + 1.7, a.near + 2.2]) for (const da of turns) {
      const x = p.x + Math.sin(yaw0 + da) * r, z = p.z + Math.cos(yaw0 + da) * r;
      if (!player.free(x, z)) continue;
      for (const eye of [EYE, CROUCH]) {
        _e.set(x, eye, z); _f.subVectors(p, _e);
        const len = _f.length();
        if (len > REACH) continue;
        _f.divideScalar(len);
        const pitch = Math.asin(_f.y);
        if (Math.abs(pitch) > 1.45) continue;
        const hit = picker.pick(_e, _f, siteState, heldModel());
        if (matches(hit, t)) return { x, z, yaw: Math.atan2(-_f.x, -_f.z), pitch, crouch: eye === CROUCH, t: hit.t, turn: da };
      }
    }
    return null;
  }

  const engine = {
    start() {
      if (running) return;
      running = true; last = 0; fpsAt = performance.now();
      applySettings();
      if (!site && game.site?.()) enterCurrent();
      raf = requestAnimationFrame(frame);
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      offs.forEach((f) => f?.()); listeners.forEach((f) => f()); offs.length = listeners.length = 0;
      layer.clear(); cables.reset(); world.clear(); audio.dispose(); renderer.dispose();
    },
    resize,
    get ready() { return ready; },
    teleport([x, z], yaw, pitch = 0) { player.place(x, z, yaw, pitch); writePlayer(); if (site && !title) setTarget(computeTarget()); },
    /** Turn towards a target, stepping to a spot with a clear view when needed. */
    lookAtTarget(t) {
      if (!site || title || !t) return false;
      const v = vantage(t);
      if (!v) return false;
      player.place(v.x, v.z, v.yaw, v.pitch);
      player.crouchLock = v.crouch;
      player.eye = v.crouch ? CROUCH : EYE;
      player.sync(); writePlayer();
      setTarget(computeTarget());
      return true;
    },
    currentTarget: () => target,
    setQuality,
    stats: () => ({ fps, drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
    screenshot() { tick(0); return canvas.toDataURL('image/png'); },
    /** Layout checks for tests and content work. */
    debug: { vantage, world, layer, cables, player, scene, camera, renderer },
  };
  return engine;
}
