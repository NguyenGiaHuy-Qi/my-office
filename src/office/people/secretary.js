// The secretary (company floor): sits permanently at a side workstation inside the director's corner office on PRO
// at any day and hour (hidden only during replay.on), brings coffee to the director (7:00-20:00), and strolls the floor.
import * as THREE from 'three';
import { state } from '../core/state.js';
import { PRO, nowMs, officeNow, rand, reduceMotion, replay } from '../core/env.js';
import { scene } from '../scene/renderer.js';
import { canvasTex, cyl, fitText, mat, put, rbox } from '../scene/blocks.js';
import { officeChair } from '../world/desks.js';
import { faceTo } from './navigation.js';
import { SECRETARY_LOOK } from './wardrobe.js';
import { staffKit } from './staff.js';
import { director } from './director.js';
import { workers } from './workers.js';
import { line } from './errands.js';
import { busyNow } from './accountant.js';
import { napOn } from '../life/nap.js';
import { drillActive } from '../life/drill.js';
import { brewCoffee } from '../interact/props.js';
import { sfx } from '../audio/sfx.js';
import { t as tr } from '../../i18n/index.js';

const COFFEE_MIN = 480, COFFEE_MAX = 900;     // 8 to 15 office minutes
const COFFEE_FROM = 420, COFFEE_TO = 1200;    // 7:00 to 20:00
const STROLL_INIT_MIN = 20, STROLL_INIT_MAX = 40;     // first stroll 20 to 40 s after load
const STROLL_MIN = 60, STROLL_MAX = 150;      // 60 to 150 s interval during day/evening
const NIGHT_STROLL_MIN = 180, NIGHT_STROLL_MAX = 360;   // 3 to 6 min interval at night (21:00-6:30)
const NIGHT_FROM = 1260, NIGHT_TO = 390;      // 21:00 to 6:30
const STROLL_CHANCE = 0.75;                   // 75% chance to stroll when due at seat
const STROLL_PAUSE_MIN = 3, STROLL_PAUSE_MAX = 8;     // 3 to 8 s at each waypoint
const STROLL_COOLDOWN = 10;                   // >= 10 s at desk after returning before another stroll

let DESK = null, SEAT = null, COFFEE_SPOT = null, DELIVER = null, STROLL_SPOTS = [];

const minutes = () => { const d = officeNow(); return d.getHours() * 60 + d.getMinutes(); };
const today = () => officeNow().toDateString();
const nightHours = (m = minutes()) => m >= NIGHT_FROM || m < NIGHT_TO;
const coffeeHours = (m = minutes()) => m >= COFFEE_FROM && m < COFFEE_TO;
const strollDelay = (m = minutes()) => (nightHours(m) ? rand(NIGHT_STROLL_MIN, NIGHT_STROLL_MAX) : rand(STROLL_MIN, STROLL_MAX));
const atDesk = (s) => !s.offstage && s.phase !== 'walk' && s.spot === SEAT;

let secretary = null, deskMug = null, hooked = false;
let reading = false, savedTask = null, readingText = '';

function buildDesk() {
  // Small side desk inside the director's corner office (x ∈ [-8.0, -2.6], z ∈ [-8.0, -3.0]), flush against the
  // east glass partition (x = -2.60) at (-2.85, -5.45) with footprint 0.42 × 0.70 m (x: -3.06..-2.64, z: -5.80..-5.10).
  // Chair SEAT (-3.39, -5.45) approaches from open floor via (-3.68, -5.10) from doorway node DRi (-3.1, -3.9).
  // Clearances (>= 0.50 m): 0.72 m to director desk (-4.35), 0.94 m to DELIVER (-4.05, -6.12), 1.05 m to visitor
  // chair (-4.85, -4.95), 1.34 m to corner plant (-3.15, -7.5), and 1.20 m to DRi (-3.1, -3.9) / 2.10 m to door.
  const g = new THREE.Group(); g.position.set(DESK.x, 0, DESK.z); g.rotation.y = Math.PI / 2; scene.add(g);
  const wood = mat('#C49E76', { roughness: 0.55 }), dark = mat('#2B2F36', { roughness: 0.5 });
  const cream = mat('#F7F5EE', { roughness: 0.65 });
  put(g, rbox(0.70, 0.042, 0.42, wood, 0.015), 0, 0.745, 0);
  for (const sx of [-1, 1]) put(g, rbox(0.036, 0.72, 0.38, wood, 0.01), sx * 0.32, 0.36, 0);
  put(g, rbox(0.64, 0.38, 0.03, wood, 0.01), 0, 0.5, 0.18);
  // slim bright monitor on north corner (local +x -> world -z) so her upper body & glasses remain visible
  put(g, rbox(0.045, 0.16, 0.045, mat('#D8DCE2', { roughness: 0.4 }), 0.01), 0.18, 0.84, 0.09);
  put(g, rbox(0.32, 0.22, 0.024, mat('#E6E9EE', { roughness: 0.35 }), 0.012), 0.18, 0.99, 0.09);
  const scr = put(g, new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.19), new THREE.MeshBasicMaterial({ color: '#DDEEFF' })), 0.18, 0.99, 0.076);
  scr.rotation.y = Math.PI; scr.userData.noMerge = true;
  put(g, rbox(0.28, 0.012, 0.095, cream, 0.004), 0.02, 0.774, -0.07);
  put(g, rbox(0.048, 0.01, 0.072, cream, 0.005), -0.18, 0.773, -0.07);
  // desk phone and pastel folders on south side
  put(g, rbox(0.11, 0.036, 0.1, dark, 0.012), -0.20, 0.785, 0.05).rotation.y = 0.25;
  put(g, rbox(0.11, 0.022, 0.036, cream, 0.008), -0.20, 0.812, 0.02).rotation.y = 0.25;
  ['#E7B5C2', '#BFDDF7', '#F4EFE4'].forEach((c, k) => put(g, rbox(0.15, 0.01, 0.18, mat(c, { roughness: 0.8 }), 0.003), -0.18, 0.772 + k * 0.012, 0.11).rotation.y = (k - 1) * 0.06);
  // nameplate facing south toward the room doorway (+Z world -> -X local)
  const signTex = canvasTex(256, 64, (c, w, h) => {
    c.fillStyle = '#1C2620'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#F6EFE4'; c.font = '800 28px "Be Vietnam Pro", system-ui, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const txt = tr('people.staff.secretaryDesk');
    fitText(c, txt, w - 24); c.fillText(txt, w / 2, h / 2 + 2);
  });
  const sg = new THREE.Group(); sg.position.set(-0.28, 0.768, 0.04); sg.rotation.y = -Math.PI / 2; g.add(sg);
  put(sg, rbox(0.22, 0.065, 0.028, '#1C2620', 0.008), 0, 0.032, 0).rotation.x = -0.28;
  const sm = put(sg, new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.05), new THREE.MeshBasicMaterial({ map: signTex })), 0, 0.034, 0.015);
  sm.rotation.x = -0.28; sm.userData.noMerge = true;

  const ch = officeChair(scene, SEAT.x, SEAT.z, mat('#4B5263', { roughness: 0.6 }));
  ch.rotation.y = SEAT.face; ch.scale.set(0.90, 0.96, 0.90);

  // porcelain coffee mug + saucer placed on the director's desk when delivered
  deskMug = new THREE.Group(); deskMug.position.set(-4.78, 0.79, -5.55); deskMug.visible = false; deskMug.userData.dynamic = true; scene.add(deskMug);
  put(deskMug, cyl(0.068, 0.05, 0.012, cream, 16), 0, 0.006, 0);
  put(deskMug, cyl(0.038, 0.032, 0.075, cream, 14), 0, 0.048, 0);
  put(deskMug, cyl(0.033, 0.033, 0.006, mat('#4A2C1A', { roughness: 0.35 }), 12), 0, 0.082, 0);
}

function greetNearby(S) {
  if (state.sim - (S.greetAt || -1e9) < 45) return;
  for (const w of workers.values()) {
    if (w.sub || w.staff || w.phase !== 'walk' || !w.root.visible) continue;
    if (Math.hypot(w.pos.x - S.pos.x, w.pos.y - S.pos.y) < 2.5) {
      S.greetAt = state.sim;
      const text = line('people.staff.secretaryGreet');
      S.say('idle', text);
      setTimeout(() => { if (S.lastSay?.text === text) S.hush(); }, 3200);
      break;
    }
  }
}

function returnToDesk(S, onSeat) {
  S.goTo(SEAT, () => {
    S.job = null;
    S.anim = 'type';
    S.nextIdle = state.sim + rand(4, 8);
    S.strollCooldownUntil = state.sim + STROLL_COOLDOWN;
    onSeat?.();
  });
}

export function deliverCoffee(force = false) {
  const S = secretary;
  if (!S || S.offstage || S.job || S.phase === 'walk' || S.after) return false;
  if (!force && (reading || replay.on || napOn || busyNow() || drillActive() || !coffeeHours() || !director || director.offstage)) return false;
  const { say } = staffKit();
  const later = (sec, fn) => { S.afterAt = state.sim + (reduceMotion ? Math.min(sec, 0.4) : sec); S.after = fn; };
  S.job = 'coffee'; S.hush(); S.anim = 'idle';
  S.goTo(COFFEE_SPOT, () => {
    S.faceTarget = COFFEE_SPOT.face; S.anim = 'tidy';
    say(S, 'people.staff.secretaryBrew', null, 3200);
    brewCoffee();
    later(2.4, () => {
      if (!force && (reading || replay.on || !director || director.offstage)) {
        S.nextCoffee = state.sim + rand(COFFEE_MIN, COFFEE_MAX);
        returnToDesk(S);
        return;
      }
      S.carry = 'mug'; S.anim = 'coffee';
      S.goTo(DELIVER, () => {
        S.faceTarget = DELIVER.face;
        S.carry = null; S.anim = 'idle';
        if (deskMug) { deskMug.visible = true; deskMug.userData.until = state.sim + 120; deskMug.userData.day = today(); }
        sfx.play('pop');
        const dirHere = director && !director.offstage && director.station === 'home' && director.phase !== 'walk';
        say(S, dirHere ? 'people.staff.secretaryCoffee' : 'people.staff.secretaryCoffeeDesk', null, 4000);
        later(1.8, () => {
          S.nextCoffee = state.sim + rand(COFFEE_MIN, COFFEE_MAX);
          returnToDesk(S);
        });
      });
    });
  });
  return true;
}

export function startStroll(force = false) {
  const S = secretary;
  if (!PRO || !STROLL_SPOTS.length) return false;
  if (!S || S.offstage || S.job || S.phase === 'walk' || S.after) return false;
  if (!force && (reading || replay.on || napOn || busyNow() || drillActive())) return false;
  if (!force && state.sim < (S.strollCooldownUntil || 0)) return false;

  const pool = [...STROLL_SPOTS];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const stops = pool.slice(0, 2 + Math.floor(Math.random() * 3));   // 2–4 existing walkable PRO waypoints
  const later = (sec, fn) => { S.afterAt = state.sim + (reduceMotion ? Math.min(sec, 0.35) : sec); S.after = fn; };

  S.strolledOnce = true;
  S.job = 'stroll'; S.hush(); S.anim = 'idle';
  const visit = (i) => {
    if (i >= stops.length || (!force && i > 0 && (replay.on || napOn || busyNow() || drillActive()))) {
      S.hush();
      returnToDesk(S, () => { S.nextStroll = state.sim + strollDelay(); });
      return;
    }
    const wp = stops[i];
    S.goTo(wp, () => {
      S.faceTarget = wp.face;
      S.anim = Math.random() < 0.45 ? 'phone' : 'idle';
      if (Math.random() < 0.55) {
        const text = line('people.staff.secretaryStroll');
        S.say('idle', text);
        setTimeout(() => { if (S.lastSay?.text === text) S.hush(); }, 3200);
      }
      later(rand(STROLL_PAUSE_MIN, STROLL_PAUSE_MAX), () => {
        S.anim = 'idle';
        visit(i + 1);
      });
    });
  };
  visit(0);
  return true;
}

export function beginBaziReading(camPos) {
  const S = secretary;
  if (!S || S.offstage) return false;
  if (!reading) {
    savedTask = {
      spot: S.spot,
      hadWalk: S.phase === 'walk' || S.path.length > 0 || !!S.after,
      job: S.job,
    };
  }
  reading = true;
  S.path = [];
  S.onArrive = null;
  S.after = null;
  S.phase = 'idle';
  S.anim = 'idle';
  if (camPos) S.faceTarget = Math.atan2(camPos.x - S.pos.x, camPos.z - S.pos.y);
  readingText = tr('people.staff.secretaryBazi');
  S.say('idle', readingText);
  return true;
}

export function endBaziReading() {
  const S = secretary;
  const was = savedTask;
  savedTask = null;
  reading = false;
  if (!S) return;
  if (readingText && S.lastSay?.text === readingText) S.hush();
  readingText = '';
  if (S.offstage) return;
  if (was && !was.hadWalk && !was.job && was.spot === SEAT) {
    S.spot = SEAT;
    S.pose = 'sit';
    S.faceTarget = SEAT.face;
    S.anim = 'type';
    S.nextIdle = state.sim + rand(3, 6);
  } else {
    S.carry = null;
    S.nextCoffee = Math.max(S.nextCoffee || 0, state.sim + 30);
    S.nextStroll = state.sim + strollDelay();
    returnToDesk(S);
  }
}

export function updateSecretary() {
  const S = secretary;
  if (!S) return;
  if (!hooked && window.__office) {
    hooked = true;
    if (new URLSearchParams(location.search).has('debug')) {
      Object.defineProperties(window.__office, {
        secretary: { get: () => secretaryState(), configurable: true },
        secretaryCoffee: { value: () => deliverCoffee(true), configurable: true },
        secretaryStroll: { value: () => startStroll(true), configurable: true },
      });
    }
  }
  if (!S.offstage) {
    const show = reading || S.phase === 'walk' || state.hovered === S;
    if (S.tagObj.visible !== show) S.tagObj.visible = show;
  }
  if (deskMug?.visible && (state.sim > (deskMug.userData.until || 0) || deskMug.userData.day !== today())) {
    deskMug.visible = false;
  }
}

function seatNow(s) {
  s.job = null; s.carry = null; s.after = null; s.path = []; s.onArrive = null; s.phase = 'idle';
  s.pos.set(SEAT.x, SEAT.z);
  s.face = s.faceTarget = SEAT.face;
  s.spot = SEAT;
  s.pose = 'sit';
  s.anim = 'type';
}

function showSecretary(s, visible) {
  s.offstage = !visible;
  s.root.visible = visible;
  s.root.matrixWorldAutoUpdate = visible;
  if (!visible) { s.hush(); s.tagObj.visible = false; s.bubbleObj.visible = false; }
}

function enterOffice(s) {
  seatNow(s);
  showSecretary(s, true);
  s.strolledOnce = false;
  s.nextCoffee = state.sim + rand(COFFEE_MIN, COFFEE_MAX);
  s.nextStroll = state.sim + rand(STROLL_INIT_MIN, STROLL_INIT_MAX);
  s.strollCooldownUntil = state.sim + STROLL_COOLDOWN;
}

export function setup() {
  if (!PRO) return;
  DESK = { x: -2.85, z: -5.45 };
  SEAT = { x: -3.39, z: -5.45, face: Math.PI / 2, node: 'DRi', sit: true, via: [[-3.68, -5.10]] };
  COFFEE_SPOT = { x: 11.45, z: -6.72, face: Math.PI, node: 'PA4' };
  DELIVER = { x: -4.05, z: -6.12, face: faceTo(-4.05, -6.12, -5.4, -6.75), node: 'DRs' };
  // Existing walkable spots on PRO floor (from navigation.js STATIONS / NODES; zero off-grid points)
  STROLL_SPOTS = [
    { x: 7.1, z: -6.2, face: faceTo(7.1, -6.2, 8.0, -6.55), node: 'LBm' },     // library window & globe (STATIONS.globe[0])
    { x: 10.35, z: -6.75, face: Math.PI, node: 'PA2' },                         // pantry counter (STATIONS.coffee)
    { x: 12.2, z: 1.5, face: 0.4, node: 'LG2' },                                // lounge walkway (NODES.LG2)
    { x: -5.0, z: 3.3, face: -Math.PI / 2, node: 'LB' },                        // reception lobby plant/entrance (NODES.LB)
  ];
  buildDesk();
  const { Staff } = staffKit();
  secretary = new (class Secretary extends Staff {
    constructor() {
      super({ name: tr('people.staff.secretary'), ...SECRETARY_LOOK, skill: 'bazi' }, '__secretary');
      if (replay.on) {
        seatNow(this);
        showSecretary(this, false);
      } else {
        enterOffice(this);
      }
    }
    step() {
      if (replay.on) {
        reading = false; savedTask = null; readingText = '';
        if (!this.offstage) { seatNow(this); showSecretary(this, false); }
        return;
      }
      if (this.offstage) enterOffice(this);
      if (reading) return;
      if (this.job || this.phase === 'walk' || this.after) return;
      greetNearby(this);
      if (state.sim >= this.nextCoffee) {
        if (deliverCoffee(false)) return;
        this.nextCoffee = state.sim + 60;
      }
      const m = minutes();
      if (state.sim >= this.nextStroll) {
        if (state.sim < (this.strollCooldownUntil || 0) || napOn || busyNow() || drillActive()) {
          this.nextStroll = Math.max(this.nextStroll, state.sim + 15);
        } else if ((!this.strolledOnce || Math.random() < STROLL_CHANCE) && startStroll(false)) {
          return;
        } else {
          this.nextStroll = state.sim + strollDelay(m);
        }
      }
      if (atDesk(this) && state.sim > (this.nextIdle || 0)) {
        this.anim = ['type', 'type', 'read', 'phone'][Math.floor(Math.random() * 4)];
        this.nextIdle = state.sim + rand(6, 12);
      }
    }
  })();
}

export const secretaryState = () => secretary && {
  offstage: secretary.offstage,
  job: secretary.job || null,
  atDesk: atDesk(secretary),
  x: +secretary.pos.x.toFixed(2),
  z: +secretary.pos.y.toFixed(2),
  anim: secretary.anim,
  skill: secretary.skill || null,
  said: secretary.lastSay?.text || '',
  at: nowMs(),
};
export { secretary };
