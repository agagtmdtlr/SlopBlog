/**
 * 디버그 패널 지표의 설명 (docs/lib/profiler/debugPanel.md "설명 풍선"). 이름이 짧은 약어라 처음 보는 사람도 뜻과 읽는 법을 알게 한다 (2026-12-22 사용자 요청).
 * 공용 지표만 여기 적고, 콘텐츠가 만든 구간·묶음은 그 콘텐츠가 `profiler.describe`로 적는다.
 */

/** 묶음 제목의 설명 (`PanelGroup.id`) */
export const GROUP_HELP: Readonly<Record<string, string>> = {
  cpu: '프로세서(CPU)가 한 프레임을 준비하는 데 쓴 시간입니다. 앞은 평균, max는 가장 긴 프레임입니다. 막대가 끝까지 차면 30fps를 못 맞추고, 가운데 금이 60fps입니다.',
  gpu: '그래픽 카드(GPU)가 한 프레임을 그리는 데 쓴 시간입니다. 막대는 CPU와 같은 기준입니다. n/a는 이 브라우저가 측정을 지원하지 않는다는 뜻이고, est는 어림한 범위입니다.',
  hitch: '화면이 순간적으로 끊긴 횟수입니다. 최근 10초에서 평소보다 1.5배 넘게 걸린 프레임을 셉니다. 1% low는 가장 느린 1% 프레임만 본 FPS로, 평균 FPS와 차이가 클수록 끊김이 느껴집니다.',
  draw: '한 프레임에 GPU로 보낸 그리기 일의 양입니다. calls는 그리기 명령 수, tri는 삼각형 수입니다.',
  mem: '메모리 사용량입니다. JS는 자바스크립트, GPU는 우리가 만든 버퍼와 텍스처의 합입니다.',
  load: '페이지를 열고 첫 화면이 다 그려질 때까지의 단계와 걸린 시간입니다. ready가 끝난 시각입니다.',
};

/** 칸과 시간 줄의 설명 (`묶음 id.이름`). 여기 이름이 있어야 칸(`PanelCell`)을 만들 수 있다 (`CellName`) */
export const ITEM_HELP = {
  'cpu.busy': '이 페이지의 프레임 일이 메인 스레드를 차지한 비율입니다. 기기 전체의 CPU 사용률은 아닙니다.',
  'cpu.device': '기기 전체의 CPU 부담 단계입니다. nominal(여유), fair, serious, critical(한계) 순서로 높아집니다.',
  'cpu.gl': 'WebGL 명령을 부르는 데 쓴 시간입니다.',
  'cpu.wait': 'CPU가 GPU를 기다리며 멈춘 시간입니다. 계속 크면 GPU가 병목입니다.',
  'cpu.upd': 'update의 줄임말로, 움직임, 물리, 입력처럼 장면을 갱신한 시간입니다.',
  'cpu.send': 'GPU에 보낼 그리기 명령을 만든 시간입니다. 크면 그리기 호출 수를 줄여 봅니다.',
  'cpu.other': '이름을 붙여 재는 구간 어디에도 들지 않은 시간입니다. 크면 아직 따로 재지 않는 일이 있다는 뜻입니다.',
  'gpu.canvas': '실제로 그리는 화면의 픽셀 크기입니다. 창 크기에 기기 픽셀 비율을 곱한 값입니다.',
  'gpu.pixels': '한 프레임에 채우는 화면 픽셀 수입니다. 1M은 백만 개이고, 많을수록 GPU 시간이 늘어납니다.',
  'gpu.upload': '한 프레임에 CPU에서 GPU로 올린 자료의 평균 크기입니다.',
  'gpu.upload max': '한 프레임에 올린 가장 큰 크기입니다. 평균은 작은데 이 값만 크면 가끔 텍스처 같은 큰 자료를 올리는 것입니다.',
  'gpu.late shaders': '로딩이 끝난 뒤에 만들기 시작한 셰이더 수입니다. 0이 아니면 그때 화면이 멈칫했을 수 있습니다. 로딩 중에는 --로 나옵니다.',
  'gpu.untimed': '자리가 모자라 시간을 재지 못한 렌더 패스 수입니다. 0이 아니면 GPU 시간이 실제보다 작게 나온 것입니다.',
  'gpu.rare': '가끔만 도는 렌더 패스(환경 그림 굽기 등)의 시간을 더한 값입니다. 약 1초 동안 이어서 도는 패스는 아래 표에 제 줄이 생깁니다.',
  'gpu.last': '로딩 뒤 마지막으로 만든 셰이더의 이름입니다.',
  'hitch.p50': '프레임 간격의 중앙값(ms)입니다. 평소 프레임 하나에 걸리는 시간입니다.',
  'hitch.p95': '프레임의 95%가 이 시간(ms) 안에 끝났습니다. 20프레임에 하나는 이보다 느립니다.',
  'hitch.p99': '프레임의 99%가 이 시간(ms) 안에 끝났습니다. 100프레임에 하나는 이보다 느립니다.',
  'hitch.max': '최근 10초에서 가장 길었던 프레임 간격(ms)입니다.',
  'hitch.>33ms': '30fps(33 ms)를 못 맞춘 프레임의 비율입니다.',
  'draw.calls': '한 프레임의 그리기 명령(draw call) 수입니다. 많을수록 CPU의 send가 늘어납니다.',
  'draw.inst calls': '같은 모양 여럿을 한 번에 그린 명령(인스턴싱)의 수입니다.',
  'draw.instances': '인스턴싱으로 그린 물체의 수입니다.',
  'draw.vertices': 'GPU로 보낸 정점(꼭짓점) 수입니다. 인스턴스마다 곱해 셉니다.',
  'draw.triangles': 'GPU로 보낸 삼각형 수입니다. 화면 밖이나 뒷면이라 버려지는 것도 듭니다.',
  'draw.lines': 'GPU로 보낸 선의 수입니다.',
  'draw.points': 'GPU로 보낸 점의 수입니다.',
  'draw.scene items': '메인 카메라로 그릴 목록에 넣은 그리기 수입니다. 그림자·후처리는 빠집니다.',
  'draw.culled': '화면 밖이라 그리지 않고 고른 물체 수입니다.',
  'draw.waiting': '셰이더(파이프라인)가 아직 준비되지 않아 건너뛴 그리기 수입니다.',
  'draw.rare': '한 번만 그리고 마는 렌더 패스(환경 그림 굽기 등)의 그리기 명령 수를 더한 값입니다. 두 번 이상 나온 패스는 아래 표에 제 줄이 생깁니다.',
  'mem.js': '자바스크립트가 쓰는 메모리(힙)입니다. 브라우저가 거칠게 알려 주는 값입니다.',
  'mem.js limit': '이 페이지가 쓸 수 있는 자바스크립트 메모리의 상한입니다.',
  'mem.gpu': '우리가 만든 GPU 버퍼와 텍스처의 크기 합입니다. 드라이버가 더 쓰는 몫은 빠집니다.',
  'mem.geometry': 'GPU에 올려 둔 모양(정점·인덱스 버퍼)의 수입니다.',
  'mem.textures': 'GPU에 올려 둔 텍스처(그림)의 수입니다.',
} as const satisfies Readonly<Record<string, string>>;

/**
 * 칸에 쓸 수 있는 이름. 반 칸은 좁아서 코드에 적힌 짧은 이름만 받는다. 렌더 패스나 구간처럼 돌 때 정해지는 이름은 길이를 알 수 없어
 * 타입이 막고, 한 줄을 다 쓰는 줄(`PanelRow`)로 내게 한다 (docs/lib/profiler/debugPanel.md "잘리지 않는 구조").
 */
export type CellName = keyof typeof ITEM_HELP extends infer Key ? (Key extends `${string}.${infer Name}` ? Name : never) : never;

/** HITCH 묶음 본문(원인 줄)의 설명 */
export const HITCH_CAUSES_HELP =
  '끊긴 프레임에서 평소보다 길었던 일입니다. x 뒤는 횟수, + 뒤는 더 걸린 시간(ms)입니다. js는 구간 밖의 코드, probe는 측정 자체, outside는 브라우저·GPU처럼 우리 코드 밖입니다. 나머지는 구간 이름입니다.';

/** 실행 틀이 재는 구간의 설명 */
const SECTION_HELP: Readonly<Record<string, string>> = {
  prep: '그리기 전에 장면의 층을 갱신하고 준비한 시간입니다.',
  scene: '장면을 그리는 명령을 만든 시간입니다.',
  post: '후처리(색 보정, 번짐 같은 화면 효과) 명령을 만든 시간입니다.',
  batch: '멈춘 물체를 찾아 정적 묶음을 짓고 푸는 시간입니다.',
};

/** 공용 렌더 패스의 설명. 이름 앞부분이 맞으면 쓴다 */
const PASS_HELP: readonly (readonly [string, string])[] = [
  ['scene', '장면의 물체를 화면에 그리는 패스입니다.'],
  ['shadow', '빛에서 본 깊이를 그려 그림자를 준비하는 패스입니다.'],
  ['sky occlusion', '하늘빛이 가려지는 곳을 미리 그리는 패스입니다.'],
  ['ssao', '구석과 틈을 어둡게 하는 효과(화면 공간 주변광 차폐)의 패스입니다.'],
  ['lightShafts', '빛줄기 효과의 패스입니다.'],
  ['post.', '후처리에 쓸 그림을 준비하는 패스입니다.'],
];

const SECTION_ACTION = '누르면 이 일을 끄고 켜서 얼마나 빨라지는지 볼 수 있습니다.';

/** `profiler.time` 구간 줄의 설명. `described`는 콘텐츠가 적은 것 */
export function sectionHelp(name: string, described?: string): string {
  return `${described ?? SECTION_HELP[name] ?? '이 콘텐츠가 따로 잰 구간의 CPU 시간입니다.'} ${SECTION_ACTION}`;
}

/** 렌더 패스가 하는 일. `described`는 콘텐츠가 적은 것 */
function passRole(name: string, described?: string): string {
  return described ?? PASS_HELP.find(([prefix]) => name.startsWith(prefix))?.[1] ?? '이 이름의 렌더 패스입니다.';
}

/** GPU 패스 줄의 설명 */
export function passHelp(name: string, described?: string): string {
  return `${passRole(name, described)} GPU가 쓴 평균과 최대 시간(ms)입니다.`;
}

/** DRAW 패스 줄의 설명 */
export function drawPassHelp(name: string, described?: string): string {
  return `${passRole(name, described)} 한 프레임에 보낸 그리기 명령 수와 삼각형 수의 평균입니다. 흐린 0은 지금 다시 그리지 않는다는 뜻입니다.`;
}
