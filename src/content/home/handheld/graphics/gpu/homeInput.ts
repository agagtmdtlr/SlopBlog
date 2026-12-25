import type { MainCamera } from '../../cameraLayout';
import { CAMERA_LOOK, dragLook, horizontalFov } from '../../cameraLook';
import { createHoverHint, type HintTarget, type HoverHint } from '../../hoverHint';
import { TV_REPO_URL } from '../../look/mediaProps';
import { TUNED } from '../../tuning';
import { MOUSE_DRAG_THRESHOLD, startWindowDrag, SWIPE_THRESHOLD, WINDOW_DRAG_START, windowDragTarget, type WindowDrag } from '../../touchGestures';
import type { HandheldViewOptions } from '../../view';
import type { HomeGpuScene } from './homeGpuScene';
import { HomeTouch, type HomeHit, type HomeTarget } from './homeTouch';

/** 장면 누르기 연결: 말풍선 안내와 끊기 */
export interface HomeInput {
  readonly hint: HoverHint;
  /** 프레임마다 (초): 창이 열린 몫·의자 돌림이 바뀌었으면 알린다 (창밖 소리, "끼익끼익") */
  frame(dt: number): void;
  /** 멈춘 동안(로딩 덮개)에는 안내를 띄우지 않는다 */
  setPaused(paused: boolean): void;
  dispose(): void;
}

/**
 * gpu 길 장면 누르기·끌기 (docs/plans/webgpuPort/homePort.md H7b).
 * 버튼은 누르는 순간 움직이고 동작하며, 화면은 뗄 때 밀었는지 눌렀는지 가린다. 마우스·의자·창은 끌고, 옆 모니터 화면은 포인터와 머그를 움직인다.
 * 누를 물건이 아닌 빈 곳을 끌면 카메라가 제자리에서 고개를 돌린다 (둘러보기, `../../cameraLook.ts`).
 * 고르기와 물건 움직임은 `homeTouch.ts`, 문턱 값은 `../../touchGestures.ts`에 있다.
 */
export function connectHomeInput(
  scene: HomeGpuScene,
  canvas: HTMLElement,
  container: HTMLElement,
  options: HandheldViewOptions,
  viewProjection: () => readonly number[] | null,
): HomeInput {
  const touch = new HomeTouch(scene, viewProjection);
  const hint = createHoverHint(container);
  let paused = false;
  const still = () => scene.camera.still;

  /** 포인터 자리 → 화면 자리 (NDC) */
  const ndc = (clientX: number, clientY: number): [number, number] => {
    const rect = canvas.getBoundingClientRect();
    return [((clientX - rect.left) / (rect.width || 1)) * 2 - 1, -((clientY - rect.top) / (rect.height || 1)) * 2 + 1];
  };
  const pickAt = (event: { clientX: number; clientY: number }): HomeHit | null => touch.pick(...ndc(event.clientX, event.clientY));
  const inFrame = (event: PointerEvent) => {
    const rect = container.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const hintTarget = (target: HomeTarget | null): HintTarget | null => {
    // 편집기 자유 카메라로 보는 동안에는 안내를 띄우지 않는다
    if (!target || paused || scene.editorPose) return null;
    if (target.kind === 'mouse') return { kind: 'mouse', button: target.button };
    if (target.kind === 'window') return { kind: 'window', open: scene.nodes.room.window.open > 0.5 };
    return target.kind === 'key' ? { kind: 'key' } : target;
  };
  const isSideScreen = (target: HomeTarget | null): boolean => target?.kind === 'monitor' && target.side && target.control === 'screen';
  const setCursor = (cursor: string) => {
    canvas.style.cursor = cursor;
  };

  let down: { id: number; target: HomeTarget; x: number; y: number; drag: WindowDrag | null } | null = null;
  let mouseDrag: { clientX: number; clientY: number; moving: boolean } | null = null;
  let chairDrag: { start: number; pixelsPerRadian: number } | null = null;
  /** 빈 곳을 끌어 카메라를 둘러보는 중 (누를 때의 목표 각, 라디안당 픽셀, 문턱을 넘었는지) */
  let lookDrag: { id: number; x: number; y: number; start: { yaw: number; pitch: number }; pixelsPerRadian: number; moving: boolean } | null = null;
  /** 옆 모니터 화면의 머그를 바로 집어 끄는 중 */
  let screenGrab: { event: PointerEvent | null; frame: number } | null = null;
  const lofi = scene.lofi;

  const screenGrabStep = () => {
    if (!screenGrab) return;
    screenGrab.frame = 0;
    const event = screenGrab.event;
    screenGrab.event = null;
    if (!event) return;
    const hit = pickAt(event);
    // 화면 밖으로 나가면 마지막 자리에 둔다
    if (hit && isSideScreen(hit.target) && hit.screenUv) touch.pointLofi(hit.screenUv);
  };

  const release = () => {
    if (screenGrab) {
      if (screenGrab.frame) cancelAnimationFrame(screenGrab.frame);
      screenGrab = null;
      lofi?.press(false);
      setCursor('');
    }
    const target = down?.target;
    if (target?.kind === 'window') scene.nodes.room.window.release();
    if (target?.kind === 'chair' || target?.kind === 'window') setCursor('');
    chairDrag = null;
    if (target?.kind === 'key') options.onDeskClick('key', false);
    // 버튼은 끄는 동안에도 눌려 있다 (클릭 앤 드래그): 뗄 때 소리를 내고, 모니터 속 머그를 집고 있었으면 놓는다
    if (target?.kind === 'mouse' && target.button) {
      options.onDeskClick('mouse', false);
      lofi?.press(false);
    }
    if (mouseDrag) {
      touch.dropMouse();
      mouseDrag = null;
      setCursor('');
    }
    if (target?.kind === 'handheld' && target.control !== 'screen') options.onDeskClick('button', false);
    if (target?.kind === 'monitor' && target.control !== 'screen') options.onDeskClick('monitor', false);
    if (target?.kind === 'fan' || target?.kind === 'tv') options.onDeskClick('monitor', false);
    if (target) touch.hold(target, false);
    down = null;
  };

  /** 빈 곳을 눌렀다: 끌면 둘러본다. 편집기 자유 카메라로 보는 동안에는 하지 않는다 */
  const startLook = (event: PointerEvent) => {
    if (paused || scene.editorPose) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const fovY = ((TUNED.camera as unknown as MainCamera).fovY * Math.PI) / 180;
    const look = scene.camera.look;
    lookDrag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      start: { yaw: look.yaw.goal, pitch: look.pitch.goal },
      pixelsPerRadian: rect.width / horizontalFov(fovY, rect.width / rect.height),
      moving: false,
    };
    event.preventDefault();
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // 붙잡지 못해도 캔버스 안에서는 끌린다.
    }
  };
  const endLook = (event: PointerEvent): boolean => {
    if (!lookDrag || event.pointerId !== lookDrag.id) return false;
    lookDrag = null;
    setCursor('');
    return true;
  };

  const onPointerDown = (event: PointerEvent) => {
    if (!event.isPrimary || event.button !== 0) return;
    const hit = pickAt(event);
    if (!hit) {
      startLook(event);
      return;
    }
    const { target } = hit;
    event.preventDefault();
    // 터치는 올려 둘 포인터가 없으니 누른 곳의 안내를 잠깐 보인다. 화면을 누르면 밀 수도 있으니 마우스는 숨긴다.
    const tapped = hintTarget(target);
    if (event.pointerType !== 'mouse' && tapped) {
      const at = inFrame(event);
      hint.tap(tapped, at.x, at.y);
    } else if (target.kind === 'chair' || target.kind === 'window' || ((target.kind === 'handheld' || target.kind === 'monitor') && target.control === 'screen')) hint.hide();
    const rect = canvas.getBoundingClientRect();
    const track = target.kind === 'window' ? touch.windowTrack(rect.width, rect.height) : null;
    down = { id: event.pointerId, target, x: event.clientX, y: event.clientY, drag: track ? startWindowDrag(scene.nodes.room.window.open, track[0], track[1], rect.width) : null };
    if (target.kind === 'window') setCursor('grabbing');
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // 붙잡지 못해도 누르기는 된다.
    }
    if (target.kind === 'key') {
      options.onDeskClick('key', true);
      touch.hold(target, true);
    } else if (target.kind === 'mouse') {
      // 버튼은 누르고, 어디를 잡았든 끌 준비를 한다 (몸체는 바로 끈다)
      if (target.button) {
        options.onDeskClick('mouse', true);
        touch.hold(target, true);
        // 모니터 속 포인터가 머그 위면 집는다
        lofi?.press(true);
      }
      touch.grabMouse(hit.point);
      mouseDrag = { clientX: event.clientX, clientY: event.clientY, moving: !target.button };
      if (mouseDrag.moving) setCursor('grabbing');
    } else if (target.kind === 'chair') {
      chairDrag = { start: scene.chairTurn.goal, pixelsPerRadian: touch.chairPixelsPerRadian(hit.point, rect.width) };
      options.onChairGrab();
      setCursor('grabbing');
    } else if (target.kind === 'speaker') options.onSpeaker();
    else if (target.kind === 'robot') {
      touch.blinkRobot(performance.now() / 1000);
      options.onRobot();
    } else if (target.kind === 'tv') {
      // TV에 송출 중인 깃허브 저장소를 새 탭으로 연다
      options.onDeskClick('monitor', true);
      window.open(TV_REPO_URL, '_blank', 'noopener,noreferrer');
    } else if (target.kind === 'fan') {
      // 스위치 딸깍은 모니터 누름 단추 소리를 쓴다
      options.onDeskClick('monitor', true);
      const on = touch.toggleFan();
      if (on !== null) {
        hint.setFan(on);
        options.onFan(on);
      }
    } else if (target.kind === 'monitor') {
      if (target.control !== 'screen') {
        options.onDeskClick('monitor', true);
        options.onPress(target.control);
      } else if (target.side && lofi && hit.screenUv) {
        // 옆 모니터 화면: 누른 자리로 화면 속 포인터를 옮기고 (터치는 올려 둘 수 없어 여기서), 머그 위면 집는다
        touch.pointLofi(hit.screenUv);
        lofi.press(true);
        if (lofi.play.held) {
          screenGrab = { event: null, frame: 0 };
          hint.hide();
          setCursor('grabbing');
        }
      }
    } else if (target.kind === 'handheld' && target.control !== 'screen') {
      touch.hold(target, true);
      options.onDeskClick('button', true);
      options.onPress(target.control);
    }
  };

  const onPointerUp = (event: PointerEvent) => {
    if (endLook(event)) return;
    if (!down || event.pointerId !== down.id) return;
    const { target, x, y } = down;
    const grabbed = screenGrab !== null;
    release();
    // 머그를 끌어 놓았다: 넘기기·다음 콘텐츠가 아니다
    if (grabbed) return;
    if ((target.kind !== 'handheld' && target.kind !== 'monitor') || target.control !== 'screen') return;
    const dx = event.clientX - x;
    if (Math.abs(dx) >= SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(event.clientY - y)) {
      options.onSwipe(Math.sign(dx));
      return;
    }
    const again = pickAt(event)?.target;
    if (!again || again.kind !== target.kind || (again.kind !== 'handheld' && again.kind !== 'monitor') || again.control !== 'screen') return;
    if (target.kind === 'monitor' && target.side) {
      if (again.kind === 'monitor' && again.side) options.onSideScreen();
    } else if (target.kind === 'handheld') options.onPress('screen');
    // 주인공 모니터 화면은 눌러도 열리지 않는다. 밀어 넘기기만 하고 열기는 PLAY 버튼으로만 (2026-12-14 사용자 결정)
  };

  // 올려 두기: 고르기는 프레임마다 한 번만 (움직임 사건을 모아 마지막 자리로 고른다)
  let hoverEvent: PointerEvent | null = null;
  let hoverFrame = 0;
  const hoverStep = () => {
    hoverFrame = 0;
    const event = hoverEvent;
    hoverEvent = null;
    if (!event || down) return;
    const hit = pickAt(event);
    const target = hit?.target ?? null;
    // 실제 포인터를 옆 모니터 화면에 올리면 화면 속 포인터가 따라오고 책상 마우스도 맞는 자리로 옮긴다
    if (hit && isSideScreen(target) && hit.screenUv) touch.pointLofi(hit.screenUv);
    const dragOnly = target?.kind === 'monitor' && !target.side && target.control === 'screen';
    // 빈 곳은 끌어 둘러본다
    setCursor(!target ? (paused || scene.editorPose ? '' : 'grab') : dragOnly || target.kind === 'chair' || target.kind === 'window' || (target.kind === 'mouse' && !target.button) ? 'grab' : 'pointer');
    const at = inFrame(event);
    hint.hover(hintTarget(target), at.x, at.y);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (lookDrag && event.pointerId === lookDrag.id) {
      const dx = event.clientX - lookDrag.x;
      const dy = event.clientY - lookDrag.y;
      if (!lookDrag.moving) {
        if (dx * dx + dy * dy < CAMERA_LOOK.dragStart * CAMERA_LOOK.dragStart) return;
        lookDrag.moving = true;
        hint.hide();
        setCursor('grabbing');
      }
      scene.camera.lookAt(dragLook(lookDrag.start, dx, dy, lookDrag.pixelsPerRadian));
      return;
    }
    if (down && mouseDrag && event.pointerId === down.id && down.target.kind === 'mouse') {
      mouseDrag.clientX = event.clientX;
      mouseDrag.clientY = event.clientY;
      const far = Math.hypot(event.clientX - down.x, event.clientY - down.y) >= MOUSE_DRAG_THRESHOLD;
      if (!mouseDrag.moving) {
        if (!far) return;
        // 버튼을 누른 채 움직였다: 누른 채로 끈다 (클릭 앤 드래그, 모니터 속 머그를 옮긴다)
        mouseDrag.moving = true;
        setCursor('grabbing');
      }
      if (far) hint.hide();
      touch.dragMouse(...ndc(mouseDrag.clientX, mouseDrag.clientY));
      return;
    }
    if (down?.drag && event.pointerId === down.id) {
      const dx = event.clientX - down.x;
      const dy = event.clientY - down.y;
      if (!down.drag.moved && dx * dx + dy * dy > WINDOW_DRAG_START * WINDOW_DRAG_START) {
        down.drag.moved = true;
        hint.hide();
      }
      scene.nodes.room.window.drag(windowDragTarget(down.drag, dx, dy));
      return;
    }
    if (screenGrab && down && event.pointerId === down.id) {
      screenGrab.event = event;
      screenGrab.frame ||= requestAnimationFrame(screenGrabStep);
      return;
    }
    // 의자 끌기: 가로로 끈 만큼 돌 목표를 옮긴다. 움직임 줄이기면 출렁임 없이 바로 그 자리로
    if (chairDrag && down && event.pointerId === down.id) {
      touch.turnChair(chairDrag.start, event.clientX - down.x, chairDrag.pixelsPerRadian, still());
      return;
    }
    if (down || !event.isPrimary) return;
    // 터치·펜은 올려 둘 수 없다 (누를 때 `tap`으로 보인다)
    if (event.pointerType !== 'mouse') return;
    hoverEvent = event;
    hoverFrame ||= requestAnimationFrame(hoverStep);
  };
  const onPointerLeave = () => {
    hoverEvent = null;
    hint.hide();
  };
  // 터치로 마우스·의자·창을 끌거나 둘러보는 동안 브라우저가 그 손짓을 화면 밀기·확대로 가져가 끌기가 끊기지 않게 막는다
  const onTouchStart = (event: TouchEvent) => {
    if (mouseDrag && event.cancelable) event.preventDefault();
  };
  const onTouchMove = (event: TouchEvent) => {
    if ((mouseDrag || chairDrag || down?.drag || screenGrab || lookDrag) && event.cancelable) event.preventDefault();
  };
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  const onPointerCancel = (event: PointerEvent) => {
    if (!endLook(event)) release();
  };
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('touchstart', onTouchStart, { passive: false });
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });

  let windowHeard = scene.nodes.room.window.open;
  let chairHeard = scene.chairTurn.x;
  return {
    hint,
    frame(dt) {
      const open = scene.nodes.room.window.open;
      if (open !== windowHeard) {
        windowHeard = open;
        options.onWindowOpen(open);
      }
      const turn = scene.chairTurn.x;
      if (turn !== chairHeard) {
        options.onChairTurn(turn - chairHeard, dt);
        chairHeard = turn;
      }
    },
    setPaused(value) {
      paused = value;
      if (value) hint.hide();
    },
    dispose() {
      if (hoverFrame) cancelAnimationFrame(hoverFrame);
      if (screenGrab?.frame) cancelAnimationFrame(screenGrab.frame);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      hint.dispose();
    },
  };
}
