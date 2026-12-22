import { sceneIdOf } from './index';

const TITLES = import.meta.glob<string>('./scenes/*/scene.json', { import: 'title', eager: true });

/** 편집기에서 만든 씬의 제목 (씬 id → `scene.json`의 `title`). 씬 메뉴와 씬 목록에 쓴다. 개발 서버에서만 가져온다 */
export const SCENE_TITLES: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(TITLES).map(([path, title]) => [sceneIdOf(path), title]));
