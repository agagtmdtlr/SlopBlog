/**
 * gpu 층이 한 프레임에 보낸 그리기를 센 값 (디버그 패널 DRAW·GEOM 줄). 프로파일러의 `DrawTotals`와 같은 꼴이고
 * 상태 바꾸기 수(파이프라인·바인드 그룹)와 패스 수를 더 센다. 모두 인스턴스 수를 곱한 값이다.
 */
export class GpuDrawStats {
  calls = 0;
  instancedCalls = 0;
  instances = 0;
  vertices = 0;
  triangles = 0;
  lines = 0;
  points = 0;
  /** 실제로 바꾼 파이프라인 수 (같은 것을 다시 꽂은 것은 빼고) */
  pipelines = 0;
  /** 실제로 꽂은 바인드 그룹 수 */
  bindGroups = 0;
  passes = 0;

  reset(): void {
    this.calls = this.instancedCalls = this.instances = this.vertices = 0;
    this.triangles = this.lines = this.points = 0;
    this.pipelines = this.bindGroups = this.passes = 0;
  }

  /** 그리기 하나를 센다. `count`는 정점(인덱스가 있으면 인덱스) 수 */
  record(topology: GPUPrimitiveTopology, count: number, instances: number): void {
    if (count <= 0 || instances <= 0) return;
    this.calls++;
    if (instances > 1) {
      this.instancedCalls++;
      this.instances += instances;
    }
    this.vertices += count * instances;
    switch (topology) {
      case 'triangle-list':
        this.triangles += Math.floor(count / 3) * instances;
        break;
      case 'triangle-strip':
        this.triangles += Math.max(0, count - 2) * instances;
        break;
      case 'line-list':
        this.lines += Math.floor(count / 2) * instances;
        break;
      case 'line-strip':
        this.lines += Math.max(0, count - 1) * instances;
        break;
      case 'point-list':
        this.points += count * instances;
        break;
    }
  }
}
