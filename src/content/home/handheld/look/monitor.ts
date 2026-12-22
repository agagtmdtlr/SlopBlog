import { SURFACE_KINDS } from '../../../../lib/shading/surfaceKinds';
import { homeMaterialSpec, type HomeMaterialSpec } from './homeMaterial';
import { ROOM_BOOST } from './roomBoost';

/** CRT 모니터의 크기·색 값 (모델과 화면은 `graphics/gpu/homeModels.ts`·`graphics/gpu/homeScreens.ts`, docs/content/home/crtMonitor.md). 케이스와 한 벌인 소품(`caseMaterial.ts`)과 로봇 자리가 함께 쓴다 */
export const MONITOR = {
  /** 모델 단위(미터) → 월드 */
  scale: 1 / 0.09,
  /** 렌더 타깃 크기 (보이는 화면 4:3) */
  targetSize: [640, 480] as const,
  /** 케이스 색 (밝은 회백색 플라스틱) */
  caseColor: [0.9, 0.86, 0.78] as const,
  /**
   * 케이스가 스스로 내는 옅은 빛 (선형). 어두운 남색 방 빛만 받으면 회백색이 짙은 파랑으로 보여, 화면에서 새어 나온 빛을
   * 받는 셈으로 중립색을 조금 더한다 (2026-12-11)
   */
  caseFill: [0.012, 0.011, 0.01] as const,
  roughness: 0.45,
  /** 빛줄기 밖에서 묻히지 않게 방 빛에 곱하는 몫 (이어폰의 `roomBoost`와 같은 꾀) */
  roomBoost: ROOM_BOOST.monitor,
  /**
   * 화면 빛이 앞 책상에 번지는 자국 (2026-12-10 저녁 방): 크기(월드), 늘 있는 푸른 바탕빛.
   * 세기(화면 평균색에 곱함)는 튜닝 `screenLight.deskGlow`다 (편집기 "모니터 화면 빛 → 책상 번짐", 2026-12-17 광원 구조 개선으로 뺐다)
   */
  glow: { width: 8, depth: 6, base: [0.03, 0.045, 0.08] as const },
} as const;

/** 보이는 화면 가운데 (미터, 그룹 좌표 = Blender 좌표, 유리 곡면의 가운데 쯤). 화면 빛 자리이고, 앞쪽은 그룹 −y다 */
export const MONITOR_SCREEN_CENTER = [0, -0.03, 0.289] as const;

/** 아래 띠의 버튼 자리 (미터, 그룹 좌표: x 범위, z 범위) → 게임기와 같은 동작. `tools/blender/crtMonitor.py`의 버튼과 맞춘다 */
export const MONITOR_BUTTONS = [
  { control: 'left', x: [0.01, 0.065], z: [0.097, 0.123] },
  { control: 'right', x: [0.065, 0.12], z: [0.097, 0.123] },
  { control: 'start', x: [0.142, 0.168], z: [0.099, 0.121] },
  { control: 'select', x: [-0.139, -0.078], z: [0.106, 0.114] },
] as const;

/** 케이스를 누른 자리(미터, 그룹 좌표)의 버튼. 앞면 띠가 아니거나 버튼 밖이면 null (두 길이 함께 쓴다) */
export function monitorButtonAt(x: number, y: number, z: number): (typeof MONITOR_BUTTONS)[number]['control'] | null {
  if (y > -0.02) return null;
  return MONITOR_BUTTONS.find((b) => x >= b.x[0] && x <= b.x[1] && z >= b.z[0] && z <= b.z[1])?.control ?? null;
}

/**
 * 뒤 몸통 윗면 (미터, 그룹 좌표): 앞·뒤 끝의 y, 그곳의 윗면 높이 z와 반폭. `tools/blender/crtMonitor.py`의 `back` 몸통(`TUBE_*`)과 맞춘다.
 * 위에 태엽 양철 로봇(`robot.ts`)이 서고, 테스트가 로봇 자리를 이것으로 잰다
 */
export const MONITOR_TOP = {
  front: { y: 0.116, z: 0.41, halfWidth: 0.15 },
  back: { y: 0.4, z: 0.4, halfWidth: 0.125 },
} as const;

/** 모니터 케이스 재질 값 묶음 (광택 플라스틱, 그늘에서 옅게 스스로 밝다) */
export function monitorCaseSpec(): HomeMaterialSpec {
  return homeMaterialSpec({
    color: [...MONITOR.caseColor],
    emissive: [...MONITOR.caseFill],
    roughness: MONITOR.roughness,
    surface: SURFACE_KINDS.glossyPlastic,
    wear: 'plasticGlossy',
    roomBoost: MONITOR.roomBoost,
  });
}

/** CRT 모델 (리소스 `handheld/crt-monitor`): 화면 유리 메시 이름 (나머지 메시는 케이스) */
export const MONITOR_MODEL = { asset: 'handheld/crt-monitor', screenMesh: 'crt_screen' } as const;
