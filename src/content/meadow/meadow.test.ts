import { describe, expect, it } from 'vitest';
import { dot, length, normalize, sub, type Vec3 } from '../../lib/math/math';
import { groundNormal, groundRadius } from '../../lib/physics/collision';
import { PLAYER_RADIUS } from '../../lib/character/player';
import { keepInside, MEADOW, MEADOW_CENTER, MEADOW_GROUND, MeadowGround, meadowHeight, meadowPoint, meadowSwell } from './objects/meadowTerrain';
import { CAMCORDER, formatTimecode, hudTextRects, hudUnit, recDotOn } from './objects/camcorder';
import { filmLookUnit } from '../../lib/shading/post/passes/filmLook/params';
import { createPassRandom } from '../../lib/shading/post/passes/random';
import { createRandom } from '../../lib/math/random';
import { createGiants, GIANTS, giantSegments, stepGiant } from './objects/giants';
import { Lightning, LIGHTNING, lightningStrike, strikeFlash } from './objects/lightning';
import { RAIN, rainVelocity } from './objects/rain';
import { growScale, SKY_TVS, SkyTvField, skyTvAt } from './objects/skyTvs';
import { Wind, windDirection, windStrength, WIND } from './objects/wind';
import { FIRST_PERSON, FirstPersonCamera } from './firstPersonCamera';
import { MEADOW_SPAWN, MeadowWorld } from './world';
import { MEADOW_TUNING, TUNED } from './tuning';

describe('초원 땅', () => {
  it('땅 위의 점이 캐릭터가 걷는 땅의 높이와 맞는다', () => {
    for (const [x, z] of [[0, 0], [37, -12], [-80, 64], [120, 30], [-140, -60]]) {
      const p = meadowPoint(x, z);
      const fromCenter = sub(p, MEADOW_CENTER);
      const dir = normalize(fromCenter);
      expect(length(fromCenter)).toBeCloseTo(groundRadius(MEADOW_GROUND, dir), 4);
      // 수평 좌표를 그대로 되찾는다 (높이 함수가 수평 좌표로 정해진다).
      expect(dir[0] * MEADOW.curvature).toBeCloseTo(x, 2);
      expect(dir[2] * MEADOW.curvature).toBeCloseTo(z, 2);
    }
  });

  it('분지 안은 걸어 오를 수 있을 만큼 완만하다', () => {
    let steepest = 0;
    for (let x = -MEADOW.bound; x <= MEADOW.bound; x += 3.7) {
      for (let z = -MEADOW.bound; z <= MEADOW.bound; z += 3.7) {
        if (Math.hypot(x, z) > MEADOW.bound) continue;
        const dir = normalize(sub(meadowPoint(x, z), MEADOW_CENTER));
        steepest = Math.max(steepest, Math.acos(dot(dir, groundNormal(MEADOW_GROUND, dir))));
      }
    }
    expect((steepest * 180) / Math.PI).toBeLessThan(35);
  });

  it('가장자리가 분지 안쪽보다 높이 솟는다', () => {
    const inner = Math.max(...[0, 1, 2, 3].map((k) => meadowHeight(60 * Math.cos(k), 60 * Math.sin(k))));
    expect(meadowHeight(0, 200)).toBeGreaterThan(inner + 8);
  });

  it('분지 밖으로 나간 자리를 안으로 되돌린다', () => {
    expect(keepInside([10, 0, 20])).toBeNull();
    const back = keepInside([300, 5, 0]);
    expect(back?.position).toEqual([MEADOW.bound, 5, 0]);
    expect(back?.outward).toEqual([1, 0, 0]);
  });
});

describe('초원 월드', () => {
  it('시작 지점 캐릭터가 너울 치는 땅 위에 서 있다', () => {
    expect(length(sub(MEADOW_SPAWN, meadowPoint(0, 0, 0, 0)))).toBeCloseTo(PLAYER_RADIUS, 4);
    const world = new MeadowWorld();
    // 너울이 오르내리는 동안 캐릭터가 땅에서 크게 떨어지거나 파묻히지 않는다.
    for (let i = 0; i < 1200; i++) {
      world.fixedStep(1 / 120, { direction: [0, 0, 0] });
      if (i < 120) continue;
      const p = world.player.position;
      const above = length(sub(p, MEADOW_CENTER)) - groundRadius(world.ground, normalize(sub(p, MEADOW_CENTER)));
      expect(above).toBeGreaterThan(PLAYER_RADIUS * 0.8);
      // 물마루가 빠르게 내려갈 때는 잠깐 살짝 뜬다.
      expect(above).toBeLessThan(PLAYER_RADIUS * 2);
    }
  });

  it('걸어서 분지 밖으로 나가지 못한다', () => {
    const world = new MeadowWorld();
    world.player.position = meadowPoint(MEADOW.bound - 2, 0, PLAYER_RADIUS);
    world.player.previousPosition = world.player.position;
    for (let i = 0; i < 600; i++) world.fixedStep(1 / 120, { direction: [1, 0, 0] });
    expect(Math.hypot(world.player.position[0], world.player.position[2])).toBeLessThanOrEqual(MEADOW.bound + 1e-6);
  });

  it('해는 땅 위에 떠 있다 (낮)', () => {
    const world = new MeadowWorld();
    const env = world.environment(1);
    expect(env.lightDirection[1]).toBeGreaterThan(0.5);
  });
});

describe('초원 바람', () => {
  it('세기가 잔잔함과 거셈 사이를 오간다', () => {
    const samples = Array.from({ length: 800 }, (_, i) => windStrength(i * 0.25));
    expect(Math.min(...samples)).toBeCloseTo(WIND.calm, 2);
    expect(Math.max(...samples)).toBeGreaterThan(0.95);
  });

  it('방향은 단위 벡터이고 기본 방향 둘레에서 흔들린다', () => {
    for (let t = 0; t < WIND.headingPeriod; t += 5) {
      const [x, z] = windDirection(t);
      expect(Math.hypot(x, z)).toBeCloseTo(1, 6);
      expect(x * Math.cos(WIND.heading) + z * Math.sin(WIND.heading)).toBeGreaterThan(Math.cos(WIND.headingSwing) - 1e-9);
    }
  });

  it('첫 화면에서 바람이 불고, 돌풍 띠가 앞으로 나아간다', () => {
    const wind = new Wind();
    expect(wind.frame(1).strength).toBeGreaterThan(0.5);
    for (let i = 0; i < 120; i++) wind.step(1 / 120);
    const after = wind.frame(1);
    expect(after.gustTravel).toBeGreaterThan(WIND.gustSpeed[0] * 0.99);
    expect(after.time).toBeCloseTo(WIND.startTime + 1, 6);
    expect(wind.frame(0.5).gustTravel).toBeLessThan(after.gustTravel);
  });
});

describe('하늘 텔레비전', () => {
  const at = (x: number, z: number) => meadowPoint(x, z, PLAYER_RADIUS);
  const horizontal = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[2] - b[2]);

  it('같은 칸은 늘 같은 텔레비전이다', () => {
    expect(skyTvAt(1, 3, -7)).toEqual(skyTvAt(1, 3, -7));
    expect(skyTvAt(0, 3, -7)).not.toEqual(skyTvAt(0, 4, -7));
  });

  it('크기·높이·회전이 정한 범위 안이다', () => {
    let filled = 0;
    for (let layer = 0; layer < SKY_TVS.layers.length; layer++) {
      for (let ix = -10; ix < 10; ix++) {
        for (let iz = -10; iz < 10; iz++) {
          const tv = skyTvAt(layer, ix, iz);
          if (!tv) continue;
          filled++;
          expect(tv.size).toBeGreaterThanOrEqual(SKY_TVS.size[0]);
          expect(tv.size).toBeLessThanOrEqual(SKY_TVS.size[1]);
          expect(Math.hypot(...tv.rotation)).toBeCloseTo(1, 6);
          // 높이를 더하면 수평 자리도 h/R만큼 바깥으로 밀리므로 비탈에서 조금 어긋난다.
          const ground = meadowPoint(tv.position[0], tv.position[2]);
          const altitude = length(sub(tv.position, MEADOW_CENTER)) - length(sub(ground, MEADOW_CENTER));
          expect(altitude).toBeGreaterThan(SKY_TVS.layers[layer].altitude[0] - 1.5);
          expect(altitude).toBeLessThan(SKY_TVS.layers[layer].altitude[1] + 1.5);
        }
      }
    }
    const total = SKY_TVS.layers.length * 400;
    expect(filled / total).toBeGreaterThan(SKY_TVS.fill - 0.08);
    expect(filled / total).toBeLessThan(SKY_TVS.fill + 0.08);
  });

  it('플레이어 둘레에 스폰하고, 멀어지면 없앤다', () => {
    const field = new SkyTvField();
    const first = field.update(at(0, 0), 0);
    expect(first.spawned).toBeGreaterThan(300);
    for (const tv of field.tvs) expect(horizontal(tv.position, [0, 0, 0])).toBeLessThan(SKY_TVS.despawnRadius);

    const keysBefore = new Set([...field.tvs].map((tv) => tv.key));
    const player = at(120, -60);
    const moved = field.update(player, 10);
    expect(moved.spawned).toBeGreaterThan(0);
    expect(moved.despawned).toBeGreaterThan(0);
    for (const tv of field.tvs) {
      expect(horizontal(tv.position, player)).toBeLessThanOrEqual(SKY_TVS.despawnRadius);
      // 새로 스폰한 것만 새 시각을 갖는다.
      expect(tv.spawnedAt).toBe(keysBefore.has(tv.key) ? 0 : 10);
    }
    // 같은 자리에서 다시 불러도 바뀌지 않는다.
    expect(field.update(player, 11)).toEqual({ spawned: 0, despawned: 0 });
  });

  it('돌아오면 같은 자리에 같은 텔레비전이 있다', () => {
    const field = new SkyTvField();
    field.update(at(0, 0), 0);
    const original = new Map([...field.tvs].map((tv) => [tv.key, tv.position]));
    field.update(at(400, 0), 1);
    field.update(at(0, 0), 2);
    for (const tv of field.tvs) if (original.has(tv.key)) expect(tv.position).toEqual(original.get(tv.key));
    expect(field.count).toBe(original.size);
  });

  it('스폰되면 커지며 나타난다', () => {
    expect(growScale(0)).toBeCloseTo(0, 6);
    expect(growScale(SKY_TVS.growSeconds)).toBeCloseTo(1, 6);
    expect(growScale(Infinity)).toBeCloseTo(1, 6);
    expect(Math.max(...[0.5, 0.6, 0.7, 0.8].map((k) => growScale(k * SKY_TVS.growSeconds)))).toBeGreaterThan(1);
  });

  it('월드가 플레이어를 따라 하늘 텔레비전을 스폰한다', () => {
    const world = new MeadowWorld();
    expect(world.skyTvs.count).toBeGreaterThan(300);
    for (const tv of world.skyTvList()) expect(growScale(world.time - tv.spawnedAt)).toBe(1);
  });
});

describe('비', () => {
  it('빗줄기가 아래로 떨어지고 바람 방향으로 밀리며, 바람이 셀수록 더 비스듬하다', () => {
    const calm = rainVelocity({ direction: [0.6, -0.8], strength: 0, gustTravel: 0, time: 0 });
    const gusty = rainVelocity({ direction: [0.6, -0.8], strength: 1, gustTravel: 0, time: 0 });
    expect(calm[1]).toBe(-RAIN.fallSpeed);
    expect(Math.hypot(calm[0], calm[2])).toBeCloseTo(RAIN.drift[0], 6);
    expect(Math.hypot(gusty[0], gusty[2])).toBeCloseTo(RAIN.drift[1], 6);
    expect(gusty[0] / gusty[2]).toBeCloseTo(0.6 / -0.8, 6);
    // 가장 거센 바람에도 빗줄기는 수직에서 45도보다 덜 기운다.
    expect(Math.hypot(gusty[0], gusty[2])).toBeLessThan(RAIN.fallSpeed);
  });
});

describe('번개', () => {
  it('같은 번호의 번개는 늘 같고, 플레이어 둘레 정해진 거리와 구름 높이에서 친다', () => {
    const player = MEADOW_SPAWN;
    for (let i = 0; i < 40; i++) {
      const a = lightningStrike(i, 10, player);
      expect(lightningStrike(i, 10, player)).toEqual(a);
      const distance = Math.hypot(a.cloud[0] - player[0], a.cloud[2] - player[2]);
      expect(distance).toBeGreaterThan(LIGHTNING.distance[0] - 1);
      expect(distance).toBeLessThan(LIGHTNING.distance[1] + 1);
      expect(a.cloud[1]).toBeGreaterThan(LIGHTNING.cloudHeight[0] - 30);
      if (a.bolt.length > 0) {
        expect(a.bolt).toHaveLength(LIGHTNING.segments + 1);
        expect(a.bolt[0]).toEqual(a.cloud);
        // 줄기는 땅까지 내려온다.
        expect(a.bolt[a.bolt.length - 1][1]).toBeLessThan(a.cloud[1] - 40);
      } else {
        expect(a.branches).toHaveLength(0);
      }
    }
  });

  it('번쩍임은 치는 순간 가장 밝고, 잦아들어 끝난다', () => {
    const strike = lightningStrike(3, 5, MEADOW_SPAWN);
    expect(strikeFlash(strike, 4.9)).toBe(0);
    expect(strikeFlash(strike, 5)).toBe(1);
    expect(strikeFlash(strike, 5 + LIGHTNING.duration + 0.01)).toBe(0);
    for (const { offset, strength } of strike.pulses) expect(strikeFlash(strike, 5 + offset + 1e-9)).toBeGreaterThanOrEqual(strength - 1e-6);
  });

  it('번개는 정해진 간격으로 치고, 칠 때 초원이 번개 쪽에서 밝아진다', () => {
    const lightning = new Lightning();
    let strikes = 0;
    let last: unknown;
    for (let t = 0; t < 120; t += 1 / 60) {
      lightning.step(t, MEADOW_SPAWN);
      if (lightning.current !== last) {
        strikes++;
        last = lightning.current;
      }
    }
    expect(strikes).toBeGreaterThanOrEqual(120 / LIGHTNING.interval[1] - 1);
    expect(strikes).toBeLessThanOrEqual(120 / LIGHTNING.interval[0] + 1);

    const world = new MeadowWorld();
    const calm = world.environment(1);
    while (world.lightningFlash() < 0.9) world.fixedStep(1 / 60, { direction: [0, 0, 0] });
    const lit = world.environment(1);
    expect(lit.lightColor[0]).toBeGreaterThan(calm.lightColor[0] * 2);
    expect(lit.background[2]).toBeGreaterThan(calm.background[2]);
    const toward = world.lightning.direction(world.player.position)!;
    expect(dot(lit.lightDirection, toward)).toBeGreaterThan(dot(calm.lightDirection, toward));
  });
});

describe('땅 너울', () => {
  it('너울이 시간에 따라 흘러가고, 높이는 정해진 폭 안이다', () => {
    const peak = MEADOW.swells.reduce((sum, [a]) => sum + a, 0) * MEADOW.swellStrength;
    let changed = 0;
    for (const [x, z] of [[0, 0], [12, -30], [-70, 44]]) {
      for (let t = 0; t < 20; t += 0.7) {
        const h = meadowSwell(x, z, t);
        expect(Math.abs(h)).toBeLessThanOrEqual(peak + 1e-9);
        if (Math.abs(h - meadowSwell(x, z, t + 0.5)) > 0.05) changed++;
      }
    }
    expect(changed).toBeGreaterThan(30);
  });

  it('걷는 땅의 높이가 너울을 더한 땅 위의 점과 맞는다', () => {
    const ground = new MeadowGround();
    ground.time = 7.3;
    for (const [x, z] of [[0, 0], [37, -12], [-80, 64]]) {
      const p = meadowPoint(x, z, 0, ground.time);
      const fromCenter = sub(p, MEADOW_CENTER);
      expect(length(fromCenter)).toBeCloseTo(groundRadius(ground, normalize(fromCenter)), 3);
      expect(meadowPoint(x, z, 0, 0)).not.toEqual(meadowPoint(x, z, 0, 3));
    }
  });
});

describe('원경의 거인', () => {
  it('거인들이 고리 안에 불규칙하게 놓이고, 서 있는 거인과 걷는 거인이 섞여 있다', () => {
    const giants = createGiants();
    expect(giants).toHaveLength(GIANTS.count);
    expect(createGiants()).toEqual(giants);
    for (const g of giants) {
      const r = Math.hypot(g.x, g.z);
      expect(r).toBeGreaterThanOrEqual(GIANTS.ring[0]);
      expect(r).toBeLessThanOrEqual(GIANTS.ring[1]);
      expect(g.height).toBeGreaterThanOrEqual(GIANTS.height[0]);
    }
    expect(giants.some((g) => g.walking)).toBe(true);
    expect(giants.some((g) => !g.walking)).toBe(true);
    // 고르게 나뉘지 않았다: 이웃 사이 각도가 서로 다르다.
    const angles = giants.map((g) => Math.atan2(g.z, g.x)).sort((a, b) => a - b);
    const gaps = angles.slice(1).map((a, i) => a - angles[i]);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(0.2);
  });

  it('걷는 거인은 오래 걸어도 고리 근처에 머물고 플레이어에게 다가오지 않는다', () => {
    const giants = createGiants();
    const player: [number, number, number] = [120, 0, 60];
    let moved = 0;
    for (let i = 0; i < 60 * 600; i++) {
      for (const g of giants) {
        const before = [g.x, g.z];
        stepGiant(g, 1 / 60, i / 60, player);
        moved += Math.hypot(g.x - before[0], g.z - before[1]);
        const r = Math.hypot(g.x, g.z);
        expect(r).toBeGreaterThan(GIANTS.ring[0] - 60);
        expect(r).toBeLessThan(GIANTS.ring[1] + 60);
      }
    }
    expect(moved).toBeGreaterThan(1000);
    for (const g of giants) expect(Math.hypot(g.x - player[0], g.z - player[2])).toBeGreaterThan(GIANTS.keepAway - 40);
    // 10분(36,000걸음)을 흉내 내 혼자서도 3초쯤 걸린다. 전체 테스트를 함께 돌리면 기본 5초를 넘기므로 넉넉히 둔다 (2026-12-03).
  }, 20_000);

  it('거인의 몸은 땅에 선 사람 모양이다: 발이 땅 가까이, 머리가 키만큼 위에 있다', () => {
    for (const g of createGiants()) {
      const segments = giantSegments(g, 3);
      expect(segments).toHaveLength(11);
      const ground = meadowPoint(g.x, g.z);
      const up = normalize(sub(ground, MEADOW_CENTER));
      const heightOf = (p: Vec3) => dot(sub(p, ground), up);
      const head = segments[2];
      expect(heightOf(head.a)).toBeGreaterThan(g.height * 0.85);
      expect(heightOf(head.a) + head.radius).toBeLessThan(g.height * 1.05);
      const feet = [segments[4].b, segments[8].b].map(heightOf);
      for (const f of feet) expect(Math.abs(f)).toBeLessThan(g.height * 0.08);
    }
  });
});

describe('1인칭 카메라', () => {
  /** 몸이 서 있는 땅(몸 중심에서 충돌 구 반지름만큼 아래)에서 눈까지의 높이 */
  const eyeAboveGround = (eye: Vec3, body: Vec3) => length(sub(eye, MEADOW_CENTER)) - (length(sub(body, MEADOW_CENTER)) - PLAYER_RADIUS);

  it('눈이 땅에서 사람 눈 높이에 있다', () => {
    const world = new MeadowWorld();
    const camera = new FirstPersonCamera(world.player.position, MEADOW_CENTER, PLAYER_RADIUS);
    expect(eyeAboveGround(camera.position, world.player.position)).toBeCloseTo(FIRST_PERSON.eyeHeight, 1);
    expect(camera.view.fovY).toBeCloseTo((FIRST_PERSON.fovDegrees * Math.PI) / 180, 6);
  });

  it('위아래로 보는 각이 막혀 있고, 마우스를 아래로 움직이면 아래를 본다', () => {
    const camera = new FirstPersonCamera(MEADOW_SPAWN, MEADOW_CENTER, PLAYER_RADIUS);
    const up = normalize(sub(MEADOW_SPAWN, MEADOW_CENTER));
    camera.applyLook(0, 100);
    expect(dot(camera.look, up)).toBeLessThan(0);
    camera.applyLook(0, -100000);
    expect(camera.pitch).toBeCloseTo(FIRST_PERSON.maxPitch, 6);
    // 좌우로 돌아도 진행 방향은 땅에 접한다.
    camera.applyLook(500, 0);
    expect(dot(camera.forward, up)).toBeCloseTo(0, 6);
  });

  it('몸을 따라가며 높이는 부드럽게 맞춘다', () => {
    const camera = new FirstPersonCamera(MEADOW_SPAWN, MEADOW_CENTER, PLAYER_RADIUS);
    const body = meadowPoint(20, -10, PLAYER_RADIUS);
    camera.follow(body, 1 / 60);
    // 수평 자리는 바로 옮긴다.
    const dir = normalize(sub(camera.position, MEADOW_CENTER));
    expect(dot(dir, normalize(sub(body, MEADOW_CENTER)))).toBeCloseTo(1, 9);
    for (let i = 0; i < 120; i++) camera.follow(body, 1 / 60);
    expect(eyeAboveGround(camera.position, body)).toBeCloseTo(FIRST_PERSON.eyeHeight, 2);
  });
});

describe('캠코더 화면', () => {
  it('녹화 시간을 HH:MM:SS로 센다', () => {
    expect(formatTimecode(0)).toBe('00:00:00');
    expect(formatTimecode(4.9)).toBe('00:00:04');
    expect(formatTimecode(61)).toBe('00:01:01');
    expect(formatTimecode(3 * 3600 + 25 * 60 + 7.5)).toBe('03:25:07');
    expect(formatTimecode(-3)).toBe('00:00:00');
    expect(formatTimecode(100 * 3600 + 2)).toBe('00:00:02');
  });

  it('REC 점은 한 주기의 앞 절반에 켜진다', () => {
    const b = CAMCORDER.blinkSeconds;
    expect(recDotOn(0)).toBe(true);
    expect(recDotOn(b * 0.4)).toBe(true);
    expect(recDotOn(b * 0.6)).toBe(false);
    expect(recDotOn(b * 7.2)).toBe(true);
  });

  it('HUD 글자 칸은 화면 크기와 상관없이 모서리 테 안에 있다', () => {
    for (const [width, height] of [[1280, 720], [1920, 1080], [390, 844], [2560, 1080]]) {
      const unit = hudUnit(width, height);
      const w = width / unit;
      const h = height / unit;
      // 기준 화면보다 작아지지 않는다.
      expect(w).toBeGreaterThanOrEqual(CAMCORDER.designSize[0] - 1e-6);
      expect(h).toBeGreaterThanOrEqual(CAMCORDER.designSize[1] - 1e-6);
      const m = CAMCORDER.margin;
      for (const [x, y, rw, rh] of Object.values(hudTextRects(w, h))) {
        expect(x).toBeGreaterThan(m);
        expect(y).toBeGreaterThan(m);
        expect(x + rw).toBeLessThan(w - m);
        expect(y + rh).toBeLessThan(h - m);
      }
    }
  });
});

describe('초원 스크린 패스', () => {
  it('맺힌 방울은 큰 겹일수록 자주 켜지고, 켜질 확률이 1을 넘지 않는다', () => {
    const { layers, chance } = TUNED.wetLens;
    for (let r = 1; r <= layers; r++) {
      const p = (layers + 1 - r) * chance;
      expect(p).toBeGreaterThan(0);
      expect(p).toBeLessThanOrEqual(1);
    }
  });

  it('빗방울 노이즈 난수가 엔진 난수와 같은 식이라 예전 빗방울 무늬와 같다', () => {
    const a = createPassRandom(2017);
    const b = createRandom(2017);
    for (let i = 0; i < 16; i++) expect(a()).toBe(b());
  });

  it('필름 룩의 주사선 단위가 예전 HUD 단위와 같다', () => {
    for (const [w, h] of [[1280, 720], [1920, 1080], [390, 844], [2560, 1080]]) {
      expect(filmLookUnit(w, h, TUNED.filmLook.scanlineHeight)).toBeCloseTo(hudUnit(w, h), 9);
    }
  });
});

describe('초원 튜닝', () => {
  it('저장된 tuning.json이 스키마와 맞는다', () => {
    expect(MEADOW_TUNING.problems).toEqual([]);
  });
});

describe('TSL 재질', () => {
  it('GPU 없이 모든 층의 재질을 만들 수 있다', async () => {
    const { MeadowFrame } = await import('./shaders/frame');
    const { MeadowTerrain } = await import('./shaders/terrain');
    const { createGroundMaterial, createGroundUniforms } = await import('./shaders/ground');
    const { createGrassMaterial, createGrassUniforms } = await import('./shaders/grass');
    const { createGiantMaterial, createGiantUniforms } = await import('./shaders/giant');
    const { createRainMaterial, createRainUniforms } = await import('./shaders/rain');
    const { createBoltMaterial, createCloudGlowMaterial, createLightningUniforms } = await import('./shaders/lightning');
    const { createSkyTvMaterial, createSkyTvGlowMaterial, createSkyTvStringMaterial, createSkyTvUniforms } = await import('./shaders/skyTv');
    const { GRASS_RINGS } = await import('./graphics/grassLayer');
    const frame = new MeadowFrame();
    const terrain = new MeadowTerrain();
    const lightning = createLightningUniforms();
    const tv = createSkyTvUniforms();
    const materials = [
      createGroundMaterial(frame, terrain, createGroundUniforms(1.25)),
      ...GRASS_RINGS.map((ring) => createGrassMaterial(ring, frame, terrain, createGrassUniforms())),
      createGiantMaterial(frame, createGiantUniforms()),
      createRainMaterial(frame, createRainUniforms()),
      createBoltMaterial(frame, lightning),
      createCloudGlowMaterial(frame, lightning),
      createSkyTvMaterial(frame, tv),
      createSkyTvGlowMaterial(frame, tv),
      createSkyTvStringMaterial(frame, tv),
    ];
    for (const material of materials) expect(material.fragmentNode).not.toBeNull();
  });
});

describe('초원 gpu 길', () => {
  it('조각마다 그림을 짓고, 프레임 값을 재질·인스턴스로 옮긴다 (번개가 치면 줄기를 짓는다)', async () => {
    const { RenderContext } = await import('../../lib/render');
    const { fakeGpu } = await import('../../lib/render/testing/fakeGpu');
    const { InstanceSet, Mesh } = await import('../../lib/scene');
    const { MeadowGpuScene } = await import('./graphics/gpu/meadowGpuScene');
    const { meadowFrameInput } = await import('.');
    const { GRASS_RINGS } = await import('./graphics/look');
    const { MEADOW_GROUND_COLOR } = await import('./world');
    const render = new RenderContext(fakeGpu().gpu, { onError: (e) => { throw e; } });
    const scene = new MeadowGpuScene(render, MEADOW_GROUND_COLOR);
    const world = new MeadowWorld();
    for (let i = 0; i < 4000 && !(world.lightning.current && world.lightningFlash() > 0.3); i++) world.fixedStep(1 / 60, { direction: [0, 0, 0] });
    const input = meadowFrameInput(world, 1);
    const view = { camera: { position: [0, 1.7, 0] as Vec3, target: [0, 1.7, -1] as Vec3, up: [0, 1, 0] as Vec3, fovY: 1, near: 0.05, far: 400 }, environment: world.environment(1) };
    scene.sync(input, view, 720);
    const meshes = new Map<string, InstanceType<typeof Mesh>>();
    const sets = new Map<string, InstanceType<typeof InstanceSet>>();
    scene.scene.traverse((n) => {
      if (n instanceof Mesh) meshes.set(n.name, n);
      if (n instanceof InstanceSet) sets.set(n.name, n);
    });
    GRASS_RINGS.forEach((ring, i) => expect(meshes.get(`meadow-grass-${i}`)?.instanceCount).toBe(ring.size * ring.size));
    expect(meshes.get('meadow-rain')?.instanceCount).toBe(RAIN.count);
    expect(sets.get('meadow-sky-tv')?.count).toBe(input.tvs.length);
    expect(sets.get('meadow-sky-tv-string')?.count).toBe(input.tvs.length);
    expect(sets.get('meadow-giants')?.count).toBe(input.giants.length);
    expect(input.strike).toBeDefined();
    const bolt = meshes.get('meadow-bolt')!;
    expect(bolt.geometry.hasAttribute('uv1')).toBe(input.strike!.bolt.length > 0);
    // 텔레비전 둘째 인스턴스: 크기에 자라는 몫을 곱하고, 사원수·몸통 색 몫·위상을 담는다
    const tvSet = sets.get('meadow-sky-tv')!;
    const tv = input.tvs[1];
    const at = tvSet.stride + tvSet.offsetOf('instanceTag');
    expect([...tvSet.data.subarray(at, at + 2)]).toEqual([Math.fround(tv.tint), Math.fround(tv.phase)]);
    scene.dispose();
  });
});
