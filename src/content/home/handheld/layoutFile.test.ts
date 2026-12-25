import { describe, expect, it } from 'vitest';
import { readLayout } from '../../../lib/sceneObjects';
import { MAIN_CAMERA, readMainCamera, viewTarget } from './cameraLayout';
import { DESK_KIND_SPECS, DESK_LAYOUT, DESK_REGISTRY, WALL_KINDS, WINDOW_WALL_KINDS, type DeskKind } from './deskLayout';
import { DESK_EDGES } from './look/studentDesk';
import { ROOM } from './look/room';
import LAYOUT_DATA from './layout.json';
import { HOME_TUNING } from './tuning';

describe('책상 소품 배치 파일 (layout.json)', () => {
  // 자리 숫자는 추상화 보기에서 고치고 바로 반영하는 값이라(M22) 박아 두지 않고 소품끼리 닿는지도 보지 않는다. 빠진 소품·책상 밖·꼴만 본다.
  it('소품이 모두 있고 책상 위에, 의자·선풍기·침대는 방 바닥에, 액자·타공판·화분·에어컨은 뒤 벽에, 꼬마전구·창문 아래 벽 꾸밈·두 선반·헤드폰은 창 벽에, 포스터 무더기는 침대 쪽 벽에 놓인다', () => {
    const ids = DESK_LAYOUT.objects.map((o) => o.id).sort();
    expect(ids).toEqual(
      ['calendar', 'chair', 'clock', 'computer', 'deskMat', 'discs', 'earphones', 'eraser', 'fan', 'glass', 'handheld', 'keyboard', 'magazine', 'monitor', 'monitor2', 'mouse', 'mug', 'pencil', 'pencilCup', 'phone', 'powerStrip', 'heroPoster', 'ringsPoster', 'speakerLeft', 'speakerRight', 'stringLights', 'wallCollage', 'recordShelf', 'bookShelf', 'wallHeadphones', 'aircon', 'gamepad', 'radio', 'plant', 'cassettes', 'cassettesCase', 'businessCard', 'stickyPads', 'diary', 'robot', 'webcam', 'bed', 'posterWallSide', 'posterWallBackLow', 'posterWallBackHigh', 'wallShelf', 'bedShelf', 'wallLamp', 'tvCrate', 'magazinePile', 'pegboard', 'framedPrints', 'hangingPlant', 'smallPoster', 'wallClock'].sort(),
    );
    for (const { id, kind, space, spot } of DESK_LAYOUT.objects) {
      const [x, y, turn, scale] = spot;
      expect(spot.every(Number.isFinite), id).toBe(true);
      // 바닥에 놓이는 종류는 의자·선풍기이고, 방 벽 안에 둔다. 벽에 붙는 종류(영화 포스터)는 뒤 벽의, 창 벽 소품은 창 벽(벽 x = 판 y)의 좌우·바닥~천장 안에 둔다 (y는 책상 윗면에서 잰 높이)
      // 포스터 무더기는 침대 쪽 오른쪽 벽과 뒤 벽 두 곳에 붙는다
      if (kind === 'posterWall') expect(['rightWall', 'wall'], id).toContain(space);
      else expect(space, id).toBe(['chair', 'fan', 'bed', 'tvCrate', 'magazinePile'].includes(kind) ? 'room' : WALL_KINDS.includes(kind as DeskKind) || kind === 'wallShelf' || kind === 'wallLamp' ? 'wall' : WINDOW_WALL_KINDS.includes(kind as DeskKind) ? 'windowWall' : 'desk');
      const edges =
        space === 'room'
          ? { left: ROOM.left, right: ROOM.right, front: ROOM.front, back: ROOM.back }
          : space === 'wall'
            ? { left: ROOM.left, right: ROOM.right, front: ROOM.floor, back: ROOM.ceiling }
            : space === 'windowWall'
              ? { left: ROOM.front, right: ROOM.back, front: ROOM.floor, back: ROOM.ceiling }
              : space === 'rightWall'
                ? { left: -ROOM.back, right: -ROOM.front, front: ROOM.floor, back: ROOM.ceiling }
            : DESK_EDGES;
      expect(x, id).toBeGreaterThan(edges.left);
      expect(x, id).toBeLessThan(edges.right);
      expect(y, id).toBeGreaterThan(edges.front);
      expect(y, id).toBeLessThan(edges.back);
      expect(Math.abs(turn), id).toBeLessThanOrEqual(Math.PI * 2);
      expect(scale, id).toBeGreaterThan(0);
    }
  });

  it('모든 소품은 x·y·높이·돌림·크기를 다 바꾼다 (막힌 축이 없다)', () => {
    for (const param of Object.values(HOME_TUNING.page('objects').params)) expect(param).not.toHaveProperty('axes');
    expect(HOME_TUNING.page('objects').params.handheld).toMatchObject({ label: '게임기' });
  });

  it('오브젝트 배치 페이지는 배치 파일에 저장한다 (높이 0은 적지 않아 파일 꼴이 그대로다)', () => {
    const page = HOME_TUNING.page('objects');
    expect(page.kind).toBe('objects');
    expect(page.store?.file).toBe('src/content/home/handheld/layout.json');
    expect(page.params.discs).toMatchObject({ space: 'plane', extent: 10, scale: [0.5, 2], label: '게임 디스크 무더기' });
    expect(page.params.magazine).toMatchObject({ label: '잡지' });
    expect(page.store?.write(page.store.saved as never)).toEqual(LAYOUT_DATA);
  });

  it('재질 슬롯은 tuning.json의 materials 페이지에 있고 종류 명세가 같은 키를 가리킨다', () => {
    const keys = Object.values(DESK_KIND_SPECS).flatMap((spec) => spec.materials?.map((m) => m.key) ?? []);
    expect(keys.sort()).toEqual(Object.keys(HOME_TUNING.page('materials').params).sort());
  });

  it('모양 값이 없는 종류라 params를 적으면 거부한다', () => {
    const data = { version: 1, objects: [{ id: 'm', kind: 'magazine', space: 'desk', transform: [0, 0, 0, 1], params: { size: 2 } }] };
    expect(() => readLayout(data, DESK_REGISTRY)).toThrow('(m).params: 이 종류는 모양 값이 없다 (size)');
  });
});

describe('메인 카메라 (layout.json camera)', () => {
  it('배치 파일 값을 읽은 자리이고, 책상 위에서 책상 쪽을 본다 (값은 추상화 보기에서 고친다)', () => {
    expect(MAIN_CAMERA).toEqual(readMainCamera(LAYOUT_DATA));
    expect(MAIN_CAMERA.position[2]).toBeGreaterThan(MAIN_CAMERA.target[2]);
  });

  it('겨누는 곳은 시선 위에서 초점에 가장 가까운 점이고, 초점이 뒤에 있으면 한 걸음 앞이다', () => {
    expect(viewTarget([0, 0, 10], [0, 0, -2], [3, 1, 4])).toEqual([0, 0, 4]);
    expect(viewTarget([0, 0, 10], [0, 0, -1], [0, 0, 20])).toEqual([0, 0, 9]);
    expect(viewTarget([0, 0, 0], [1, 0, 0], [1.23456, 5, 5])).toEqual([1.235, 0, 0]);
  });

  it('잘못된 camera 값은 어느 값인지 적어 거부한다', () => {
    const camera = (patch: object) => ({ camera: { ...MAIN_CAMERA, ...patch } });
    expect(() => readMainCamera({})).toThrow('camera: 객체');
    expect(() => readMainCamera(camera({ fovY: 5 }))).toThrow('camera.fovY');
    expect(() => readMainCamera(camera({ position: [0, 0] }))).toThrow('camera.position');
    expect(() => readMainCamera(camera({ target: [0, 0, 99] }))).toThrow('camera.target');
    expect(() => readMainCamera(camera({ target: MAIN_CAMERA.position }))).toThrow('같은 점');
    expect(() => readMainCamera(camera({ pitch: 2 }))).toThrow('모르는 값 (pitch)');
  });

  it('카메라 페이지와 소품 배치 페이지는 같은 배치 파일에 한 내용으로 저장한다', () => {
    expect(HOME_TUNING.page('camera').store?.file).toBe('src/content/home/handheld/layout.json');
    expect(HOME_TUNING.values.camera).toEqual(MAIN_CAMERA);
    HOME_TUNING.set('camera', 'fovY', 30);
    try {
      const files = HOME_TUNING.saveFiles().filter((f) => f.file === 'src/content/home/handheld/layout.json');
      expect(files).toHaveLength(1);
      expect(files[0].values).toEqual({ ...LAYOUT_DATA, camera: { ...LAYOUT_DATA.camera, fovY: 30 } });
      HOME_TUNING.set('objects', 'magazine', [2, 0.5, -0.42, 1]);
      const both = HOME_TUNING.saveFiles().filter((f) => f.file === 'src/content/home/handheld/layout.json');
      expect(both).toHaveLength(1);
      const data = both[0].values as typeof LAYOUT_DATA;
      expect(data.camera.fovY).toBe(30);
      expect(data.objects.find((o) => o.id === 'magazine')?.transform).toEqual([2, 0.5, -0.42, 1]);
    } finally {
      HOME_TUNING.resetToSaved('camera', 'fovY');
      HOME_TUNING.resetToSaved('objects', 'magazine');
    }
  });
});

describe('카메라 구도 페이지', () => {
  it('카메라·자리는 배치 파일에 두고, 재질은 tuning.json에 둔다', () => {
    expect(HOME_TUNING.hasStore('camera')).toBe(true);
    expect(HOME_TUNING.hasStore('objects')).toBe(true);
    expect(HOME_TUNING.hasStore('materials')).toBe(false);
  });
});
