import { defineTuning } from '../../lib/tuning';
import { BLOOM_PARAMS } from '../../lib/shading/post/passes/bloom/params';
import { HDR_CAMERA_PARAMS } from '../../lib/shading/post/passes/hdrCamera/params';
import { passChainParam, type PassModuleName } from '../../lib/shading/post/passes/modules';
import saved from './tuning.json';

/** 이 씬의 체인에 넣을 수 있는 스크린 패스 */
export const FLOW_PASS_OPTIONS: readonly PassModuleName[] = ['bloom', 'hdrCamera'];

/** 벡터 필드 파티클 씬의 튜닝 값 (docs/content/flowField.md). GPU와 DOM에 의존하지 않는다 */
export const FLOW_FIELD_TUNING = defineTuning(
  'flow-field',
  'src/content/flow-field/tuning.json',
  {
    environment: {
      label: '배경과 카메라',
      params: {
        background: { type: 'color', default: [0.02, 0.025, 0.05], space: 'srgb', label: '배경 색' },
        fovDegrees: { type: 'number', default: 55, min: 30, max: 100, step: 1, label: '세로 시야각(도)' },
      },
    },
    flow: {
      label: '흐름',
      params: {
        count: { type: 'int', default: 160000, min: 1000, max: 1000000, label: '파티클 수' },
        speed: { type: 'number', default: 4.5, min: 0, max: 20, step: 0.1, label: '빠르기', help: '필드 벡터의 평균 길이가 이 빠르기(월드/초)가 된다' },
        response: { type: 'number', default: 0.18, min: 0.01, max: 2, step: 0.01, label: '관성(초)', help: '필드의 속도를 따라잡는 데 걸리는 시간. 크면 굽은 곳에서 바깥으로 밀린다' },
        life: { type: 'vec2', default: [3, 9], min: 0.5, max: 30, label: '수명 범위(초)' },
        spawn: { type: 'number', default: 0.92, min: 0.05, max: 1, step: 0.01, label: '태어나는 범위', help: '필드 상자에 꼭 맞는 공의 몇 배 안에서 태어나는가' },
        holdSeconds: { type: 'number', default: 14, min: 0, max: 60, step: 0.5, label: '한 모양을 보이는 시간(초)', help: '0이면 저절로 넘어가지 않는다' },
        blendSeconds: { type: 'number', default: 2.5, min: 0.1, max: 10, step: 0.1, label: '모양이 바뀌는 시간(초)' },
      },
    },
    streak: {
      label: '빛줄기',
      files: ['../../lib/particles/streakMaterial.ts'],
      params: {
        slow: { type: 'color', default: [0.03, 0.04, 0.5], space: 'linear', label: '느린 색' },
        mid: { type: 'color', default: [0.02, 0.38, 0.7], space: 'linear', label: '보통 색' },
        fast: { type: 'color', default: [1, 0.32, 0.08], space: 'linear', label: '빠른 색' },
        speedRange: { type: 'vec2', default: [1, 9], min: 0, max: 40, label: '느림·빠름 빠르기' },
        brightness: { type: 'number', default: 0.4, min: 0, max: 8, step: 0.01, label: '밝기' },
        width: { type: 'number', default: 0.035, min: 0.005, max: 0.3, step: 0.005, label: '폭' },
        trail: { type: 'number', default: 0.13, min: 0, max: 1, step: 0.01, label: '꼬리 길이(초)' },
        fade: { type: 'number', default: 0.7, min: 0.01, max: 3, step: 0.01, label: '켜지고 꺼지는 시간(초)' },
      },
    },
    arrows: {
      label: '필드 화살표 (F)',
      params: {
        visible: { type: 'bool', default: false, label: '처음부터 보이기' },
        perAxis: { type: 'int', default: 11, min: 3, max: 21, label: '축마다 수' },
        size: { type: 'number', default: 1.1, min: 0.1, max: 4, step: 0.05, label: '크기' },
        color: { type: 'color', default: [0.75, 0.85, 1], space: 'srgb', label: '색' },
        opacity: { type: 'number', default: 0.35, min: 0.02, max: 1, step: 0.01, label: '짙기' },
      },
    },
    post: {
      label: '후처리 순서 (스크린 패스)',
      params: { chain: passChainParam(FLOW_PASS_OPTIONS, ['bloom', 'hdrCamera']) },
    },
    bloom: { label: '블룸 (스크린 패스)', files: ['../../lib/shading/post/gpu/bloom.ts'], params: BLOOM_PARAMS },
    hdrCamera: { label: 'HDR 카메라 (스크린 패스)', files: ['../../lib/shading/post/gpu/hdrCamera.ts'], params: HDR_CAMERA_PARAMS },
  },
  saved,
  {
    look: [
      { ref: 'environment.background', group: '색', label: '배경 색' },
      { ref: 'streak.slow', group: '색', label: '느린 색' },
      { ref: 'streak.mid', group: '색', label: '보통 색' },
      { ref: 'streak.fast', group: '색', label: '빠른 색' },
      { ref: 'streak.brightness', group: '빛', label: '빛줄기 밝기' },
      { ref: 'bloom.intensity', group: '후처리', label: '블룸 세기' },
      { ref: 'hdrCamera.compensation', group: '후처리', label: '노출 보정' },
    ],
  },
);

export const TUNED = FLOW_FIELD_TUNING.values;
