/**
 * scene 층: 무엇을 그릴지 담는 데이터 (docs/lib/scene.md, 계획 docs/plans/webgpuPort.md "렌더링 계층 구조").
 * GPU·DOM·three.js를 모른다. GPU 쪽 짝은 render 층(`lib/render`)이 각 객체의 `version`을 보고 만든다.
 */
export { Node, type NodeKind } from './node';
export { Scene } from './scene';
export { Mesh } from './mesh';
export { intersectMeshes, type MeshHit } from './pick';
export { SkinnedMesh, Skeleton } from './skinnedMesh';
export { InstanceSet, INSTANCE_SEMANTICS, MATRIX_AND_COLOR, type InstanceAttribute, type InstanceSemantic } from './instanceSet';
export { Material, type MaterialValue, type MaterialDefine, type MaterialTexture } from './material';
export { TextureRef } from './textureRef';
export { BufferRef } from './bufferRef';
export { Camera } from './camera';
export { SceneLights, MAX_PANEL_LIGHTS, type PanelLight, type SunShadow } from './lights';
