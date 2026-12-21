/**
 * 8비트 색 형식의 sRGB 짝 (`bgra8unorm` → `bgra8unorm-srgb`). 없으면 `null`.
 * 캔버스는 이 짝을 보기 형식(`viewFormats`)으로 열어 둔다: 메인 패스가 sRGB 보기로 그리면 MSAA 풀기·섞기가 선형으로 되고 쓸 때 sRGB로 바뀐다
 * (three 길이 선형 버퍼에서 풀고 sRGB로 내보내는 것과 같은 화면, docs/lib/gpu.md "색과 깊이").
 */
export function srgbVariant(format: GPUTextureFormat): GPUTextureFormat | null {
  if (format === 'bgra8unorm') return 'bgra8unorm-srgb';
  if (format === 'rgba8unorm') return 'rgba8unorm-srgb';
  return null;
}
