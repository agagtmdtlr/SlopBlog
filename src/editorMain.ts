import { CONTENT_IDS } from './content';
import list from './content/home/contents.json';
import { drawPreview } from './content/home/drawnPreviews';
import { previewFileUrl } from './content/home/previewMedia';
import { SCENE_TITLES } from './content/sceneTitles';
import { showSceneList, type SceneCard } from './editor/sceneList';
import { sceneChoices } from './editor/state';

/**
 * 편집기 시작 화면(`editor.html`)의 입구 (docs/tools/editor/sceneList.md). 개발 서버 전용이고 빌드에는 들지 않는다.
 * 편집기는 콘텐츠를 가져오지 않으므로 목록·제목·미리 보기를 여기서 모아 넘긴다. 콘텐츠 코드와 three.js는 받지 않는다.
 */
interface Listed {
  readonly title: string;
  readonly updated?: string;
  readonly preview?: { readonly image?: string; readonly draw?: string };
  readonly open?: { readonly content?: string };
}
const listed: readonly Listed[] = list.contents;

function pictureOf(preview: Listed['preview']): HTMLElement | null {
  if (preview?.draw) return drawPreview(preview.draw);
  const url = preview?.image ? previewFileUrl(preview.image) : '';
  if (!url) return null;
  const image = new Image();
  image.alt = '';
  image.src = url;
  return image;
}

const cards = sceneChoices(CONTENT_IDS, listed, SCENE_TITLES).map((scene): SceneCard => {
  const entry = listed.find((item) => item.open?.content === scene.id);
  return { ...scene, updated: entry?.updated, picture: () => pictureOf(entry?.preview) };
});

showSceneList(document.getElementById('scenes') as HTMLElement, cards);
