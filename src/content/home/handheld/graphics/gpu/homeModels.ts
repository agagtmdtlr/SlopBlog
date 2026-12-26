import { assetUrl, type AssetId } from '../../../../../lib/assets/assetUrl';
import { buildGltfScene, decodeImage, gltfTextures, parseGlb, readMaterials, type GltfMaterialInfo } from '../../../../../lib/gltf';
import { createHandheldScene, type HandheldScene } from '../../../../../lib/handheld/model';
import { Material, type Mesh, Node } from '../../../../../lib/scene';
import type { ImageTexture } from '../../../../../lib/texture';
import { BED, bedItemsNode, beddingMaterials } from '../../look/bed';
import { BEDDING_MODEL, heightField } from '../../look/beddingModel';
import { GARMENT_MODEL, CHAIR, garmentFinishes } from '../../look/chair';
import { canvasImage } from '../../look/canvasImage';
import { SITTER, robotJoints, sitRobot, sitterMaterials } from '../../look/chairSitter';
import { EARPHONES, EARPHONES_MODEL, earphonesSpec } from '../../look/earphones';
import { homeSceneMaterial } from '../../look/homeSceneMaterial';
import { homeUnlitMaterial } from '../../look/homeUnlit';
import { MONITOR, MONITOR_MODEL, monitorCaseSpec } from '../../look/monitor';
import { plasticSpec } from '../../look/plastic';
import { finishMaterial } from '../../look/studentDesk';
import { LCD_HEIGHT, LCD_WIDTH } from '../../../lcdDither';
import { newCanvas } from '../../../canvasArt';
import { LCD_TEXEL, lcdBackground } from '../../lcdPaint';

/**
 * 메인 방 gpu 길의 모델 소품 (docs/plans/webgpuPort/homePort.md H5b): 모델을 three 없는 glTF 읽기(`lib/gltf`)로 짓고
 * 같은 재질 값 묶음을 입힌다. 게임기는 공용 모델의 scene 판(`lib/handheld/model.ts`)에 이 방의 피부를 입힌다.
 * 모델은 glTF y 위라 x축으로 세우고 모델 단위(미터)를 월드로 키운다.
 */

/** 꺼진 화면 유리 (선형, 톤 매핑 없음). 화면 그림은 H6에서 CRT·로파이로 바꾼다 */
const SCREEN_OFF: [number, number, number] = [0.012, 0.016, 0.024];
/** 조명을 받지 않는 그림에 곱하는 방 빛 (1, 0.93, 0.86) */
const UNLIT_TINT: [number, number, number] = [1, 0.93, 0.86];

/** 빈 액정 그림 (올리브 초록 바탕과 격자, `handheldPage.ts`의 액정 캔버스 크기). 콘텐츠 미리 보기는 화면 그림을 잇는 H6에서 칠한다 */
export function blankLcd(): HTMLCanvasElement {
  const canvas = newCanvas(LCD_WIDTH * LCD_TEXEL, LCD_HEIGHT * LCD_TEXEL);
  const context = canvas.getContext('2d');
  if (context) {
    const image = context.createImageData(canvas.width, canvas.height);
    image.data.set(lcdBackground(LCD_WIDTH, LCD_HEIGHT));
    context.putImageData(image, 0, 0);
  }
  return canvas;
}

/**
 * 휴대용 게임기 (공용 모델의 scene 판 `lib/handheld/model.ts`): 플라스틱은 `plasticSpec`, 액정·제목 스티커는 빛 안 받는 그림.
 * 액정 캔버스를 다시 그리면 돌려준 `lcd` 그림에 `needsUpdate()`를 부른다
 */
export function homeHandheld(lcdCanvas: HTMLCanvasElement, titleCanvas: HTMLCanvasElement): { model: HandheldScene; lcd: ImageTexture } {
  const plastics = new Map<string, Material>();
  const lcd = canvasImage(lcdCanvas, { anisotropy: 8 });
  const model = createHandheldScene(
    {
      plastic(options) {
        const key = JSON.stringify(options);
        let material = plastics.get(key);
        if (!material) plastics.set(key, (material = homeSceneMaterial(plasticSpec(options))));
        return material;
      },
      picture(which, transparent) {
        const map = which === 'lcd' ? lcd : canvasImage(titleCanvas, { anisotropy: 8 });
        return homeUnlitMaterial({ color: UNLIT_TINT, toneMapped: false, map, ...(transparent ? { transparent: true, depthWrite: false } : {}), label: `handheld ${which}` });
      },
    },
    { titleAspect: titleCanvas.width / titleCanvas.height },
  );
  return { model, lcd };
}

/** 모델 하나를 불러 짓는다: 메시마다 `material(노드 이름, glTF 재질, 그림)`을 입히고 그림자를 드리운다 (`castShadow`가 거짓인 이름은 빼고) */
async function loadModel(
  asset: AssetId,
  scale: number,
  material: (name: string, info: GltfMaterialInfo | undefined, textures: ReadonlyMap<number, ImageTexture>) => Material,
  castShadow: (name: string) => boolean = () => true,
): Promise<{ root: Node; meshes: Mesh[] }> {
  const response = await fetch(assetUrl(asset));
  if (!response.ok) throw new Error(`${asset}: ${response.status}`);
  const doc = parseGlb(await response.arrayBuffer());
  const infos = readMaterials(doc);
  const textures = await gltfTextures(doc, infos, decodeImage, { anisotropy: 8, label: asset, slots: ['baseColor'] });
  const fallback = new Material('pbr', {}, `${asset} default`);
  const model = buildGltfScene(doc, () => fallback, asset);
  const meshes: Mesh[] = [];
  for (const part of model.parts) {
    const name = part.mesh.parent?.name ?? '';
    part.mesh.material = material(name, infos[part.material], textures);
    part.mesh.castShadow = castShadow(name);
    meshes.push(part.mesh);
  }
  const root = new Node(asset).add(model.root);
  root.setRotation(Math.PI / 2, 0, 0);
  root.setScale(scale);
  return { root, meshes };
}

/** CRT 모니터 (크기·색 `look/monitor.ts`): 케이스 재질 하나, 화면 유리는 `screen`(CRT 화면 재질, 없으면 꺼진 화면) */
export function loadMonitor(screen?: Material): Promise<{ root: Node; meshes: Mesh[]; screen: Mesh | null }> {
  const caseMaterial = homeSceneMaterial(monitorCaseSpec());
  const glass = screen ?? homeUnlitMaterial({ color: SCREEN_OFF, toneMapped: false, label: 'crt screen' });
  return loadModel(
    MONITOR_MODEL.asset,
    MONITOR.scale,
    (name) => (name === MONITOR_MODEL.screenMesh ? glass : caseMaterial),
    (name) => name !== MONITOR_MODEL.screenMesh,
  ).then(({ root, meshes }) => ({
    root,
    meshes,
    screen: meshes.find((m) => m.parent?.name === MONITOR_MODEL.screenMesh) ?? null,
  }));
}

/** 유선 이어폰 (`look/earphones.ts`): 모델에 든 바탕 그림을 입힌 플라스틱 한 벌 */
export function loadEarphones(): Promise<Node> {
  let material: Material | null = null;
  return loadModel(EARPHONES_MODEL.asset, EARPHONES.scale, (_name, info, textures) => {
    const map = info?.baseColorTexture ? (textures.get(info.baseColorTexture.image) ?? null) : null;
    return (material ??= homeSceneMaterial(earphonesSpec(map)));
  }).then(({ root }) => root);
}

/**
 * 의자에 앉은 로봇 (`look/chairSitter.ts`). 모델 원점·축이 의자 `swivel`과 같아 크기만 키워 붙이고, 서 있는 A포즈로 구운 것을 앉힌다.
 * `neck`은 고개 돌림용 목 관절 노드. 못 불러오면 빈 의자만 보인다.
 */
export async function loadSitter(): Promise<{ root: Node; neck: Node | null; joints: ReadonlyMap<string, Node> }> {
  const material = sitterMaterials();
  const { root } = await loadModel(SITTER.asset, SITTER.scale, (_name, info) => material(info?.name ?? ''));
  root.name = 'chairRobot';
  const joints = robotJoints(root);
  sitRobot(joints);
  return { root, neck: joints.get('robot_neck') ?? null, joints };
}

/** 의자에 걸린 가디건 (`look/chair.ts`): 니트 재질 셋, 단추는 의자 PVC 재질 */
export function loadGarment(pvc: Material): Promise<Node> {
  const finishes = garmentFinishes();
  const knit = {
    cardigan: finishMaterial(finishes.cardigan),
    cardigan_rib: finishMaterial(finishes.cardigan_rib),
    cardigan_neck: finishMaterial(finishes.cardigan_neck),
  } as Record<string, Material>;
  return loadModel(GARMENT_MODEL.asset, CHAIR.garment.scale, (name) => (name === GARMENT_MODEL.buttons ? pvc : (knit[name] ?? knit.cardigan))).then(({ root }) => {
    root.name = 'chairCardigan';
    return root;
  });
}

/**
 * 침대 위 이불·체크 담요·베개 (`look/beddingModel.ts`, 2026-12-23 사용자 요청: 블렌더 물리 시뮬레이션): 천 시뮬레이션으로 굳힌 모양을 읽는다.
 * 모델 원점·축이 침대 그룹과 같아 크기만 키워 붙인다. 가방·태블릿·게임기는 구운 천 윗면 높이를 재어 그 위에 눕힌다.
 * 못 불러오면 매트리스만 보인다.
 */
export async function loadBedding(): Promise<Node> {
  const materials = beddingMaterials();
  const { root, meshes } = await loadModel(BEDDING_MODEL.asset, BEDDING_MODEL.scale, (name) => materials[name] ?? materials[BEDDING_MODEL.meshes.duvet]);
  // 높이 지도: 이불 겉·안감·담요 삼각형을 침대 좌표(월드 단위)로 옮겨 위에서 내려다본 가장 높은 면을 잰다. glTF의 (x, y, z)는 침대 좌표의 (x, z, -y)다
  const cloth = new Set<string>([BEDDING_MODEL.meshes.duvet, BEDDING_MODEL.meshes.lining, BEDDING_MODEL.meshes.plaid]);
  const parts = meshes
    .filter((mesh) => cloth.has(mesh.parent?.name ?? ''))
    .map((mesh) => {
      const p = mesh.geometry.attribute('position');
      const positions = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        positions[i * 3] = p.get(i, 0) * BEDDING_MODEL.scale;
        positions[i * 3 + 1] = -p.get(i, 2) * BEDDING_MODEL.scale;
        positions[i * 3 + 2] = p.get(i, 1) * BEDDING_MODEL.scale;
      }
      return { positions, index: mesh.geometry.index };
    });
  const surface = heightField(parts, { x: [-BED.width / 2, BED.width / 2], y: [-BED.length / 2, BED.length / 2] }, 0.05, BED.mattress[1]);
  const bedding = new Node('bedding');
  bedding.add(root, bedItemsNode(surface));
  return bedding;
}
