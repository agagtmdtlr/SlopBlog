// 공용 PBR 재질 템플릿 (재질 타입 `pbr`, `materials.ts`). TSL판 `styles/pbr/pbrNodeMaterial.ts`의 식을 따른다 (docs/lib/shading/wgsl.md):
// 금속성·거칠기 직사광(해, 그림자 받기) + 판 광원 + 하늘·땅 반구 앰비언트 + 스스로 내는 빛, 노출, 프레임 톤 매핑.
// 변형: MAP(바탕색 그림, sRGB), NORMAL_MAP, METAL_ROUGH_MAP(초록 거칠기·파랑 금속), SURFACE(절차 무늬, `material.surface` 번호),
// WEAR(해진 느낌, 그림 `wear`), SHEEN(천 광택), TRANSLUCENCY(뒤에서 비침), ALPHA_TEST(바탕색 그림 알파로 버리기), MAP_BUMP(그림 밝기 요철).
// 콘텐츠 막(`pbrCoatMaterial`)이 바탕색·거칠기·금속성·음영 법선을, 꼭짓점 막(`pbrWorld`)이 월드 자리(바람 같은 흔들림)를 고칠 수 있다.
// 하늘 가림(`SkyOcclusionFeature`, 머리의 `skyVisibility`)이 앰비언트를 줄인다. 깊이 보기에서 ALPHA_TEST 재질은 `fsDepth`로 자른다.
// 화면에는 톤 매핑한 선형 색을 sRGB로 바꿔 낸다 (gpu 길 캔버스는 sRGB 형식이 아니다).
#import tone, pbr, surface, wear

struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
  @location(3) localPosition: vec3f,
  @location(4) localNormal: vec3f,
  @location(5) color: vec3f,
}

//#world

@vertex
fn vs(v: VertexIn) -> VertexOut {
  let world = pbrWorld(v);
  var out: VertexOut;
  out.clip = frame.viewProjection * world;
  out.world = world.xyz;
  out.normal = normalMatrix(v) * vertexNormal(v);
  out.uv = vertexUv(v);
  // 무늬·해짐은 물체 자체 좌표에 붙는다 (객체 크기만 곱한다: 인스턴스·노드가 움직여도 무늬가 따라간다)
  // (정적 묶음은 구워 둔 값을 읽는다: vertexLocalPosition·vertexLocalNormal)
  out.localPosition = vertexLocalPosition(v);
  out.localNormal = vertexLocalNormal(v);
  out.color = select(material.baseColor, instanceColor(v), INSTANCE_COLOR) * vertexColor(v).rgb;
  return out;
}

/// 접선 공간 법선(mapN)을 화면 미분으로 만든 접선 틀로 돌린다 (Schüler의 cotangent frame)
fn perturbNormal(n: vec3f, pos: vec3f, uv: vec2f, mapN: vec3f) -> vec3f {
  let q0 = dpdx(pos);
  let q1 = dpdy(pos);
  let st0 = dpdx(uv);
  let st1 = dpdy(uv);
  let q1perp = cross(q1, n);
  let q0perp = cross(n, q0);
  let t = q1perp * st0.x + q0perp * st1.x;
  let b = q1perp * st0.y + q0perp * st1.y;
  let scale = inverseSqrt(max(max(dot(t, t), dot(b, b)), 1e-20));
  return normalize(mat3x3f(t * scale, b * scale, n) * mapN);
}

/// 콘텐츠 막에 넘기는 표면 값 (`pbrCoatMaterial`, TSL판 `PbrOptions.coat`와 같다)
struct CoatSurface {
  base: vec3f,
  roughness: f32,
  metallic: f32,
  /// 음영에 쓰는 법선 (그림·무늬 요철까지 넣은 것). 막이 요철을 더할 수 있다
  normal: vec3f,
}

//#coat

@fragment
fn fs(input: VertexOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let world = input.world;
  let geometryNormal = select(-normalize(input.normal), normalize(input.normal), front);
  var n = geometryNormal;
  let v = normalize(frame.cameraPosition - world);
  var base = input.color;
  var metallic = material.metallic;
  var roughness = material.roughness;
  var alpha = 1.0;

  if (MAP) {
    let texel = textureSample(mapTexture, mapSampler, input.uv);
    alpha = texel.a;
    let texLinear = srgbToLinear(texel.rgb);
    base *= texLinear;
    if (MAP_BUMP) {
      // 밝기는 선형이라 어두운 쪽이 몰리므로 제곱근으로 펴서 높이로 쓴다 (월드 단위)
      n = surfaceBump(n, world, sqrt(luminance(texLinear)), material.mapBump / material.metersPerUnit);
    }
  }
  if (METAL_ROUGH_MAP) {
    let mr = textureSample(metalRoughTexture, metalRoughSampler, input.uv);
    roughness *= mr.g;
    metallic *= mr.b;
  }
  if (NORMAL_MAP) {
    // 화면 미분 접선 틀은 v가 그림 위쪽을 향하므로 glTF 그림의 초록을 뒤집는다 (three GLTFLoader와 같다)
    let raw = textureSample(normalMapTexture, normalMapSampler, input.uv).xyz * 2.0 - 1.0;
    let mapN = vec3f(raw.xy * vec2f(material.normalScale, -material.normalScale), raw.z);
    n = perturbNormal(n, world, input.uv, mapN);
  }
  if (SURFACE) {
    // 무늬를 끈 번호(-1)는 값을 그대로 둔다. 무늬의 요철 높이는 미터라서 월드 단위로 바꿔 넘긴다
    var pattern = SurfaceSample(1.0, 0.0, roughness, metallic, 0.0);
    if (material.surface >= 0.0) {
      pattern = surfacePattern(i32(material.surface + 0.5), input.localPosition * material.metersPerUnit, normalize(input.localNormal), vec3f(1.0, 0.0, 0.0));
    }
    base *= pattern.tone;
    roughness = pattern.roughness;
    metallic = pattern.metallic;
    n = surfaceBump(n, world, pattern.height, pattern.bump / material.metersPerUnit);
  }
  if (WEAR) {
    var wearSample: vec4f;
    if (material.wearUvScale > 0.0) {
      // 정점이 옮겨 다니는 천은 uv로 읽어 흔적이 천에 붙어 다니게 한다
      wearSample = textureSample(wearTexture, wearSampler, input.uv * material.wearUvScale);
    } else {
      let q = input.localPosition * material.metersPerUnit / material.wearTile;
      wearSample = wearTriplanar(wearTexture, wearSampler, q, input.localNormal);
    }
    let edge = wearEdge(geometryNormal, world, material.metersPerUnit, wearSample);
    roughness = wearRoughness(roughness, wearSample, material.wearWeights, material.wearEdge, edge, material.wearStrength);
  }
  // 콘텐츠 막: 바탕색·거칠기·금속성·음영 법선을 월드 자리와 면 법선으로 고친다 (막 없는 공용 PBR은 그대로 돌려준다)
  let coat = pbrCoat(CoatSurface(base, roughness, metallic, n), input, world, geometryNormal);
  base = coat.base;
  roughness = coat.roughness;
  metallic = coat.metallic;
  n = coat.normal;
  // 편집기의 광원 보기: 받은 빛만 보이게 같은 회색 흙으로 바꾼다 (three 길 `PBR_CLAY`, render 층 `DrawOverride.clay`)
  if (frame.clay > 0.5) {
    base = vec3f(0.6);
    metallic = 0.0;
    roughness = 0.85;
  }

  let l = frame.lightDirection;
  // 재질마다 해를 받는 배율 (three 길 `lightColor` 덮어쓰기와 같다: 해 색 × 배율)
  var lightColor = frame.lightColor * material.lightScale * receivedShadow(world, geometryNormal);
  if (LIGHT_MASK) {
    // 직사광 가림 그림 (창 구멍·커튼, three 길 `PbrOptions.lightMask`): 행렬이 월드 자리를 그림 uv로 옮기고, 그림 밖은 가린다
    let maskUv = (material.lightMaskMatrix * vec4f(world, 1.0)).xy;
    let inside = step(0.0, maskUv.x) * step(maskUv.x, 1.0) * step(0.0, maskUv.y) * step(maskUv.y, 1.0);
    lightColor *= textureSampleLevel(lightMaskTexture, lightMaskSampler, maskUv, 0.0).r * inside;
  }
  var direct = pbrDirect(n, v, l, base, metallic, roughness, lightColor);
  if (SHEEN) {
    direct += pbrSheen(n, v, l, material.sheen, material.sheenRoughness, lightColor);
  }
  if (TRANSLUCENCY) {
    // 비침: 요철을 넣지 않은 면 법선으로 뒤에서 든 몫을 잰다
    direct += base * material.translucency * lightColor * max(dot(-geometryNormal, l), 0.0);
  }
  direct += pbrPanels(n, v, world, geometryNormal, base, metallic, roughness);

  // 하늘 가림 (기능이 없으면 1): 하늘 빛은 보이는 몫만큼, 땅에서 되비친 빛은 그 절반만큼만 줄인다
  let sky = skyVisibility(world, geometryNormal);
  let skyLight = frame.skyColor * sky;
  let groundLight = frame.groundColor * mix(1.0, sky, 0.5);
  var ambient = vec3f(0.0);
  // 환경 맵 둘레 빛 (three 길 `envMap`): 세기가 0이면 하늘·땅 빛으로 돌아간다
  var diffuseLight = vec3f(0.0);
  var specularLight = vec3f(0.0);
  let useEnv = ENV_MAP && material.envIntensity > 0.0;
  if (ENV_MAP) {
    let rough = clamp(roughness, 0.04, 1.0);
    let r = reflect(-v, n);
    // three가 그린 큐브와 같은 면을 읽는 방향 (`environmentCube.ts`의 `environmentDirection`)
    specularLight = textureSampleLevel(envTexture, envSampler, vec3f(-r.x, r.y, r.z), sqrt(rough) * material.envMaxLod).rgb * material.envIntensity * sky;
    diffuseLight = textureSampleLevel(envTexture, envSampler, vec3f(-n.x, n.y, n.z), max(material.envMaxLod - 2.0, 0.0)).rgb * material.envIntensity * sky;
  }
  if (useEnv) {
    ambient = pbrAmbientLit(n, v, base, metallic, roughness, diffuseLight, specularLight);
    if (SHEEN) {
      ambient += pbrSheenAmbient(n, v, material.sheen, diffuseLight);
    }
  } else {
    ambient = pbrAmbient(n, v, frame.up, base, metallic, roughness, skyLight, groundLight);
    if (SHEEN) {
      ambient += pbrSheenAmbient(n, v, material.sheen, mix(groundLight, skyLight, dot(n, frame.up) * 0.5 + 0.5));
    }
  }
  var color = (direct + ambient + material.emissive) * material.exposure;
  var outAlpha = 1.0;
  if (material.opacity < 1.0) {
    // 반사만 따로 구한다: 바탕색이 검으면 유전체는 반사(F0 4%)만 남는다. 퍼지는 빛은 알파만큼, 반사는 그대로 더한다 (미리 곱한 알파)
    let black = vec3f(0.0);
    var reflection = pbrDirect(n, v, l, black, 0.0, roughness, lightColor) + pbrPanels(n, v, world, geometryNormal, black, 0.0, roughness);
    if (useEnv) {
      reflection += pbrAmbientLit(n, v, black, 0.0, roughness, diffuseLight, specularLight);
    } else {
      reflection += pbrAmbient(n, v, frame.up, black, 0.0, roughness, frame.skyColor, frame.groundColor);
    }
    reflection *= material.exposure;
    outAlpha = mix(material.opacity, 1.0, grazing(max(dot(n, v), 0.0), 5.0));
    color = (color - reflection) * outAlpha + reflection;
  }
  if (ALPHA_TEST && alpha < material.alphaTest) {
    discard;
  }
  let mapped = toneMap(color);
  // 반투명은 three 길처럼 sRGB로 바꾼 값을 선형 값처럼 내고, three 노드 재질의 미리 곱한 알파 출력처럼 알파를 한 번 더 곱한다
  // (반사·테두리가 또렷하고 조금 어둡다, docs/lib/shading/wgsl.md "색")
  let shown = select(mapped, linearToSrgb(mapped) * outAlpha, material.opacity < 1.0);
  // 후처리 체인의 선형 타깃이면 선형 그대로, 캔버스면 sRGB로 낸다. 톤 매핑 없음(2)은 HDR 카메라 모듈이 노출·톤을 맡는다
  return vec4f(outputFromLinear(shown), outAlpha);
}

/// 깊이만 그리는 보기의 조각 (재질 타입 `depthFragment`, ALPHA_TEST 재질만): 바탕색 그림 알파로 잘라 그림자·하늘 가림에 구멍을 낸다
@fragment
fn fsDepth(input: VertexOut) {
  if (ALPHA_TEST && MAP) {
    if (textureSample(mapTexture, mapSampler, input.uv).a < material.alphaTest) {
      discard;
    }
  }
}
