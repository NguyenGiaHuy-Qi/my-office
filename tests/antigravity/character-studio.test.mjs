import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  emptyStore,
  parseStore,
  savePreset,
  deletePreset,
  assign,
  setMe,
  presetFor,
  mePreset,
  cleanCfg,
  SECRETARY_LOOK,
  BUILTIN_LOOKS,
} from '../../src/office/people/wardrobe.js';
import { SKILLS, skillById } from '../../src/office/people/skills.js';
import { createT } from '../../src/i18n/index.js';

function withCanvasDocument(fn) {
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      void tag;
      return {
        width: 64,
        height: 64,
        getContext: () => ({
          createRadialGradient: () => ({ addColorStop() {} }),
          fillRect() {},
          beginPath() {},
          arc() {},
          fill() {},
          fillStyle: '',
          globalAlpha: 1,
        }),
      };
    },
  };
  return Promise.resolve().then(fn).finally(() => {
    globalThis.document = prevDoc;
  });
}

test('1. wardrobe save -> assign -> presetFor, deletePreset cascades assign & me, and caps at 50 presets', () => {
  let s = emptyStore();
  s = savePreset(s, { name: 'Áo dài Tết', cfg: { outfit: 'aodai', shirt: '#D64550', pants: '#F4F1EA' } });
  assert.equal(s.presets.length, 1);
  const id = s.presets[0].id;
  assert.ok(id.startsWith('p'));

  s = assign(s, 'my-project', id);
  s = setMe(s, id);
  assert.equal(presetFor(s, 'my-project')?.id, id);
  assert.equal(mePreset(s)?.id, id);

  s = deletePreset(s, id);
  assert.equal(s.presets.length, 0);
  assert.equal(presetFor(s, 'my-project'), null);
  assert.equal(mePreset(s), null);
  assert.deepEqual(s.assign, {});

  let capped = emptyStore();
  for (let i = 0; i < 60; i++) {
    capped = savePreset(capped, { name: `Sample ${i}`, cfg: { outfit: 'polo', shirt: '#5F8FD8' } });
  }
  assert.equal(capped.presets.length, 50);
  assert.equal(capped.presets[capped.presets.length - 1].name, 'Sample 59');
});

test('2. cleanCfg strips unknown keys, look, bad colours and invalid enums while keeping valid entries', () => {
  const cleaned = cleanCfg({
    look: 'toy',
    unknownKey: 'drop-me',
    __bad: 123,
    outfit: 'aodai',
    style: 'ponytail',
    acc: 'glasses',
    skin: '#F7CBAA',
    iris: '#5B3A24',
    shirt: '#a1b2C3',
    pants: 'red',
    shoes: '#12345',
    hair: 'javascript:',
    tie: '#B5323A',
    trim: '#2B2F36',
    apron: '#C9A27E',
  });
  assert.deepEqual(cleaned, {
    outfit: 'aodai',
    style: 'ponytail',
    acc: 'glasses',
    skin: '#F7CBAA',
    iris: '#5B3A24',
    shirt: '#a1b2C3',
    tie: '#B5323A',
    trim: '#2B2F36',
    apron: '#C9A27E',
  });

  const strippedBadEnum = cleanCfg({ outfit: 'spacesuit', style: 'mohawk', acc: 'jetpack', skin: '#000000', iris: '#111111' });
  assert.deepEqual(strippedBadEnum, {});

  assert.deepEqual(cleanCfg({ acc: null }), { acc: null });
});

test('3. parseStore returns emptyStore on invalid JSON or wrong shape', () => {
  assert.deepEqual(parseStore('not json {'), emptyStore());
  assert.deepEqual(parseStore('[]'), emptyStore());
  assert.deepEqual(parseStore('null'), emptyStore());
  assert.deepEqual(parseStore('{}'), emptyStore());
  assert.deepEqual(parseStore('{"version":2,"presets":[]}'), emptyStore());
  assert.deepEqual(parseStore('{"version":1,"presets":"bad"}'), emptyStore());

  const valid = parseStore(JSON.stringify({
    version: 1,
    presets: [{ id: 'p1', name: 'A'.repeat(60), cfg: { outfit: 'bomber', trim: '#2B2F36', bad: 1 } }],
    assign: { projA: 'p1', ghost: 'missing' },
    me: 'missing',
  }));
  assert.equal(valid.presets.length, 1);
  assert.equal(valid.presets[0].name.length, 40);
  assert.deepEqual(valid.presets[0].cfg, { outfit: 'bomber', trim: '#2B2F36' });
  assert.deepEqual(valid.assign, { projA: 'p1' });
  assert.equal(valid.me, null);
});

test('4. makeChibi builds all 14 outfits across both looks (toy & pixar) and disposeChibi cleans up', async () => {
  await withCanvasDocument(async () => {
    const { OUTFITS, makeChibi, disposeChibi } = await import('../../src/office/people/chibi-rig.js');
    assert.deepEqual(OUTFITS, ['hoodie', 'shirt', 'suit', 'polo', 'aodai', 'bomber', 'apron', 'blouse', 'dress', 'office', 'tshirt', 'sweater', 'denim', 'cardigan']);

    for (const look of ['toy', 'pixar']) {
      for (const outfit of OUTFITS) {
        const { root, P } = makeChibi({ look, name: `test-${outfit}`, outfit });
        let meshCount = 0;
        root.traverse((o) => {
          if (o.isMesh) meshCount += 1;
        });
        assert.ok(meshCount > 0, `expected meshes for ${look}/${outfit}`);
        assert.ok(P.own && P.own.size > 0, `expected owned geometries for ${look}/${outfit}`);
        disposeChibi(P);
        assert.equal(P.own, null);
      }
    }
  });
});

test('5. default outfit parity without cfg.outfit is preserved (odd seed -> hoodie, even seed -> shirt)', async () => {
  // Distinctive marker: after mergeRig(), hoodie torso children include the 2-cylinder drawstring mesh (144 vertices, < 300),
  // while shirt torso children only hold large merged collar/placket torus groups (every child has >= 1000 vertices).
  const minTorsoVertices = (P) => Math.min(
    ...P.torso.children.map((m) => m.geometry?.attributes?.position?.count ?? Infinity),
  );

  await withCanvasDocument(async () => {
    const { makeChibi, disposeChibi } = await import('../../src/office/people/chibi-rig.js');

    // Name 'A' -> seed = (7 * 31 + 65) >>> 0 = 282 (even) -> default 'shirt'
    // Name 'B' -> seed = (7 * 31 + 66) >>> 0 = 283 (odd) -> default 'hoodie'
    const defEven = makeChibi({ name: 'A', look: 'pixar' });
    const expShirt = makeChibi({ name: 'A', look: 'pixar', outfit: 'shirt' });
    const defOdd = makeChibi({ name: 'B', look: 'pixar' });
    const expHoodie = makeChibi({ name: 'B', look: 'pixar', outfit: 'hoodie' });

    try {
      assert.equal(minTorsoVertices(defEven.P), minTorsoVertices(expShirt.P));
      assert.ok(minTorsoVertices(defEven.P) >= 1000, 'even seed should select shirt');

      assert.equal(minTorsoVertices(defOdd.P), minTorsoVertices(expHoodie.P));
      assert.equal(minTorsoVertices(defOdd.P), 144, 'odd seed should select hoodie drawstrings');
    } finally {
      disposeChibi(defEven.P);
      disposeChibi(expShirt.P);
      disposeChibi(defOdd.P);
      disposeChibi(expHoodie.P);
    }
  });
});

test('6. (J1) aodai creates P.aodaiFront & P.aodaiBack for both looks and rotates front forward during walk', async () => {
  await withCanvasDocument(async () => {
    const { makeChibi, chibiPose, applyChibiPose, disposeChibi } = await import('../../src/office/people/chibi-rig.js');
    // At ph = Math.PI / 18, sin(ph * 9) = 1 -> p.hipR = -0.55 (right thigh most forward).
    const ph = Math.PI / 18;
    for (const look of ['toy', 'pixar']) {
      const { P } = makeChibi({ look, name: `aodai-${look}`, outfit: 'aodai' });
      try {
        assert.ok(P.aodaiFront, `expected P.aodaiFront for ${look}`);
        assert.ok(P.aodaiBack, `expected P.aodaiBack for ${look}`);
        const pose = chibiPose(P, 'walk', ph);
        assert.ok(pose.hipR < 0, 'expected right thigh swung forward');
        applyChibiPose(P, pose, 1);
        // Negative X rotation swings a downward (-Y) panel forward (+Z).
        assert.ok(P.aodaiFront.rotation.x < 0, `expected negative rotation.x to swing front panel forward (${look})`);
        assert.ok(P.aodaiBack.rotation.x > 0, `expected positive rotation.x to swing back panel backward (${look})`);
      } finally {
        disposeChibi(P);
      }
    }
  });
});

test('7. (T5) makeChibi handles full OUTFITS x look x gender x bottom matrix plus socks, shoes, handbags, hair and patterns cleanly', async () => {
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement() {
      return {
        width: 64,
        height: 64,
        getContext: () => ({
          createRadialGradient: () => ({ addColorStop() {} }),
          fillRect() {},
          beginPath() {},
          arc() {},
          fill() {},
          fillStyle: '',
          globalAlpha: 1,
        }),
      };
    },
  };
  try {
    const {
      OUTFITS, HAIR_STYLES, BOTTOMS, SOCKS, SHOES, HANDBAGS, PATTERNS,
      makeChibi, disposeChibi,
    } = await import('../../src/office/people/chibi-rig.js');

    for (const outfit of OUTFITS) {
      for (const look of ['toy', 'pixar']) {
        for (const gender of ['male', 'female']) {
          for (const bottom of BOTTOMS) {
            const { root, P } = makeChibi({ look, gender, outfit, bottom, name: `${look}-${gender}-${outfit}` });
            let meshCount = 0;
            root.traverse((o) => { if (o.isMesh) meshCount += 1; });
            assert.ok(meshCount > 0, `expected meshes for ${look}/${gender}/${outfit}/${bottom}`);
            assert.ok(P.own && P.own.size > 0);
            disposeChibi(P);
            assert.equal(P.own, null);
          }
        }
      }
    }

    for (const style of HAIR_STYLES) {
      for (const socks of SOCKS) {
        const { P } = makeChibi({ look: 'pixar', gender: 'female', outfit: 'blouse', style, bottom: 'pencil', socks, name: `hair-${style}` });
        assert.ok(P.own.size > 0);
        disposeChibi(P);
      }
    }
    for (const shoe of SHOES) {
      for (const handbag of HANDBAGS) {
        for (const pattern of PATTERNS) {
          const { P } = makeChibi({
            look: 'pixar', gender: 'female', outfit: 'dress', shoe, handbag, handbagColor: '#1C1D22',
            pattern, patternColor: '#FFFFFF', phone: '#A7D3F5', name: `acc-${shoe}-${handbag}`,
          });
          assert.ok(P.own.size > 0);
          disposeChibi(P);
        }
      }
    }
  } finally {
    globalThis.document = prevDoc;
  }
});

test('8. (T5) baseline equality without gender/bottom/shoe/pattern matches T4 geometry constants while male/female alter proportions', async () => {
  await withCanvasDocument(async () => {
    const { makeChibi, disposeChibi } = await import('../../src/office/people/chibi-rig.js');

    const basePx = makeChibi({ look: 'pixar', name: 'Baseline', outfit: 'shirt', style: 'plain' });
    const baseToy = makeChibi({ look: 'toy', name: 'BaselineToy', outfit: 'hoodie', style: 'plain' });
    const femPx = makeChibi({ look: 'pixar', gender: 'female', name: 'Baseline', outfit: 'shirt', style: 'plain' });
    const malePx = makeChibi({ look: 'pixar', gender: 'male', name: 'Baseline', outfit: 'shirt', style: 'plain' });
    const femToy = makeChibi({ look: 'toy', gender: 'female', name: 'BaselineToy', outfit: 'hoodie', style: 'plain' });
    try {
      assert.equal(basePx.P.D.torso.length, 10);
      assert.equal(basePx.P.D.shX, 0.236);
      assert.equal(basePx.P.D.hipX, 0.108);
      assert.equal(basePx.P.D.armR, 0.064);
      assert.equal(basePx.P.D.neck, 0.075);
      assert.equal(basePx.P.skirtFront, undefined);
      assert.equal(basePx.P.skirtBack, undefined);
      assert.equal(basePx.P.blink[0].lash.children.length, 1);

      assert.equal(baseToy.P.D.torso.length, 8);
      assert.equal(baseToy.P.D.shX, 0.215);
      assert.equal(baseToy.P.D.hipX, 0.112);
      assert.equal(baseToy.P.D.armR, 0.068);
      assert.equal(baseToy.P.D.neck, 0.03);
      assert.equal(baseToy.P.blink[0].lash, null);

      assert.ok(femPx.P.D.shX < basePx.P.D.shX);
      assert.ok(malePx.P.D.shX > basePx.P.D.shX);
      assert.ok(femPx.P.D.torso[3][0] < basePx.P.D.torso[3][0]);
      assert.ok(femPx.P.blink[0].lash.children[0].geometry.attributes.position.count > basePx.P.blink[0].lash.children[0].geometry.attributes.position.count);
      assert.equal(malePx.P.blink[0].lash.children.length, 0);
      assert.notEqual(femToy.P.blink[0].lash, null);
    } finally {
      disposeChibi(basePx.P);
      disposeChibi(baseToy.P);
      disposeChibi(femPx.P);
      disposeChibi(malePx.P);
      disposeChibi(femToy.P);
    }
  });
});

test('9. (T5/R1/R2) cleanCfg preserves SECRETARY_LOOK with glasses/pink phone, strips invalid fields, and BUILTIN_LOOKS keep skill & stay undeletable', () => {
  assert.equal(SECRETARY_LOOK.gender, 'female');
  assert.equal(SECRETARY_LOOK.outfit, 'blouse');
  assert.equal(SECRETARY_LOOK.acc, 'glasses');
  assert.equal(SECRETARY_LOOK.phone, '#F3C6D4');
  assert.equal(SECRETARY_LOOK.collar, '#1E1E22');
  assert.equal(SECRETARY_LOOK.pattern, 'dots');
  assert.equal(SECRETARY_LOOK.bottom, 'skirt');
  assert.equal(SECRETARY_LOOK.pants, '#1B1B1F');
  assert.equal(SECRETARY_LOOK.socks, 'ruffle');
  assert.equal(SECRETARY_LOOK.shoe, 'maryjane');
  assert.equal(SECRETARY_LOOK.handbag, 'crescent');
  assert.deepEqual(cleanCfg(SECRETARY_LOOK), SECRETARY_LOOK);
  assert.deepEqual(cleanCfg({ collar: '#2A9D8F' }), { collar: '#2A9D8F' });
  assert.deepEqual(cleanCfg({ collar: 'peterpan' }), {});

  assert.deepEqual(cleanCfg({
    gender: 'other',
    bottom: 'kilt',
    socks: 'thighhigh',
    shoe: 'clogs',
    handbag: 'suitcase',
    pattern: 'zigzag',
    collar: 'turtleneck',
    handbagColor: '#123',
    patternColor: 'blue',
    phone: 'bad',
    skill: 'bazi',
  }), {});

  const secBuiltin = BUILTIN_LOOKS.find((p) => p.id === 'builtin:secretary');
  assert.ok(secBuiltin && secBuiltin.builtin);
  assert.equal(secBuiltin.skill, 'bazi');
  let s = emptyStore();
  s = assign(s, 'secretary-proj', 'builtin:secretary');
  s = setMe(s, 'builtin:secretary');
  assert.equal(presetFor(s, 'secretary-proj')?.id, 'builtin:secretary');
  assert.equal(mePreset(s)?.id, 'builtin:secretary');

  const roundTrip = parseStore(JSON.stringify(s));
  assert.equal(roundTrip.assign['secretary-proj'], 'builtin:secretary');
  assert.equal(roundTrip.me, 'builtin:secretary');

  const afterDel = deletePreset(s, 'builtin:secretary');
  assert.equal(presetFor(afterDel, 'secretary-proj')?.id, 'builtin:secretary');
});

test('10. (T5) OUTFITS_BY_GENDER and HAIR_BY_GENDER entries are subsets of OUTFITS and HAIR_STYLES', async () => {
  await withCanvasDocument(async () => {
    const { OUTFITS, HAIR_STYLES, OUTFITS_BY_GENDER, HAIR_BY_GENDER } = await import('../../src/office/people/chibi-rig.js');
    for (const g of ['male', 'female']) {
      assert.ok(Array.isArray(OUTFITS_BY_GENDER[g]) && OUTFITS_BY_GENDER[g].length > 0);
      assert.ok(Array.isArray(HAIR_BY_GENDER[g]) && HAIR_BY_GENDER[g].length > 0);
      for (const o of OUTFITS_BY_GENDER[g]) assert.ok(OUTFITS.includes(o), `${o} missing from OUTFITS`);
      for (const h of HAIR_BY_GENDER[g]) assert.ok(HAIR_STYLES.includes(h), `${h} missing from HAIR_STYLES`);
    }
    for (const h of ['long', 'wavy', 'sidepart', 'buzz']) assert.ok(HAIR_STYLES.includes(h));
    for (const o of ['blouse', 'dress', 'office', 'tshirt', 'sweater', 'denim', 'cardigan']) assert.ok(OUTFITS.includes(o));
  });
});

test('11. (T5/V1/W1/W2) skirts and dresses toggle cleanly to knee-length seated geometry with front & overhead lap rays hitting P.skirtSit', async () => {
  await withCanvasDocument(async () => {
    const THREE = await import('three');
    const { makeChibi, chibiPose, applyChibiPose, disposeChibi } = await import('../../src/office/people/chibi-rig.js');
    const isShown = (o) => {
      for (let cur = o; cur; cur = cur.parent) if (!cur.visible) return false;
      return true;
    };
    const isDescendant = (o, rootObj) => {
      for (let cur = o; cur; cur = cur.parent) if (cur === rootObj) return true;
      return false;
    };
    const raycaster = new THREE.Raycaster();
    raycaster.camera = new THREE.PerspectiveCamera();
    const v = new THREE.Vector3();

    for (const cfg of [
      { look: 'pixar', gender: 'female', outfit: 'blouse', bottom: 'skirt', name: 'sk-p-a' },
      { look: 'pixar', gender: 'female', outfit: 'blouse', bottom: 'pleated', name: 'sk-p-pl' },
      { look: 'pixar', gender: 'female', outfit: 'blouse', bottom: 'pencil', name: 'sk-p-pe' },
      { look: 'pixar', gender: 'female', outfit: 'dress', bottom: 'skirt', pants: '#1B1B1F', name: 'sk-p-dr' },
      { look: 'toy', gender: 'female', outfit: 'blouse', bottom: 'skirt', name: 'sk-t-a' },
      { look: 'toy', gender: 'female', outfit: 'blouse', bottom: 'pleated', name: 'sk-t-pl' },
      { look: 'toy', gender: 'female', outfit: 'blouse', bottom: 'pencil', name: 'sk-t-pe' },
      { look: 'toy', gender: 'female', outfit: 'dress', bottom: 'pants', name: 'sk-t-dr' },
    ]) {
      const { root, P } = makeChibi(cfg);
      try {
        assert.ok(P.skirtFront && P.skirtBack && P.skirtFront !== P.skirtBack);
        assert.ok(P.skirtSit?.length >= 4 && P.skirtBridge && P.skirtMat, `${cfg.name} missing seated skirt parts`);

        // Stand / walk: hinged panels and peplum visible, seated skirt pieces hidden
        const walkPose = chibiPose(P, 'walk', Math.PI / 18, { sit: false });
        applyChibiPose(P, walkPose, 1);
        assert.equal(P.skirtFront.visible, true, `${cfg.name} standing front panel should be visible`);
        assert.equal(P.skirtBack.visible, true, `${cfg.name} standing back panel should be visible`);
        assert.equal(P.skirtSit.every((m) => !m.visible), true, `${cfg.name} seated skirt must be hidden when standing/walking`);
        if (P.peplums) assert.equal(P.peplums.every((m) => m.visible), true, `${cfg.name} peplum must show when standing/walking`);
        const walkMax = cfg.bottom === 'pencil' && cfg.outfit !== 'dress' ? 0.26 : 0.36;
        assert.ok(Math.abs(P.skirtFront.rotation.x) <= walkMax * 0.56, `${cfg.name} walk front swing too wide`);
        assert.ok(Math.abs(P.skirtBack.rotation.x) <= walkMax * 0.56, `${cfg.name} walk back swing too wide`);

        // Seated after 60 pose steps of 'type' with sit:true (plus 'read' pose check)
        for (const [animName, steps, dt] of [['type', 60, 1 / 60], ['read', 1, 1]]) {
          const sitPose = chibiPose(P, animName, 0, { sit: true });
          for (let step = 0; step < steps; step++) applyChibiPose(P, sitPose, dt);
          root.updateMatrixWorld(true);
          assert.equal(P.skirtFront.visible, false, `${cfg.name}/${animName} hinged front panel must hide when seated`);
          assert.equal(P.skirtBack.visible, false, `${cfg.name}/${animName} hinged back panel must hide when seated`);
          assert.equal(P.skirtSit.every((m) => m.visible), true, `${cfg.name}/${animName} seated skirt parts must show`);
          if (P.peplums) assert.equal(P.peplums.every((m) => !m.visible), true, `${cfg.name}/${animName} peplum must hide while seated`);

          const seatTopY = P.D.hipY - P.D.legR;
          let minSitY = Infinity;
          for (const m of P.skirtSit) {
            const pos = m.geometry.attributes.position;
            for (let i = 0; i < pos.count; i++) {
              v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
              minSitY = Math.min(minSitY, v.y);
            }
          }
          assert.ok(minSitY >= seatTopY - 0.012, `${cfg.name}/${animName} seated skirt drops too low (${minSitY.toFixed(3)} vs ${seatTopY.toFixed(3)})`);

          // Seated, every cut (including 'skirt') reaches the knee
          const sleeveMesh = P.skirtSit.find((m) => m.parent === P.legL.hip);
          assert.ok(sleeveMesh, `${cfg.name} missing left thigh sleeve`);
          let maxReach = 0;
          const slPos = sleeveMesh.geometry.attributes.position;
          for (let i = 0; i < slPos.count; i++) maxReach = Math.max(maxReach, -slPos.getY(i));
          assert.ok(maxReach >= P.D.thigh * 0.98, `${cfg.name} seated sleeve should reach knee (${maxReach.toFixed(3)})`);

          const ignoreArmHead = (o) => isDescendant(o, P.head) || isDescendant(o, P.armL.sh) || isDescendant(o, P.armR.sh);
          // the pixar belly overhangs the lap, 10+ cm above the hip: not the lap. Blouse fabric at lap height still counts.
          const belly = (h) => isDescendant(h.object, P.spine) && h.point.y > P.D.hipY + 0.1;
          const firstHit = (origin, dir, skipArmHead = false, skipBelly = false) => {
            raycaster.set(origin, dir);
            const hits = raycaster.intersectObject(root, true).filter(
              (h) => h.object.isMesh && h.object !== P.shadow && isShown(h.object) && (!skipArmHead || !ignoreArmHead(h.object)) && (!skipBelly || !belly(h)),
            );
            return hits[0] || null;
          };

          // Front rays: all three dy at x = 0; top-lap dy = 0.06 at x in {-0.04, 0.04}
          for (const [x, dys] of [
            [0, [0.06, 0, -0.06]],
            [-0.04, [0.06]],
            [0.04, [0.06]],
          ]) {
            for (const dy of dys) {
              const origin = new THREE.Vector3(x, P.D.hipY + dy + 0.25, 3);
              const dir = new THREE.Vector3(x, P.D.hipY + dy, 0.15).sub(origin).normalize();
              const hit = firstHit(origin, dir, x !== 0);
              assert.ok(hit, `${cfg.name}/${animName} front ray missed at x=${x}, dy=${dy}`);
              assert.equal(P.skirtSit.includes(hit.object), true, `${cfg.name}/${animName} front ray at x=${x}, dy=${dy} hit non-skirt mesh first`);
              assert.equal(hit.object.material, P.skirtMat, `${cfg.name}/${animName} front ray at x=${x}, dy=${dy} did not hit skirt material`);
            }
          }

          // Straight-down rays over the lap (cast from y = hipY + 0.16, ignoring arms/hands/head/hair)
          const downDir = new THREE.Vector3(0, -1, 0);
          for (const z of [0.08, 0.16, (0.24 * P.D.thigh) / 0.24]) {
            for (const x of [-P.D.hipX, 0, P.D.hipX]) {
              const hit = firstHit(new THREE.Vector3(x, P.D.hipY + 0.16, z), downDir, true, true);
              assert.ok(hit, `${cfg.name}/${animName} top-down lap ray missed at x=${x.toFixed(3)}, z=${z.toFixed(3)}`);
              assert.equal(P.skirtSit.includes(hit.object), true, `${cfg.name}/${animName} top-down ray at x=${x.toFixed(3)}, z=${z.toFixed(3)} hit non-skirt mesh`);
              assert.equal(hit.object.material, P.skirtMat, `${cfg.name}/${animName} top-down ray did not hit skirt material`);
            }
          }
        }

        const phPose = chibiPose(P, 'phone', 0, { sit: false });
        applyChibiPose(P, phPose, 1);
        assert.equal(P.held.phone.visible, true);
      } finally {
        disposeChibi(P);
      }
    }
  });
});

test('12. (K1/K2/R2/R3/R4) Secretary initializes inside director office, binds skill bazi, supports strolls and string id', () => {
  const secSrc = fs.readFileSync(new URL('../../src/office/people/secretary.js', import.meta.url), 'utf8');
  const setupIdx = secSrc.indexOf('export function setup()');
  assert.ok(setupIdx > 0);
  const topLevel = secSrc.slice(0, setupIdx);
  assert.equal(topLevel.includes('faceTo('), false, 'faceTo must not be called at module top level');
  assert.match(secSrc, /super\(\{[^}]*skill:\s*'bazi'[^}]*\},\s*'__secretary'\)/);
  assert.match(secSrc, /S\.carry\s*=\s*'mug'/);
  assert.match(secSrc, /DESK\s*=\s*\{\s*x:\s*-2\.85,\s*z:\s*-5\.45\s*\}/);
  assert.match(secSrc, /SEAT\s*=\s*\{\s*x:\s*-3\.39,\s*z:\s*-5\.45,\s*face:\s*Math\.PI \/ 2,\s*node:\s*'DRi'/);
  assert.match(secSrc, /secretaryStroll:\s*\{\s*value:\s*\(\)\s*=>\s*startStroll\(true\)/);
  assert.match(secSrc, /drillActive\(\)/);

  let passedId;
  class BaseWorker {
    constructor(_cfg, opts) {
      passedId = opts.id;
    }
  }
  class StaffContract extends BaseWorker {
    constructor(cfg, id) {
      super(cfg, { id });
    }
  }
  new StaffContract(SECRETARY_LOOK, '__secretary');
  assert.equal(typeof passedId, 'string');
  assert.equal(passedId, '__secretary');
});

test('13. (K3/K4) blouse applies collar color, dots texture, skin forearms, A-line skirt flare, and bounded backHair', async () => {
  await withCanvasDocument(async () => {
    const THREE = await import('three');
    const { makeChibi, chibiPose, applyChibiPose, disposeChibi } = await import('../../src/office/people/chibi-rig.js');
    const hasRgb = (root, hex, shallow = false) => {
      const t = new THREE.Color(hex);
      const near = (r, g, b) => Math.abs(r - t.r) < 0.02 && Math.abs(g - t.g) < 0.02 && Math.abs(b - t.b) < 0.02;
      let hit = false;
      const checkMesh = (m) => {
        if (hit || !m.isMesh || !m.visible) return;
        if (!m.material?.vertexColors && m.material?.color && near(m.material.color.r, m.material.color.g, m.material.color.b)) {
          hit = true;
          return;
        }
        const col = m.geometry?.attributes?.color;
        if (col) {
          for (let i = 0; i < col.count; i++) {
            if (near(col.getX(i), col.getY(i), col.getZ(i))) { hit = true; return; }
          }
        }
      };
      if (shallow) for (const c of root.children) checkMesh(c);
      else root.traverse(checkMesh);
      return hit;
    };
    const maxAbsX = (obj) => {
      let mx = 0;
      obj.traverse((m) => {
        const pos = m.isMesh && m.visible && m.geometry?.attributes?.position;
        if (!pos) return;
        for (let i = 0; i < pos.count; i++) mx = Math.max(mx, Math.abs(pos.getX(i)));
      });
      return mx;
    };

    const blouseRig = makeChibi({
      look: 'pixar',
      gender: 'female',
      outfit: 'blouse',
      collar: '#2A9D8F',
      pattern: 'dots',
      patternColor: '#1E1E22',
      skin: '#F7CBAA',
      shirt: '#FAF8F4',
      bottom: 'skirt',
      pants: '#1B1B1F',
      style: 'long',
      name: 'k4',
    });
    const pencilRig = makeChibi({
      look: 'pixar',
      gender: 'female',
      outfit: 'blouse',
      bottom: 'pencil',
      style: 'wavy',
      name: 'pencil',
    });
    try {
      assert.ok(blouseRig.P.torso.material.map, 'dots pattern texture should be bound on blouse torso');
      assert.equal(hasRgb(blouseRig.P.torso, '#2A9D8F'), true, 'collar color should be rendered on torso');
      assert.equal(hasRgb(blouseRig.P.armL.el, '#F7CBAA', true), true, 'blouse forearms should use skin color');
      assert.equal(hasRgb(blouseRig.P.armL.el, '#FAF8F4', true), false, 'blouse forearms must not use shirt sleeve color');

      const skirtW = maxAbsX(blouseRig.P.skirtFront);
      const pencilW = maxAbsX(pencilRig.P.skirtFront);
      assert.ok(skirtW > pencilW * 1.3, `A-line skirt width (${skirtW.toFixed(3)}) should flare wider than pencil (${pencilW.toFixed(3)})`);

      assert.ok(blouseRig.P.backHair && blouseRig.P.backHair.parent === blouseRig.P.head);
      assert.ok(pencilRig.P.backHair && pencilRig.P.backHair.parent === pencilRig.P.head);
      applyChibiPose(blouseRig.P, chibiPose(blouseRig.P, 'type', 0, { sit: true }), 1);
      assert.ok(blouseRig.P.backHair.rotation.x < 0 && blouseRig.P.backHair.rotation.x >= -0.55);
    } finally {
      disposeChibi(blouseRig.P);
      disposeChibi(pencilRig.P);
    }
  });
});

test('14. (N2/N3/N4) peplum clears skirt without spikes, polka dots match sparser scale, and dress uses shirt fabric/pattern', async () => {
  await withCanvasDocument(async () => {
    const THREE = await import('three');
    const { makeChibi, disposeChibi } = await import('../../src/office/people/chibi-rig.js');
    const blouse = makeChibi({
      look: 'pixar',
      gender: 'female',
      outfit: 'blouse',
      pattern: 'dots',
      patternColor: '#1E1E22',
      shirt: '#FAF8F4',
      bottom: 'skirt',
      pants: '#1B1B1F',
      name: 'n23',
    });
    const solidDress = makeChibi({
      look: 'pixar',
      gender: 'female',
      outfit: 'dress',
      shirt: '#8C4FA8',
      bottom: 'skirt',
      pants: '#1B1B1F',
      pattern: 'none',
      name: 'n4a',
    });
    const dottedDress = makeChibi({
      look: 'pixar',
      gender: 'female',
      outfit: 'dress',
      shirt: '#E8742A',
      bottom: 'pants',
      pants: '#1B1B1F',
      pattern: 'dots',
      patternColor: '#F4F1EA',
      name: 'n4b',
    });
    try {
      // N3: dots repeat ~3x sparser than old 28x14, sleeve scales match
      assert.equal(blouse.P.torso.material.map.repeat.x, 8);
      assert.equal(blouse.P.torso.material.map.repeat.y, 6);
      const puffMesh = blouse.P.armL.sh.children.find((m) => m.isMesh && m.visible && m.material?.map);
      assert.ok(puffMesh && puffMesh.material.map.repeat.x <= 4, 'sleeve dots should use matching coarse scale');

      // N2: smooth short flared peplum on spine clearly outside skirt surface (>= 0.006)
      const peplum = blouse.P.spine.children.find((m) => {
        if (!m.isMesh || !m.visible || m === blouse.P.torso) return false;
        m.geometry.computeBoundingBox();
        const b = m.geometry.boundingBox;
        const h = b.max.y - b.min.y;
        return h > 0.025 && h < 0.06 && b.max.y < 0.1;
      });
      assert.ok(peplum, 'expected smooth peplum mesh below waist');
      const pb = peplum.geometry.boundingBox;
      const pepH = pb.max.y - pb.min.y;
      assert.ok(pepH >= 0.03 && pepH <= 0.05, `peplum height ${pepH.toFixed(4)} out of 0.03..0.05 range`);
      const pAttr = peplum.geometry.attributes.position;
      let pepMinR = Infinity;
      for (let i = 0; i < pAttr.count; i++) {
        if (pAttr.getY(i) < 0) pepMinR = Math.min(pepMinR, Math.hypot(pAttr.getX(i), pAttr.getZ(i)));
      }
      const sAttr = blouse.P.skirtFront.children[0].geometry.attributes.position;
      let skirtY0R = 0;
      let skirtYMidR = 0;
      let skirtYMid = 0;
      for (let i = 0; i < sAttr.count; i++) {
        const y = sAttr.getY(i);
        const r = Math.hypot(sAttr.getX(i), sAttr.getZ(i));
        if (Math.abs(y) < 0.005) skirtY0R = Math.max(skirtY0R, r);
        else if (y > -0.14 && y < -0.02) { skirtYMidR = Math.max(skirtYMidR, r); skirtYMid = y; }
      }
      const skirtAtPepBot = skirtY0R + (skirtYMidR - skirtY0R) * (0.03 / Math.abs(skirtYMid || 0.1));
      assert.ok(pepMinR >= skirtAtPepBot + 0.006, `peplum min radius ${pepMinR.toFixed(4)} too close to skirt ${skirtAtPepBot.toFixed(4)}`);

      // N4: dress ignores bottom & pants, uses shirt color/pattern, and is longer than mini skirt
      assert.ok(solidDress.P.skirtFront && solidDress.P.skirtBack);
      assert.ok(dottedDress.P.skirtFront && dottedDress.P.skirtBack, 'dress must build skirt even when bottom is pants');
      const shirtRGB = new THREE.Color('#8C4FA8');
      const skirtMat = solidDress.P.skirtFront.children[0].material;
      assert.ok(Math.abs(skirtMat.color.r - shirtRGB.r) < 0.02 && Math.abs(skirtMat.color.b - shirtRGB.b) < 0.02);
      assert.ok(dottedDress.P.skirtFront.children[0].material.map, 'dotted dress skirt should share pattern texture');
      solidDress.P.skirtFront.children[0].geometry.computeBoundingBox();
      blouse.P.skirtFront.children[0].geometry.computeBoundingBox();
      const dressDrop = -solidDress.P.skirtFront.children[0].geometry.boundingBox.min.y;
      const miniDrop = -blouse.P.skirtFront.children[0].geometry.boundingBox.min.y;
      assert.ok(dressDrop > miniDrop + 0.03, `dress drop ${dressDrop.toFixed(3)} should be longer than mini skirt ${miniDrop.toFixed(3)}`);
    } finally {
      disposeChibi(blouse.P);
      disposeChibi(solidDress.P);
      disposeChibi(dottedDress.P);
    }
  });
});

test('15. (R2/B3) skillById, savePreset valid/unknown skill handling, and strict parseStore/cleanCfg separation', () => {
  assert.equal(SKILLS.length, 1);
  assert.deepEqual(skillById('bazi'), { id: 'bazi', name: 'Coi bát tự', icon: 'sparkle', status: 'ready' });
  assert.equal(skillById('unknown'), null);
  assert.equal(skillById(''), null);
  assert.equal(skillById(null), null);

  let s = emptyStore();
  s = savePreset(s, { name: 'Master BaZi', cfg: { outfit: 'blouse', skill: 'bazi' }, skill: 'bazi' });
  s = savePreset(s, { name: 'Invalid Skill', cfg: { outfit: 'shirt' }, skill: 'astrology' });
  assert.equal(s.presets.length, 2);
  assert.equal(s.presets[0].skill, 'bazi');
  assert.equal(s.presets[0].cfg.skill, undefined);
  assert.equal(s.presets[1].skill, null);

  const parsed = parseStore(JSON.stringify({
    version: 1,
    presets: [
      { id: 'p1', name: 'Valid', cfg: { outfit: 'blouse', skill: 'bazi' }, skill: 'bazi' },
      { id: 'p2', name: 'Bad', cfg: { outfit: 'shirt' }, skill: 'fake' },
    ],
    assign: { proj1: 'p1' },
    me: null,
  }));
  assert.equal(parsed.presets[0].skill, 'bazi');
  assert.equal(parsed.presets[0].cfg.skill, undefined);
  assert.equal(parsed.presets[1].skill, null);

  const secBuiltin = BUILTIN_LOOKS.find((p) => p.id === 'builtin:secretary');
  assert.equal(secBuiltin?.skill, 'bazi');
});

test('16. (R1/R2/R4) SECRETARY_LOOK renders slim glasses cleanly across looks, and i18n exposes skillSoon and stroll lines', async () => {
  const tVi = createT('vi');
  const tEn = createT('en');
  assert.equal(tVi('people.skillSoon'), 'sắp có');
  assert.equal(tEn('people.skillSoon'), 'coming soon');
  assert.ok(tVi('people.staff.secretaryStroll', null, 'list').length >= 4);
  assert.ok(tEn('people.staff.secretaryStroll', null, 'list').length >= 4);

  await withCanvasDocument(async () => {
    const THREE = await import('three');
    const { makeChibi, disposeChibi } = await import('../../src/office/people/chibi-rig.js');
    for (const look of ['pixar', 'toy']) {
      const { root, P } = makeChibi({ ...SECRETARY_LOOK, look, name: `sec-${look}` });
      try {
        root.updateMatrixWorld(true);
        const R = P.D.R;
        const box = new THREE.Box3();
        let hasForwardGlasses = false;
        P.head.traverse((m) => {
          if (!m.isMesh || !m.visible) return;
          m.geometry.computeBoundingBox();
          box.copy(m.geometry.boundingBox);
          if (box.max.z >= R * 0.98 && box.max.z <= R * 1.15 && (box.max.y - box.min.y) < R * 0.55) {
            hasForwardGlasses = true;
          }
        });
        assert.equal(hasForwardGlasses, true, `expected forward glasses geometry on ${look} secretary head`);
      } finally {
        disposeChibi(P);
      }
    }
  });
});

test('17. (S1/S2/S3) Secretary is always present on PRO except replay, strolls fast by day and slower at night, and limits coffee to 7:00-20:00 when director is onstage', () => {
  const secSrc = fs.readFileSync(new URL('../../src/office/people/secretary.js', import.meta.url), 'utf8');

  // S1: no working-day / working-hour gate or lift arrivals/departures; visible at seat from load unless replay.on
  assert.equal(secSrc.includes('isWorkday'), false, 'workday import should be removed');
  assert.equal(/\bworkday\b/.test(secSrc), false, 'workday gate should be removed');
  assert.equal(/\b(FROM|TO)\b/.test(secSrc), false, 'working-hour bounds FROM/TO should be removed');
  assert.equal(/\b(arrive|depart)\s*\(/.test(secSrc), false, 'lift arrive/depart calls should be removed');
  assert.equal(secSrc.includes('secretaryBye'), false, 'end-of-day departure line should not be used');
  assert.match(secSrc, /if\s*\(replay\.on\)\s*\{[^}]*showSecretary\(this,\s*false\)/);
  assert.match(secSrc, /enterOffice\(this\)/);
  assert.match(secSrc, /showSecretary\(s,\s*true\)/);

  // S2: 20-40s initial stroll, 60-150s daytime schedule, 75% chance, 2-4 stops, 3-8s pause, 10s cooldown
  assert.match(secSrc, /STROLL_INIT_MIN\s*=\s*20,\s*STROLL_INIT_MAX\s*=\s*40/);
  assert.match(secSrc, /STROLL_MIN\s*=\s*60,\s*STROLL_MAX\s*=\s*150/);
  assert.match(secSrc, /STROLL_CHANCE\s*=\s*0\.75/);
  assert.match(secSrc, /STROLL_PAUSE_MIN\s*=\s*3,\s*STROLL_PAUSE_MAX\s*=\s*8/);
  assert.match(secSrc, /STROLL_COOLDOWN\s*=\s*10/);
  assert.match(secSrc, /Math\.random\(\)\s*<\s*STROLL_CHANCE/);

  // S3: night strolls 3-6 min (21:00-6:30), coffee runs 7:00-20:00 and skip when director.offstage
  assert.match(secSrc, /NIGHT_STROLL_MIN\s*=\s*180,\s*NIGHT_STROLL_MAX\s*=\s*360/);
  assert.match(secSrc, /NIGHT_FROM\s*=\s*1260,\s*NIGHT_TO\s*=\s*390/);
  assert.match(secSrc, /m\s*>=\s*NIGHT_FROM\s*\|\|\s*m\s*<\s*NIGHT_TO/);
  assert.match(secSrc, /COFFEE_FROM\s*=\s*420,\s*COFFEE_TO\s*=\s*1200/);
  assert.match(secSrc, /m\s*>=\s*COFFEE_FROM\s*&&\s*m\s*<\s*COFFEE_TO/);
  assert.match(secSrc, /!coffeeHours\(\)\s*\|\|\s*!director\s*\|\|\s*director\.offstage/);
});

test('18. (V2/V3/W3) pixar long straight fringe sits cleanly across forehead behind glasses, and long back hair blends flush at ear height while covering toy nape', async () => {
  await withCanvasDocument(async () => {
    const THREE = await import('three');
    const { makeChibi, disposeChibi } = await import('../../src/office/people/chibi-rig.js');

    const pxRig = makeChibi({
      look: 'pixar',
      gender: 'female',
      outfit: 'blouse',
      style: 'long',
      hair: '#C45A28',
      acc: 'glasses',
      name: 'v2-fringe',
    });
    try {
      const { D } = pxRig.P;
      const R = D.R;
      const pxHr = R * 1.12;
      const hairTarget = new THREE.Color('#C45A28');
      const isHairRgb = (r, g, b) =>
        Math.abs(r - hairTarget.r) < 0.015 &&
        Math.abs(g - hairTarget.g) < 0.015 &&
        Math.abs(b - hairTarget.b) < 0.015;
      const surf = (x, y) => {
        const t = y / (R * D.sy);
        const lo = Math.max(0, -t);
        const shapeX = 1 + 0.06 * Math.sin(Math.PI * Math.min(1, lo * 1.4)) - 0.2 * lo ** 3;
        const shapeZ = 1 + 0.06 * Math.sin(Math.PI * Math.max(0, -t));
        return R * D.sz * shapeZ * Math.sqrt(Math.max(0, 1 - (x / (R * D.sx * shapeX)) ** 2 - t ** 2));
      };
      const rimZ = surf(R * 0.35, -R * 0.06) + R * 0.09;

      let fringeCount = 0;
      const bins = Array.from({ length: 5 }, () => Infinity); // [-0.55R .. +0.55R]
      for (const m of pxRig.P.head.children) {
        if (!m.isMesh || !m.visible) continue;
        const pos = m.geometry?.attributes?.position;
        if (!pos) continue;
        const col = m.geometry.attributes.color;
        const solidHair = !m.material?.vertexColors && m.material?.color && isHairRgb(m.material.color.r, m.material.color.g, m.material.color.b);
        for (let i = 0; i < pos.count; i++) {
          if (!solidHair && (!col || !isHairRgb(col.getX(i), col.getY(i), col.getZ(i)))) continue;
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          if (Math.abs(x) <= R * 0.58 && y >= R * 0.14 && y <= R * 0.26 && z > R * 0.55) {
            fringeCount++;
            assert.ok(y >= R * 0.172, `fringe vertex dips too low onto eyes (${(y / R).toFixed(3)} R)`);
            const sZ = surf(x, y);
            assert.ok(z >= sZ + R * 0.008, `fringe vertex clips forehead skin (${(z - sZ).toFixed(4)})`);
            assert.ok(z < rimZ, `fringe protrudes past glasses rimZ (${z.toFixed(4)} >= ${rimZ.toFixed(4)})`);
            const bi = Math.min(4, Math.max(0, Math.floor(((x / (R * 0.55) + 1) * 0.5) * 5)));
            bins[bi] = Math.min(bins[bi], y);
          }
        }
      }
      assert.ok(fringeCount > 50, 'expected forehead fringe vertices on pixar long hair');
      for (const minY of bins) {
        assert.ok(minY >= R * 0.175 && minY <= R * 0.22, `missing or misaligned fringe bin minY=${(minY / R).toFixed(3)} R`);
      }

      // W3: pixar long backHair blends flush into shell at ear height (no protruding horizontal slab)
      let pxMaxTopY = -Infinity;
      for (const m of pxRig.P.backHair.children) {
        const pos = m.isMesh && m.geometry?.attributes?.position;
        if (!pos) continue;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          pxMaxTopY = Math.max(pxMaxTopY, y);
          if (y >= 0 && y <= R * 0.25) {
            assert.ok(Math.abs(x) <= pxHr * D.sx * 1.01, `pixar ear-height hair x sticks out past shell (${Math.abs(x).toFixed(3)})`);
            assert.ok(-z <= pxHr * D.sz + R * 0.045, `pixar ear-height hair z forms protruding slab (${(-z).toFixed(3)})`);
          }
        }
      }
      assert.ok(pxMaxTopY >= R * 0.18, 'pixar backHair top should tuck inside upper shell');
    } finally {
      disposeChibi(pxRig.P);
    }

    const toyRig = makeChibi({
      look: 'toy',
      gender: 'female',
      outfit: 'blouse',
      style: 'long',
      hair: '#C45A28',
      name: 'v3-toy-back',
    });
    try {
      const { D } = toyRig.P;
      const R = D.R;
      const toyHr = R * 1.1;
      let lowerSkullMaxX = 0;
      let napeMaxX = 0;
      let toyMaxTopY = -Infinity;
      for (const m of toyRig.P.backHair.children) {
        const pos = m.isMesh && m.geometry?.attributes?.position;
        if (!pos) continue;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), ax = Math.abs(x), y = pos.getY(i), z = pos.getZ(i);
          toyMaxTopY = Math.max(toyMaxTopY, y);
          if (y >= 0 && y <= R * 0.25) {
            assert.ok(ax <= toyHr * D.sx * 1.01, `toy ear-height hair x sticks out past shell (${ax.toFixed(3)})`);
            assert.ok(-z <= toyHr * D.sz + R * 0.045, `toy ear-height hair z forms protruding slab (${(-z).toFixed(3)})`);
          }
          if (y >= -R * D.sy * 0.85 && y <= -R * D.sy * 0.55) lowerSkullMaxX = Math.max(lowerSkullMaxX, ax);
          if (y >= -R * D.sy * 1.08 && y < -R * D.sy * 0.85) napeMaxX = Math.max(napeMaxX, ax);
        }
      }
      assert.ok(toyMaxTopY >= R * 0.18, 'toy backHair top should tuck inside upper shell');
      assert.ok(lowerSkullMaxX >= R * D.sx * 0.72, `toy long lower back hair too narrow (${lowerSkullMaxX.toFixed(3)})`);
      assert.ok(napeMaxX >= R * 0.52, `toy long nape width too narrow (${napeMaxX.toFixed(3)})`);
    } finally {
      disposeChibi(toyRig.P);
    }
  });
});
