import { UniformLayout } from '../gpu';

/**
 * 바인드 그룹 0(프레임)의 uniform: 카메라·시간·빛·환경. render 층이 프레임마다 한 번 채워 모든 재질이 같이 읽는다 (`frame.<이름>`).
 * 빛 묶음(`SceneLights`)과 그림자는 단계 4에서 이 그룹에 더한다.
 */
export const FRAME_LAYOUT = new UniformLayout('Frame', [
  { name: 'viewProjection', type: 'mat4x4f' },
  { name: 'view', type: 'mat4x4f' },
  { name: 'projection', type: 'mat4x4f' },
  { name: 'cameraPosition', type: 'vec3f' },
  { name: 'time', type: 'f32' },
  /** 표면에서 해를 향하는 단위 벡터 */
  { name: 'lightDirection', type: 'vec3f' },
  { name: 'near', type: 'f32' },
  { name: 'lightColor', type: 'vec3f' },
  { name: 'far', type: 'f32' },
  { name: 'skyColor', type: 'vec3f' },
  { name: 'groundColor', type: 'vec3f' },
  /** 지우기 색 (화면 값 sRGB) */
  { name: 'background', type: 'vec3f' },
  /** 거리 안개 near·far. far가 0이면 안개 없음 */
  { name: 'fog', type: 'vec2f' },
  /** 그리는 타깃의 픽셀 크기 */
  { name: 'resolution', type: 'vec2f' },
]);

/**
 * 바인드 그룹 3(객체)의 uniform: 월드 행렬과 법선 행렬 (위 3×3에 역전치, 열마다 vec4). 셰이더는 `object.world`로 읽는다.
 * 객체마다 바인드 그룹을 만들지 않고, 버퍼 하나에 칸(`OBJECT_STRIDE`)마다 모아 동적 오프셋으로 고른다.
 */
export const OBJECT_LAYOUT = new UniformLayout('ObjectData', [
  { name: 'world', type: 'mat4x4f' },
  { name: 'normalMatrix', type: 'mat4x4f' },
]);

/** 객체 칸의 바이트 간격. uniform 동적 오프셋 맞춤(`minUniformBufferOffsetAlignment`)의 최댓값이라 어느 장치에서도 맞는다 */
export const OBJECT_STRIDE = 256;
