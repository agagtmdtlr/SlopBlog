import { noParams, planeSpace, readLayout, type KindSpec, type SpaceDef } from '../../../lib/sceneObjects';
import LAYOUT_DATA from './layout.json';

/**
 * 메인 페이지 책상 소품의 종류 명세와 놓이는 곳 (배치 파일 `layout.json`, 공용 구조 `lib/sceneObjects`, docs/content/home.md).
 * 튜닝(`tuning.ts`)이 이것으로 오브젝트 배치 페이지를 만들고, 장면 트리(`look/deskNodes.ts`)가 만들기·옮기기를 붙여 소품을 만든다.
 * 그래서 튜닝·three.js를 가져오지 않는다. GPU·DOM 없음.
 *
 * 모든 소품은 x·y·높이·돌림·크기를 다 바꾼다 (2026-12-13 사용자 요청: 크기가 막힌 소품을 풀고 높이도 옮기게).
 * 게임기·탁상 시계·물컵·모니터도 배치 파일에 있어 편집기에서 옮긴다 (2026-12-10 사용자 요청). 모니터를 옮기면 피사계 심도·먼지 초점이 따라간다 (카메라는 그대로, 2026-12-11).
 * 책상은 소품이 놓이는 판이라 넣지 않는다 (편집기에서 고르기만 된다).
 */

/** 책상 소품 종류 이름 */
export type DeskKind = 'handheld' | 'magazine' | 'keyboard' | 'mouse' | 'discs' | 'earphones' | 'clock' | 'glass' | 'monitor' | 'deskMat' | 'calendar' | 'speaker' | 'computer' | 'chair' | 'mug' | 'fan' | 'phone' | 'ringsPoster' | 'heroPoster' | 'pencilCup' | 'pencil' | 'eraser' | 'powerStrip' | 'worldMap' | 'aircon' | 'gamepad' | 'radio' | 'robot' | 'plant' | 'webcam' | 'cassettes' | 'cassettesCase' | 'businessCard' | 'stickyPads' | 'diary' | 'bed' | 'posterWall' | 'wallShelf' | 'bedShelf' | 'tvCrate' | 'magazinePile' | 'wallLamp' | 'pegboard' | 'framedPrints' | 'hangingPlant' | 'smallPoster' | 'wallClock' | 'stringLights' | 'wallCollage' | 'recordShelf' | 'bookShelf' | 'wallHeadphones';

/** 모양 값이 없는 종류: `params`를 비워 둔다 */
function deskKind(spec: Omit<KindSpec<Record<string, never>>, 'params'>): KindSpec<Record<string, never>> {
  return { ...spec, params: noParams };
}

/** 책상 소품의 종류 명세. 재질 슬롯 키는 튜닝 `materials` 페이지의 키다 */
export const DESK_KIND_SPECS: Readonly<Record<DeskKind, KindSpec<Record<string, never>>>> = {
  handheld: deskKind({
    label: '게임기',
    help: '모니터 앞 책상의 휴대용 게임기. 옮기면 디스크 무더기를 다시 쌓는다',
  }),
  magazine: deskKind({
    label: '잡지',
    help: '게임기 오른쪽 위에 놓인 옛 게임 잡지. 화면 가장자리에 걸쳐 일부만 보인다',
    materials: [
      { key: 'magazineCover', label: '표지' },
      { key: 'magazinePages', label: '종이 옆면' },
    ],
  }),
  keyboard: deskKind({
    label: '옛 키보드',
    help: '모니터 앞 장패드 위에 놓인 옛 키보드. 장패드 위에 있으면 두께만큼 들려 놓인다',
    materials: [
      { key: 'keyboardCase', label: '몸통' },
      { key: 'keyboardKeys', label: '키캡' },
    ],
  }),
  mouse: deskKind({
    label: '볼 마우스',
    help: '옛 키보드 오른쪽 곁의 80년대 볼 마우스. 버튼 둘을 누르면 눌리고, 잡아 끌면 정한 범위 안에서 움직인다',
    materials: [{ key: 'mouseBody', label: '몸체·버튼' }],
  }),
  discs: deskKind({
    label: '게임 디스크 무더기',
    help: '무더기 가운데. 옮기거나 돌리면 잡지·게임기 위로 다시 떨어뜨려 쌓는다',
  }),
  earphones: deskKind({
    label: '유선 이어폰',
    help: '게임기 곁 책상에 풀어 놓은 유선 이어폰 (외부 모델, 저작권 표시는 src/content/home/credits.ts)',
    materials: [{ key: 'earphonesBody', label: '몸체·줄' }],
  }),
  clock: deskKind({
    label: '탁상 시계',
    help: '게임기 왼쪽 아래 디지털 탁상 시계. 화면 크기·방향이 바뀌어도 이 자리에 있다 (가장자리에 걸치거나 안 보여도 된다)',
  }),
  glass: deskKind({
    label: '물컵',
    help: '마우스와 달력 사이에 놓인 투명한 물컵',
  }),
  deskMat: deskKind({
    label: '장패드',
    help: '키보드 밑에 깐 긴 천 장패드. 코드로 그린 노을 풍경이 인쇄돼 있다. 키보드가 위에 있으면 두께만큼 들려 놓인다',
    materials: [{ key: 'deskMatPrint', label: '인쇄면' }],
  }),
  calendar: deskKind({
    label: '스탠드 달력',
    help: 'ㅅ자로 세운 탁상 종이 달력. 보는 사람의 기기 날짜로 이번 달을 보이고 오늘에 체크 표시를 긋는다',
    materials: [{ key: 'calendarPaper', label: '달력 종이' }],
  }),
  monitor: deskKind({
    label: 'CRT 모니터',
    help: '메인 장치인 17인치급 CRT 모니터. 옮기면 피사계 심도 초점이 따라간다 (카메라는 그대로). 화면은 렌더 타깃을 그대로 입힌다',
  }),
  speaker: deskKind({
    label: '컴퓨터 스피커',
    help: '모니터 곁에 세운 회백색 컴퓨터 스피커 (왼쪽·오른쪽 두 개가 같은 종류). 앞면이 보는 쪽을 조금 향하게 돌려 둔다',
  }),
  computer: deskKind({
    label: '컴퓨터 본체',
    help: '주인공 모니터 밑에 깐 90년대 가로형 본체. 모니터는 본체 높이(1.55)만큼 들어 올려 위에 따로 놓았으므로 옮길 때 함께 옮긴다',
  }),
  mug: deskKind({
    label: '커피 머그잔',
    help: '키보드 앞에 놓인 커피를 채운 머그잔. 김이 오른다. 장패드 위에 있으면 두께만큼 들려 놓인다. 돌리면 손잡이 방향이 바뀐다',
  }),
  phone: deskKind({
    label: '스마트폰',
    help: '머그잔 옆에 화면이 위로 보이게 눕혀 둔 스마트폰. 잠금 화면에 기기 시각과 날짜가 나온다. 장패드 위에 있으면 두께만큼 들려 놓인다',
  }),
  pencilCup: deskKind({
    label: '연필꽂이',
    help: '창가 왼쪽 빈자리의 청록 도자기 연필꽂이. 노란 연필 둘, 빨강·파랑 색연필, 흰 볼펜, 남색 뚜껑 펜이 꽂혀 있다. 돌리면 기댄 방향이 바뀐다',
  }),
  pencil: deskKind({
    label: '연필',
    help: '책상에 눕혀 둔 쓰던 노란 연필. 돌림 0이면 촉이 오른쪽이다. 다이어리 표지 위에 있으면 표지 윗면에, 장패드 위에 있으면 두께만큼 들려 놓인다',
  }),
  eraser: deskKind({
    label: '지우개',
    help: '파란 종이 띠를 두른 흰 지우개. 다이어리 표지 위에 있으면 표지 윗면에, 장패드 위에 있으면 두께만큼 들려 놓인다',
  }),
  powerStrip: deskKind({
    label: '멀티탭·충전기',
    help: '책상 오른쪽 앞의 흰 2구 멀티탭. 한쪽 구멍에 충전기가 꽂혀 있고 케이블이 앞에 감겨 묶여 있다. 돌림 0이면 멀티탭 전선이 오른쪽으로 나가 책상 끝을 넘어 바닥까지 늘어진다(책상 오른쪽 끝에 둘 때 맞다)',
  }),
  gamepad: deskKind({
    label: '게임 컨트롤러',
    help: '책상 왼쪽 앞, 디스크 무더기와 이어폰 사이에 놓인 80·90년대풍 유선 게임 컨트롤러 (상표 없음). 줄이 왼쪽으로 돌아 패드 앞에 플러그가 눕는다. 돌림 0이면 줄이 나오는 위쪽 끝이 뒤를 본다. 장패드 위에 있으면 두께만큼 들려 놓인다',
  }),
  chair: deskKind({
    label: '의자',
    help: '책상과 한 벌인 90년대 학생 회전의자. 방 바닥(놓이는 곳 room)에 놓여 책상 판이 아니라 바닥 위에서 옮긴다. 돌림 0이면 책상 쪽을 본다',
  }),
  bed: deskKind({
    label: '침대',
    help: '책상 오른쪽, 머리판을 뒤 벽에 붙인 90년대 싱글 침대 (폭 약 85cm, 길이 약 194cm). 위 모서리가 둥근 낮은 머리판과 낮은 나무 받침, 구겨진 이불, 베개 둘, 발치의 체크무늬 담요. 방 바닥(놓이는 곳 room)에 놓이고 자리는 침대 가운데, 돌림 0이면 머리판이 뒤 벽 쪽이다. 책상 오른쪽 끝과 오른쪽 벽 사이에 맞춰 두었다',
  }),
  wallShelf: deskKind({
    label: '침대 위 벽 선반',
    help: '침대 머리 위 뒤 벽의 나무 선반 (약 81 × 15cm, L자 쇠 받침 둘). 세워 꽂은 비디오테이프, 눕혀 쌓은 비디오테이프, 카세트, CD 케이스가 놓였다 (등은 지어낸 색 띠, 제목·상표 없음). 뒤 벽(놓이는 곳 wall)에 놓이고 y는 책상 윗면에서 잰 선반 판 밑면 높이다',
  }),
  bedShelf: deskKind({
    label: '침대 머리맡 선반',
    help: '침대 머리판 바로 위 뒤 벽의 낮은 나무 선반 (약 82 × 14cm). 눕혀 쌓은 카세트 두 더미, 세워 둔 카세트 넷, 털모자를 쓴 작은 피규어, 덩굴이 앞으로 늘어지는 화분이 놓였다 (지어낸 것, 상표 없음). 뒤 벽(놓이는 곳 wall)에 놓이고 y는 책상 윗면에서 잰 선반 판 밑면 높이다. 침대를 옮기면 함께 옮긴다',
  }),
  tvCrate: deskKind({
    label: '상자 위 브라운관 TV',
    help: '침대 옆 바닥에 뒤집어 놓은 짙은 회색 플라스틱 우유 상자와 그 위 작은 옛 브라운관 TV (상표 없음), TV 위에 비디오테이프 둘. 방 바닥(놓이는 곳 room)에 놓이고 돌림 0이면 TV 앞면이 앞(−y)을 본다',
  }),
  magazinePile: deskKind({
    label: '잡지 더미',
    help: '바닥에 비뚤게 쌓은 잡지 스물두 권 (지어낸 표지, 제목·상표 없음). 방 바닥(놓이는 곳 room)에 놓인다',
  }),
  wallLamp: deskKind({
    label: '벽 조명',
    help: '침대 머리 쪽 뒤 벽에 단 관절 팔 조명. 녹슨 주황 갓이 오른쪽 아래를 보고 전구가 켜져 있다 (전구만 빛나고 방을 밝히는 광원은 아니다). 뒤 벽(놓이는 곳 wall)에 놓인다',
  }),
  posterWall: deskKind({
    label: '포스터 무더기',
    help: '침대 쪽 벽에 덕지덕지 붙인 지어낸 포스터·전단 수십 장 (크기·기울기가 제각각이고 서로 겹친다). 자리는 무더기 가운데이고, 넓이와 그림 씨앗은 배치 이름으로 정한다 (look/posterWall.ts의 POSTER_WALLS). 오른쪽 벽(놓이는 곳 rightWall)에서는 x가 벽을 따라 앞쪽, y가 책상 윗면에서 잰 높이, 높이는 벽에서 띄운 거리다. 뒤 벽(wall)에도 놓을 수 있다',
  }),
  fan: deskKind({
    label: '선풍기',
    help: '책상 밑 바닥의 낮은 바닥형 선풍기 (짙은 회색 쇠 받침, 크롬 철망, 은색 날개). 머리는 위로 살짝 젖혔고 날개가 돈다. 방 바닥(놓이는 곳 room)에 놓이고 돌림 0이면 방 쪽(책상 앞)으로 분다',
  }),
  ringsPoster: deskKind({
    label: '고리 포스터',
    help: '모니터 뒤 벽의 액자 포스터 (지어낸 공상 과학 그림 ORANGE ORBIT: 외계 땅 위에 뜬 빛나는 고리와 비행접시). 뒤 벽(놓이는 곳 wall)에 놓여 x는 좌우, y는 책상 윗면에서 잰 가운데 높이, 높이 값은 벽에서 띄운 거리, 돌림은 벽면에서 기운 각이다',
  }),
  heroPoster: deskKind({
    label: '로켓 포스터',
    help: '모니터 뒤 벽의 액자 포스터 (지어낸 공상 과학 그림 LATE NIGHT LAUNCH: 주황 달 앞을 나는 빨간 날개 로켓). 뒤 벽(놓이는 곳 wall)에 놓여 x는 좌우, y는 책상 윗면에서 잰 가운데 높이, 높이 값은 벽에서 띄운 거리, 돌림은 벽면에서 기운 각이다',
  }),
  pegboard: deskKind({
    label: '타공판',
    help: '왼쪽 모니터 위 벽에 건 나무 타공판 (약 38 × 39cm). 헤드폰, 감은 케이블, 드라이버 셋이 걸려 있고 흰 선반에 플로피 디스크가 꽂혀 있다 (상표 없음). 뒤 벽(놓이는 곳 wall)에 놓이고 y는 책상 윗면에서 잰 가운데 높이다. 메인 카메라에서 위쪽은 제목 글자 뒤, 아래 끝은 왼쪽 모니터 뒤다',
  }),
  framedPrints: deskKind({
    label: '작은 액자 무리',
    help: '벽 선반 밑과 로켓 포스터 오른쪽 아래에 건 작은 액자 네 점 (그림은 포스터 무더기 아틀라스의 칸). 뒤 벽(놓이는 곳 wall)에 놓이고 자리는 무리 가운데다. 카메라를 오른쪽으로 돌리면 보인다',
  }),
  smallPoster: deskKind({
    label: '작은 포스터',
    help: '에어컨 오른쪽, 로켓 포스터 위에 건 작은 액자 포스터 (지어낸 공상 과학 그림 MOON SNACK RUN). 뒤 벽(놓이는 곳 wall)에 놓이고 y는 책상 윗면에서 잰 가운데 높이다. 메인 카메라에서는 화면 위 가장자리에 아랫부분만 걸리고, 위로 돌리면 다 보인다',
  }),
  wallClock: deskKind({
    label: '벽시계',
    help: '작은 포스터 오른쪽에 건 네모난 벽시계 (상표 없음). 바늘이 보는 사람의 기기 시각을 가리킨다. 뒤 벽(놓이는 곳 wall)에 놓이고 y는 책상 윗면에서 잰 가운데 높이다. 카메라를 오른쪽 위로 돌리면 보인다',
  }),
  hangingPlant: deskKind({
    label: '늘어지는 화분',
    help: '벽 선반 왼쪽 끝 곁 벽의 쇠 고리에 끼운 테라코타 화분과 늘어진 덩굴 (상표 없음). 뒤 벽(놓이는 곳 wall)에 놓이고 y는 책상 윗면에서 잰 화분 바닥 높이다. 카메라를 오른쪽으로 돌리면 보인다',
  }),
  aircon: deskKind({
    label: '벽걸이 에어컨',
    help: '모니터 뒤 벽 위에 단 오래된 크림색 벽걸이 에어컨 (약 86 × 28cm, 상표 없음, 창 쪽(왼쪽) 밑에서 흰 배관 호스가 벽을 타고 내려간다). 뒤 벽(놓이는 곳 wall)에 놓여 x는 좌우, y는 책상 윗면에서 잰 몸통 가운데 높이, 높이 값은 벽에서 띄운 거리, 돌림은 벽면에서 기운 각이다. 메인 카메라에서는 화면 맨 위, 제목 글자 뒤에 아랫부분만 보인다',
  }),
  worldMap: deskKind({
    label: '세계 지도 포스터',
    help: '창문 아래 벽에 테이프로 붙인 빈티지 여행 지도풍 영문 세계 지도 포스터 (약 54 × 36cm, 그림은 코드로 그린다. 2026-12-25부터 배치 파일에 없어 보이지 않는다. 가장자리는 찢어져 있고 방문자 시간대의 도시에 YOU ARE HERE 핀이 꽂히고, 한국에는 손글씨 동그라미와 I\'m here! 낙서가 있다). 창 벽(놓이는 곳 windowWall)에 놓여 x는 벽을 따라 뒤쪽, y는 책상 윗면에서 잰 높이, 높이는 벽에서 띄운 거리, 돌림은 벽 면에서 기울인 각이다. 윗끝은 커튼 끝단보다 낮게 둔다',
  }),
  stringLights: deskKind({
    label: '꼬마전구 줄',
    help: '커튼 끝단 아래 창 벽에 늘어뜨린 꼬마전구 줄과 거기 집게로 단 사진 세 장, 테이프로 붙인 탑승권. 창 벽(놓이는 곳 windowWall)에 놓여 x는 벽을 따라 뒤쪽, y는 책상 윗면에서 잰 높이다. 전구가 커튼 끝단보다 낮게 둔다',
  }),
  wallCollage: deskKind({
    label: '창문 아래 벽 꾸밈',
    help: '창문 아래 벽을 채운 액자 여덟, 포스터와 재킷, 즉석 사진, 레코드판 (지어낸 공연 이름과 그림, 상표 없음). 한 무리로 움직이고, 하나하나의 자리는 look/windowWall.ts에 있다. 창 벽(놓이는 곳 windowWall)에 놓인다',
  }),
  recordShelf: deskKind({
    label: '레코드 선반',
    help: '창문 아래 벽의 위쪽 나무 선반 (약 32 × 10cm). 늘어지는 화분, 반쯤 나온 레코드와 재킷, 카세트 둘, 놋쇠 꽃병 둘. 창 벽(놓이는 곳 windowWall)에 놓이고 y는 책상 윗면에서 잰 선반 윗면 높이다',
  }),
  bookShelf: deskKind({
    label: '책 선반',
    help: '창문 아래 벽의 아래쪽 나무 선반 (약 32 × 10cm). 작은 화분, 바랜 책 여덟 권, 잡지 더미 위 탁상시계(기기 시각을 가리킨다), 도자기 토끼와 새, 얇은 책 묶음. 창 벽(놓이는 곳 windowWall)에 놓이고 y는 책상 윗면에서 잰 선반 윗면 높이다',
  }),
  wallHeadphones: deskKind({
    label: '벽에 건 헤드폰',
    help: '두 선반 사이 창 벽의 쇠 고리에 건 헤드폰 (타공판의 헤드폰과 같은 모양, 상표 없음). 창 벽(놓이는 곳 windowWall)에 놓이고 자리는 고리다',
  }),
  radio: deskKind({
    label: '나무 탁상 라디오',
    help: '책상 왼쪽 창가, 연필꽂이 앞에 둔 나무 탁상 라디오. 돌림 0이면 앞면이 책상 앞(의자 쪽)을 보고, 돌림 약 1.57이면 방 쪽(오른쪽)을 본다. 누르면 배경 음악을 켜고 끄며, 켜면 눈금판에 불이 들어오고 바늘이 방송을 맞춘다',
  }),
  robot: deskKind({
    label: '태엽 양철 로봇',
    help: '주인공 모니터 뒤 몸통 윗면에 올린 옛날 양철 장난감 로봇을 4배로 키운 것 (키 약 38cm). 메인 카메라에서 머리와 몸통이 화면 위 제목 글자 끝을 앞에서 가린다. 빨간 몸통과 머리, 크림색 얼굴판에 동그란 눈, 가슴에 단추 셋, 머리 위 노란 구슬 안테나, 등에 놋쇠 태엽 열쇠. 몇 초마다 제자리에서 뒤뚱거리며 걷고 팔을 흔들며 그동안 태엽 열쇠가 돈다. 돌림 값이 모니터와 같으면 얼굴이 정면을 본다. 책상 판 자리를 다섯째 값(모니터 몸통 윗면 높이)만큼 들어 올려 놓았으므로 모니터를 옮기면 함께 옮긴다',
  }),
  webcam: deskKind({
    label: '공 모양 웹캠',
    help: '왼쪽 모니터 뒤 몸통 윗면 앞쪽에 올린 90년대 공 모양 웹캠 (높이 약 8cm). 렌즈 오른쪽 위 빨간 표시등이 가끔 두 번 깜빡이고, 줄은 모니터 윗면을 따라 뒤로 간다. 책상 판 자리를 다섯째 값(모니터 몸통 윗면 높이)만큼 들어 올려 놓았으므로 왼쪽 모니터를 옮기면 함께 옮긴다',
  }),
  plant: deskKind({
    label: '라디오 위 화분',
    help: '나무 라디오 윗면에 올린 작은 테라코타 화분과 동전 같은 둥근 잎의 필레아. 책상 판 자리를 다섯째 값(라디오 높이 × 라디오 크기)만큼 들어 올려 놓았으므로 라디오를 옮기면 함께 옮긴다',
  }),
  cassettes: deskKind({
    label: '라디오 위 카세트테이프',
    help: '라디오 윗면 화분 옆에 비뚤게 쌓은 카세트테이프 셋 (케이스에 든 둘과 맨 위 알맹이 하나, 높이 약 4.6cm). 돌림 약 −1.57이면 케이스 등의 손글씨 제목이 방 쪽을 본다. 화분처럼 다섯째 값만큼 들어 올려 놓았으므로 라디오를 옮기면 함께 옮긴다',
  }),
  cassettesCase: deskKind({
    label: '본체 위 카세트테이프',
    help: '컴퓨터 본체 윗면, 큰 모니터 받침 오른쪽 뒤 빈자리에 비뚤게 쌓은 카세트테이프 셋 (케이스에 든 둘과 맨 위 알맹이 하나, 높이 약 4.6cm). 받침과 본체 옆 가장자리 사이가 좁아 긴 쪽이 앞뒤로 눕고, 돌림이 본체 돌림 − 1.57이면 케이스 등의 제목이 본체 오른쪽 바깥을 본다. 다섯째 값(본체 높이)만큼 들어 올려 놓았으므로 본체를 옮기면 함께 옮긴다. 모니터 앞판 밑에 들어가므로 더 높이 쌓지 않는다',
  }),
  businessCard: deskKind({
    label: '명함꽂이와 내 명함',
    help: '마우스 오른쪽, 물컵 앞 책상에 둔 작은 나무 명함꽂이와 거기 기대 세운 내 명함 (9 × 5.5cm, 아이보리 종이에 픽셀 노을 마크, 영문 이름·소개 한 줄·사이트와 GitHub 주소). 돌림 0이면 명함 앞면이 책상 앞(의자 쪽)을 보고, 기본 자리는 메인 카메라 쪽으로 조금 돌렸다. 바닥 가운데가 장패드 위면 장패드 윗면에 놓인다',
  }),
  stickyPads: deskKind({
    label: '포스트잇 더미',
    help: '게임기와 명함꽂이 사이 책상 앞쪽에 비뚤게 쌓은 포스트잇 묶음 셋 (노랑·분홍 7.6cm, 맨 위 초록 5.1cm, 높이 약 2.9cm). 맨 위 초록 장에 지어낸 낙서가 있다. 바닥 가운데가 장패드 위면 장패드 윗면에 놓인다',
  }),
  diary: deskKind({
    label: '다이어리',
    help: '라디오 앞 오른쪽의 자줏빛 천 양장 포켓 다이어리 (약 9 × 12.6 × 1.5cm, 금박 노을 무늬, 검은 고무줄, 겨자색 가름끈). 돌림 0이면 책등이 왼쪽이다. 연필·지우개가 표지 위에 있으면 함께 들린다. 가름끈은 책상 앞 끝 밖으로 늘어지게 앞 끝에 조금 걸쳐 둔다',
  }),
};

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] as const;

/**
 * 책상 판: 눕힌 책상 판의 x·y(판 좌표 z = 0이 책상 윗면), 돌린 각, 크기. 범위 ±10은 학생 책상(`look/studentDesk.ts`의 `DESK_EDGES`, x −7.15~9.55)을 덮는다.
 * `frame`(판 좌표 → 월드)은 보기가 준다. 튜닝 페이지에는 쓰이지 않아 기본값은 단위 행렬이다.
 */
export const deskSpace = (frame: () => readonly number[] = () => IDENTITY): SpaceDef => planeSpace({ frame, extent: 10, scale: [0.5, 2] });

/**
 * 방 바닥 (2026-12-13, 의자부터): 책상 판과 같은 x·y 축이고 판 좌표 z = 0이 장판 윗면이다. 범위 ±20은 방(`look/room.ts`의 `ROOM`) 중
 * 카메라 앞까지 덮는다. 바닥에 놓이는 종류(의자, 선풍기)는 이 판에서 옮기고 `frame`은 보기가 준다.
 */
export const roomSpace = (frame: () => readonly number[] = () => IDENTITY): SpaceDef => planeSpace({ frame, extent: 20, scale: [0.5, 2] });

/**
 * 뒤 벽 (2026-12-13, 포스터부터): 책상이 붙은 뒤 벽(`look/room.ts`의 `ROOM.back`)의 안쪽 면. 판 x는 책상 판 x, 판 y는 책상 윗면에서 잰 높이,
 * 판 z(높이 값)는 벽에서 방 쪽으로 띄운 거리다. 돌림은 벽면 안에서 기운 각. 범위 ±20은 벽 전체(바닥 −8.3 ~ 천장 15.9)를 덮는다. `frame`은 보기가 준다.
 */
export const wallSpace = (frame: () => readonly number[] = () => IDENTITY): SpaceDef => planeSpace({ frame, extent: 20, scale: [0.5, 2] });

/** 놓이는 곳이 뒤 벽인 종류 (액자 포스터, 타공판, 작은 액자, 늘어지는 화분, 벽시계, 벽걸이 에어컨, 침대 머리맡 선반) */
export const WALL_KINDS: readonly DeskKind[] = ['ringsPoster', 'heroPoster', 'pegboard', 'framedPrints', 'hangingPlant', 'smallPoster', 'wallClock', 'aircon', 'bedShelf'];

/** 놓이는 곳이 창 벽인 종류 (꼬마전구 줄, 창문 아래 벽 꾸밈, 두 선반, 헤드폰, 지금은 놓지 않은 세계 지도) */
export const WINDOW_WALL_KINDS: readonly DeskKind[] = ['worldMap', 'stringLights', 'wallCollage', 'recordShelf', 'bookShelf', 'wallHeadphones'];

/**
 * 창 벽 (2026-12-13, 세계 지도 포스터부터): 왼쪽 창 벽(`look/room.ts`의 `WINDOW.wallX`)의 안쪽 면. 자리 x는 벽을 따라 판 좌표 y(뒤가 +),
 * y는 책상 윗면에서 잰 높이(판 좌표 z), 높이는 벽에서 방 쪽으로 띄운 거리, 돌림은 벽 면 안에서 기울인 각이다. 범위 ±20은 창 벽 전체를 덮는다.
 * 벽에 붙이는 종류는 이 판에서 옮기고 `frame`은 보기가 준다.
 */
export const windowWallSpace = (frame: () => readonly number[] = () => IDENTITY): SpaceDef => planeSpace({ frame, extent: 20, scale: [0.5, 2] });

/**
 * 오른쪽 벽 (2026-12-23, 침대 쪽 포스터 무더기부터): 오른쪽 벽(`look/room.ts`의 `ROOM.right`)의 안쪽 면. 자리 x는 벽을 볼 때 오른쪽(판 −y, 앞 벽 쪽),
 * y는 책상 윗면에서 잰 높이(판 z), 높이는 벽에서 방 쪽으로 띄운 거리, 돌림은 벽 면 안에서 기울인 각이다. 범위 ±30은 오른쪽 벽 전체를 덮는다.
 */
export const rightWallSpace = (frame: () => readonly number[] = () => IDENTITY): SpaceDef => planeSpace({ frame, extent: 30, scale: [0.5, 2] });

/** 책상 소품이 놓이는 곳: 책상 판, 방 바닥, 뒤 벽, 창 벽, 오른쪽 벽 */
export const DESK_SPACES = { desk: deskSpace(), room: roomSpace(), wall: wallSpace(), windowWall: windowWallSpace(), rightWall: rightWallSpace() };

/** 종류 명세·놓이는 곳 묶음 (`readLayout`·`writeLayout`·`layoutPage`에 넘긴다) */
export const DESK_REGISTRY = { kinds: DESK_KIND_SPECS, spaces: DESK_SPACES };

/** 배치 파일 */
export const DESK_LAYOUT_FILE = 'src/content/home/handheld/layout.json';

/** 읽은 배치 파일 (자리는 파일 값. 지금 자리는 튜닝 `objects` 값) */
export const DESK_LAYOUT = readLayout(LAYOUT_DATA, DESK_REGISTRY);
