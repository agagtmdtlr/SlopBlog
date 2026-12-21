import { dot, Fn, mix, normalize, normalViewGeometry, normalWorldGeometry, positionGeometry, smoothstep, step, vec3 } from 'three/tsl';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { emitSrgb, floatNode, vec3Node } from '../../../lib/shading/node';
import type { FloatInput, Vec3Input } from '../../../lib/shading/uniforms';
import { HIGHLIGHT_ABOVE, HIGHLIGHT_DIRECTION } from '../look';

export interface CasingOptions {
  /** 밝은 쪽·그늘·하이라이트 색 (sRGB) */
  body: Vec3Input;
  shade: Vec3Input;
  highlight: Vec3Input;
  /** 하이라이트 크기 (1 - 법선과 하이라이트 방향의 코사인) */
  highlightSize: FloatInput;
  /** N·L이 이보다 작으면 그늘 */
  shadeEdge: FloatInput;
  lightDir: Vec3Input;
}

/**
 * 소시지 껍질: 그늘을 바탕색의 배수가 아니라 정한 색으로 칠하고, 화면을 따라다니는 둥근 하이라이트를 얹는 2단 툰.
 * 공용 툰은 그늘이 바탕색 × 밝기이고 하이라이트가 없어 시트의 색을 낼 수 없다 (docs/content/sausage.md).
 */
export function createCasingMaterial(options: CasingOptions): MeshBasicNodeMaterial {
  const body = vec3Node(options.body);
  const shade = vec3Node(options.shade);
  const highlight = vec3Node(options.highlight);
  const size = floatNode(options.highlightSize);
  const edge = floatNode(options.shadeEdge);
  const lightDir = vec3Node(options.lightDir);

  const material = new MeshBasicNodeMaterial();
  material.fragmentNode = Fn(() => {
    const ndl = dot(normalize(normalWorldGeometry), lightDir);
    const color = mix(shade, body, smoothstep(edge.sub(0.01), edge.add(0.01), ndl)).toVar();
    const away = dot(normalize(normalViewGeometry), vec3(...HIGHLIGHT_DIRECTION)).oneMinus();
    const spot = smoothstep(size, size.mul(0.9), away).mul(step(HIGHLIGHT_ABOVE, positionGeometry.y));
    color.assign(mix(color, highlight, spot));
    return emitSrgb(color);
  })();
  return material;
}
