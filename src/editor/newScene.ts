import { SCENE_ID_MAX, SCENE_TITLE_MAX, isSceneId, newSceneFile } from '../lib/sceneFile';

/** 새 씬을 만드는 개발 서버 경로 (`tools/tuning/save.mjs`의 `SCENE_CREATE_PATH`) */
export const SCENE_CREATE_URL = '/__scene/create';

/** 새 씬 이름을 보고 틀린 까닭을 돌려준다. 쓸 수 있으면 `null` */
export function sceneIdProblem(id: string, taken: readonly string[]): string | null {
  if (!isSceneId(id)) return `이름은 영문 소문자로 시작하는 2~${SCENE_ID_MAX}자 (소문자·숫자·하이픈)입니다`;
  if (id === 'scenes' || taken.includes(id)) return `이미 있는 이름입니다: ${id}`;
  return null;
}

/**
 * 씬 메뉴 아래의 "새 씬" 줄 (docs/content/scenes.md "새 씬 만들기"). 이름(주소에 쓰는 영문 id)과 제목을 받아
 * 개발 서버에 씬 폴더와 씬 파일(`lib/sceneFile`의 `newSceneFile`: 바닥·해·하늘색·카메라를 갖춘 빈 씬)을 만들게 하고, 다 되면 `onCreated(id)`.
 */
export class NewSceneForm {
  readonly root = document.createElement('form');
  private readonly idInput = document.createElement('input');
  private readonly titleInput = document.createElement('input');
  private readonly note = document.createElement('p');
  private readonly submit = document.createElement('button');
  private busy = false;

  constructor(
    /** 이미 쓰는 콘텐츠 id (씬 메뉴의 id 전부) */
    private readonly taken: readonly string[],
    private readonly onCreated: (id: string) => void,
  ) {
    this.root.className = 'te-new-scene';
    this.root.hidden = true;
    const row = (label: string, input: HTMLInputElement, placeholder: string, max: number) => {
      const item = document.createElement('label');
      item.textContent = label;
      input.placeholder = placeholder;
      input.maxLength = max;
      input.spellcheck = false;
      item.append(input);
      return item;
    };
    this.idInput.autocomplete = 'off';
    this.idInput.addEventListener('input', () => {
      this.idInput.value = this.idInput.value.toLowerCase();
      this.check();
    });
    this.titleInput.addEventListener('input', () => this.check());
    this.submit.type = 'submit';
    this.submit.className = 'te-action te-save';
    this.submit.textContent = '만들기';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'te-action';
    cancel.textContent = '취소';
    cancel.addEventListener('click', () => this.close());
    const actions = document.createElement('div');
    actions.className = 'te-actions';
    actions.append(this.submit, cancel);
    this.note.className = 'te-new-scene-note';
    this.root.append(
      row('이름', this.idInput, '예: tiny-garden (주소에 쓰는 영문)', SCENE_ID_MAX),
      row('제목', this.titleInput, '예: 작은 정원', SCENE_TITLE_MAX),
      this.note,
      actions,
    );
    this.root.addEventListener('submit', (event) => {
      event.preventDefault();
      void this.create();
    });
  }

  open(): void {
    this.root.hidden = false;
    this.check();
    this.idInput.focus();
  }

  close(): void {
    this.root.hidden = true;
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  /** 지금 넣은 값으로 만들 수 있는지 보이고, 못 만들면 단추를 막는다 */
  private check(): boolean {
    const id = this.idInput.value.trim();
    const title = this.titleInput.value.trim();
    const problem = id === '' ? null : sceneIdProblem(id, this.taken);
    this.note.textContent = problem ?? (id && title ? `src/content/scenes/${id}/scene.json을 만들고 그 씬을 엽니다` : '바닥·해·하늘색·카메라를 갖춘 빈 씬을 만듭니다');
    this.note.classList.toggle('te-error', problem !== null);
    const ok = !this.busy && problem === null && id !== '' && title !== '';
    this.submit.disabled = !ok;
    return ok;
  }

  private async create(): Promise<void> {
    if (!this.check()) return;
    const id = this.idInput.value.trim();
    this.busy = true;
    this.submit.disabled = true;
    this.note.textContent = '만드는 중…';
    try {
      const response = await fetch(SCENE_CREATE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, scene: newSceneFile(this.titleInput.value), taken: this.taken }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? `HTTP ${response.status}`);
      this.note.textContent = '만들었습니다. 그 씬을 여는 중…';
      this.onCreated(id);
    } catch (error) {
      this.note.textContent = `만들지 못했습니다: ${(error as Error).message}`;
      this.note.classList.add('te-error');
    } finally {
      this.busy = false;
    }
  }
}
