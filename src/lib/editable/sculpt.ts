import type { Vec3 } from './pick';

/**
 * 편집기의 지형 도구이 쓰는 창구 (docs/tools/editor/sculpt.md). 콘텐츠가 높낮이를 붓으로 고칠 수 있는 땅을 밝히면,
 * 편집기는 콘텐츠를 모른 채 붓 고르기·원 그리기·실행 취소·저장을 한다. 높이 계산은 콘텐츠(`lib/heightField`)가 한다.
 */

/** 붓 종류 (차례가 단축키 1~5) */
export const SCULPT_TOOLS = ['raise', 'lower', 'flatten', 'smooth', 'roughen'] as const;
export type SculptTool = (typeof SCULPT_TOOLS)[number];

export const SCULPT_TOOL_LABELS: Readonly<Record<SculptTool, string>> = { raise: '올리기', lower: '내리기', flatten: '평탄화', smooth: '부드럽게', roughen: '울퉁불퉁' };

/** 붓 하나의 값 */
export interface SculptBrush {
  readonly tool: SculptTool;
  /** 반지름 (월드 단위) */
  readonly radius: number;
  /** 세기 0~1 */
  readonly strength: number;
  /** 단단함 0~1 (0이면 가장자리로 부드럽게 줄고, 1에 가까울수록 가장자리까지 세다) */
  readonly hardness: number;
}

/** 붓이 닿은 표면 점 */
export interface SculptHit {
  /** 월드 자리 */
  readonly point: Vec3;
  /** 바깥 법선 (단위 벡터) */
  readonly normal: Vec3;
}

/** 붓 한 획: 되돌리기 묶음 하나 */
export interface SculptEdit {
  undo(): void;
  redo(): void;
}

export interface EditSculpt {
  /** 패널에 보일 땅 이름 (예: 행성 지형) */
  readonly label: string;
  /** 붓 반지름 범위와 처음 값 (월드 단위) */
  readonly radius: { readonly min: number; readonly max: number; readonly initial: number };
  /** 화면 한 점(캔버스 NDC, -1~1, y 위)에서 닿는 표면 점. 없으면 `null` */
  hit(ndcX: number, ndcY: number): SculptHit | null;
  /** 붓 원: 닿은 점 둘레 반지름 `radius`의 표면 점들 (월드, 닫힌 고리 차례) */
  outline(hit: SculptHit, radius: number): readonly Vec3[];
  /** 획을 시작한다 */
  begin(hit: SculptHit, brush: SculptBrush): void;
  /** 획 중에 붓을 `seconds`초 댄다 (누른 채 멈춰 있어도 프레임마다 부른다) */
  paint(hit: SculptHit, brush: SculptBrush, seconds: number): void;
  /** 획을 끝낸다. 바뀐 것이 없으면 `null` */
  end(): SculptEdit | null;
  /** 지형을 저장할 파일: 저장소 기준 경로와 그 안에 쓸 JSON 값 (편집기가 저장 경로로 보낸다). 압축하느라 늦을 수 있다 */
  file(): Promise<{ readonly file: string; readonly values: unknown }>;
  /** 씨앗 하나로 땅 전체를 무작위 자연 지형으로 바꾼다 (되돌리기 한 단계). 없으면 단추가 숨는다 */
  generate?(seed: number): SculptEdit;
  /** 오른쪽 끌기로 콘텐츠 카메라를 돌린다 (CSS 픽셀). 없으면 돌릴 수 없다 */
  orbit?(dx: number, dy: number): void;
  /** 바퀴로 다가가거나 물러선다 (`WheelEvent.deltaY` 꼴). 없으면 바퀴를 받지 않는다 */
  zoom?(wheel: number): void;
}
