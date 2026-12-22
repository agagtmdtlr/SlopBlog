import { add, dot, lerp, normalize, scale, sub, type Vec3 } from '../../lib/math/math';
import type { Environment } from '../../runtime/frame';
import { PLAYER_RADIUS, Player, type MoveCommand } from '../../lib/character/player';
import { Giants, type GiantSegment } from './objects/giants';
import { Lightning, LIGHTNING } from './objects/lightning';
import { keepInside, MeadowGround, meadowPoint } from './objects/meadowTerrain';
import { SkyTvField, type SkyTv } from './objects/skyTvs';
import { Wind, type WindFrame } from './objects/wind';
import { TUNED } from './tuning';

/** 분지 한가운데, 시작할 때(시각 0)의 너울 위에서 시작한다. */
export const MEADOW_SPAWN: Vec3 = meadowPoint(0, 0, PLAYER_RADIUS, 0);

/**
 * 잔디 아래 땅의 색 (선형 RGB). 멀리 잔디가 사라진 곳도 잔디밭처럼 보이도록 풀빛이다. 땅은 `graphics/gpu/meadowGpuScene.ts`가 그린다.
 * 튜닝 값(`environment.groundAlbedo`) 배열 그 자체라 편집기에서 바꾸면 따라간다.
 */
export const MEADOW_GROUND_COLOR = TUNED.environment.groundAlbedo as Vec3;

const env = TUNED.environment;

/**
 * 비 오는 흐린 낮 (2026-11-28 사용자 요청, 맑은 하늘을 대체). 구름에 걸러진 햇빛은 약하고 회색이며, 하늘빛 앰비언트도 회색이라
 * 잔디의 채도가 낮아진다. 비가 오므로 빛을 더 낮추고 안개를 가까이 끌어와 시야가 뿌옇다 (2026-11-28 사용자 요청).
 * 해는 시작할 때 바라보는 쪽 하늘에 있고 움직이지 않는다.
 */
export const MEADOW_ENVIRONMENT: Environment = {
  // 빛·하늘·안개는 튜닝 값(`tuning.ts`의 environment)을 읽는다. 펼쳐 복사하면(`{ ...MEADOW_ENVIRONMENT }`) 그 순간의 값이 된다.
  get lightDirection() {
    return normalize(env.lightDirection as Vec3);
  },
  get lightColor() {
    return env.lightColor as Vec3;
  },
  get skyColor() {
    return env.skyColor as Vec3;
  },
  get groundColor() {
    return env.groundColor as Vec3;
  },
  // 화면 출력값(sRGB) 비 오는 어두운 회색 하늘
  get background() {
    return env.background as Vec3;
  },
  // 빗속이라 가까이서부터 뿌옇고, 먼 언덕은 회색 하늘빛 안개로 사라진다. 땅 메시 끝(260)보다 훨씬 앞에서 다 덮는다.
  get fog() {
    return { near: env.fogNear, far: env.fogFar };
  },
};

/** 플레이어가 이만큼 움직이면 하늘 텔레비전 칸을 다시 본다 (스폰 반경보다 훨씬 작다). */
const SKY_TV_RESPAWN_STEP = 4;

/** 초원 씬의 상태와 규칙. GPU와 DOM에 의존하지 않는다. */
export class MeadowWorld {
  readonly player = new Player(MEADOW_SPAWN);
  /** 플레이어가 걷는 땅. 너울이 굽이치므로 씬 시간을 따라간다. */
  readonly ground = new MeadowGround();
  readonly wind = new Wind();
  /** 플레이어 둘레 하늘에 스폰되는 텔레비전 */
  readonly skyTvs = new SkyTvField();
  /** 하늘 곳곳에 치는 번개 */
  readonly lightning = new Lightning();
  /** 원경을 걸어 다니는 거인들 */
  readonly giants = new Giants();
  /** 씬이 흐른 시간(초). 일시 정지하면 멈춘다. */
  time = 0;
  /** 하늘 텔레비전을 마지막으로 스폰한 플레이어 자리. 이만큼 움직였을 때만 칸을 다시 본다. */
  private skyTvAnchor: Vec3;

  constructor() {
    this.skyTvAnchor = this.player.position;
    this.skyTvs.update(this.player.position, -Infinity);
  }

  fixedStep(dt: number, command: MoveCommand): void {
    this.time += dt;
    this.ground.time = this.time;
    this.wind.step(dt);
    this.player.step(dt, command, this.ground);
    // 분지 가장자리 너머로는 가지 못한다. 바깥으로 가는 속도를 지운다.
    const inside = keepInside(this.player.position);
    if (inside) {
      this.player.position = inside.position;
      const out = dot(this.player.velocity, inside.outward);
      if (out > 0) this.player.velocity = sub(this.player.velocity, scale(inside.outward, out));
    }
    this.lightning.step(this.time, this.player.position);
    this.giants.step(dt, this.time, this.player.position);
    const [ax, , az] = this.skyTvAnchor;
    const [px, , pz] = this.player.position;
    if (Math.hypot(px - ax, pz - az) > SKY_TV_RESPAWN_STEP) {
      this.skyTvAnchor = this.player.position;
      this.skyTvs.update(this.player.position, this.time);
    }
  }

  /** 거인들의 캡슐 마디 */
  giantSegments(): GiantSegment[] {
    return this.giants.segments(this.time);
  }

  /** 지금 떠 있는 하늘 텔레비전 */
  skyTvList(): SkyTv[] {
    return [...this.skyTvs.tvs];
  }

  interpolatedPlayerPosition(alpha: number): Vec3 {
    return lerp(this.player.previousPosition, this.player.position, alpha);
  }

  windFrame(alpha: number): WindFrame {
    return this.wind.frame(alpha);
  }

  /** 잔디를 밀어 눕히는 몸 (가운데는 몸 중심). 1인칭이라 몸은 보이지 않지만 발치의 풀이 갈라진다. */
  grassPusher(alpha: number): { center: Vec3; radius: number } {
    return { center: this.interpolatedPlayerPosition(alpha), radius: PLAYER_RADIUS };
  }

  /** 지금 번개의 밝기 (0이면 번개가 없다) */
  lightningFlash(): number {
    return this.lightning.flash(this.time);
  }

  /**
   * 번개가 치면 번개 쪽에서 센 푸른 흰빛이 비치고(빛 방향이 번개 쪽으로 기운다),
   * 앰비언트와 하늘·안개 색도 밝아진다.
   */
  environment(alpha: number): Environment {
    const center = this.interpolatedPlayerPosition(alpha);
    const base: Environment = { ...MEADOW_ENVIRONMENT };
    const flash = this.lightningFlash();
    const toward = this.lightning.direction(center);
    if (flash <= 0 || !toward) return base;
    const { color, lightBoost, ambientBoost, backgroundBoost, directionPull } = LIGHTNING;
    const pull = Math.min(1, flash) * directionPull;
    const sky = add(base.background, scale(color, backgroundBoost * flash));
    return {
      ...base,
      lightDirection: normalize(add(scale(base.lightDirection, 1 - pull), scale(toward, pull))),
      lightColor: add(base.lightColor, scale(color, lightBoost * flash)),
      skyColor: add(base.skyColor, scale(color, ambientBoost * flash)),
      groundColor: add(base.groundColor, scale(color, ambientBoost * 0.4 * flash)),
      background: [Math.min(1, sky[0]), Math.min(1, sky[1]), Math.min(1, sky[2])],
    };
  }
}
