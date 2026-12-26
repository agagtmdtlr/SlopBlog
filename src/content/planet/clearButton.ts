import type { PlaySession } from '../../runtime/session';

/**
 * 시작·멈춤 카드의 "집 모두 지우기" 단추 (docs/content/planet/objects.md "누르면 서는 집"). 집이 있을 때만 보인다.
 * 되돌릴 수 없어 두 번 눌러야 지운다. 카드를 닫았다 열면 처음 글로 돌아간다.
 */
export class ClearHousesButton {
  private readonly button = document.createElement('button');
  private armed = false;
  private readonly stop: () => void;

  constructor(
    session: PlaySession,
    private readonly count: () => number,
    clear: () => void,
  ) {
    this.button.type = 'button';
    this.button.className = 'screen-secondary';
    this.button.addEventListener('click', () => {
      if (this.armed) clear();
      this.armed = !this.armed;
      this.show();
    });
    document.getElementById('screen-home')?.before(this.button);
    this.stop = session.subscribe(() => this.refresh());
    this.refresh();
  }

  /** 집 수가 바뀌었다: 처음 글로 다시 쓴다 */
  refresh(): void {
    this.armed = false;
    this.show();
  }

  dispose(): void {
    this.stop();
    this.button.remove();
  }

  private show(): void {
    const count = this.count();
    this.button.hidden = count === 0;
    this.button.textContent = this.armed ? `정말 지우기 (되돌릴 수 없음)` : `지은 집 ${count}채 모두 지우기`;
  }
}
