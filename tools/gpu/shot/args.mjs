// `npm run shot`의 옵션 읽기와 결과 글 (docs/dev/shot.md "쓰는 법")

export const USAGE = `npm run shot -- [콘텐츠] [옵션]      (콘텐츠를 비우면 메인 방 home)

  --out <파일>          그림 자리 (기본 .shots/<콘텐츠>.png)
  --size <가로x세로>    창 크기 (기본 1024x768)
  --phone, --phone-wide 휴대폰 세로·가로 창 (390x844, 844x390, 픽셀 비율 2, 터치)
  --ratio <수>          기기 픽셀 비율 (기본 1)
  --time <초>           페이지를 연 뒤 흐른 시간 (기본 5)
  --date <ISO>          페이지를 연 달력 시각 (기본 2026-12-21T19:30+09:00)
  --camera x,y,z        카메라 자리    --look x,y,z  보는 곳    --fov <도>  세로 시야각
  --focus <오브젝트>    그 오브젝트가 화면에 차게 다가간다 (이름은 --objects)
  --monitor <콘텐츠>    메인 방 모니터에 띄울 콘텐츠 (예: box-stack. 비우면 가장 최근 것)
  --play                시작 화면을 지나 놀이 중인 모습
  --still               움직임 줄이기(prefers-reduced-motion)
  --set <값>            튜닝 값 갈아 끼우기, 여러 번 써도 된다 (예: titleCard.opacity=0)
  --query <쿼리>        주소에 더할 쿼리 (예: batch=off)
  --objects             오브젝트 이름도 적는다`;

const PHONE = { width: 390, height: 844, ratio: 2, touch: true };

function numbers(name, text, count) {
  const values = String(text).split(/[x,]/).map(Number);
  if (values.length !== count || values.some((v) => !Number.isFinite(v))) throw new Error(`${name}: 수 ${count}개를 적습니다 (받은 것: ${text})`);
  return values;
}

/** 명령줄 → 찍을 것. 모르는 옵션은 예외 */
export function parseShotArgs(args) {
  const shot = { content: 'home', width: 1024, height: 768, ratio: 1, touch: false, time: 5, date: '2026-12-21T19:30:00+09:00', still: false, play: false, query: '', tuning: {}, file: '', list: false };
  const flags = {
    '--phone': () => Object.assign(shot, PHONE),
    '--phone-wide': () => Object.assign(shot, PHONE, { width: PHONE.height, height: PHONE.width }),
    '--play': () => (shot.play = true),
    '--still': () => (shot.still = true),
    '--objects': () => (shot.list = true),
  };
  const values = {
    '--out': (v) => (shot.file = v),
    '--size': (v) => ([shot.width, shot.height] = numbers('--size', v, 2)),
    '--ratio': (v) => ([shot.ratio] = numbers('--ratio', v, 1)),
    '--time': (v) => ([shot.time] = numbers('--time', v, 1)),
    '--date': (v) => {
      if (Number.isNaN(Date.parse(v))) throw new Error(`--date: 시각을 읽지 못했습니다 (받은 것: ${v})`);
      shot.date = v;
    },
    '--camera': (v) => (shot.camera = numbers('--camera', v, 3)),
    '--look': (v) => (shot.look = numbers('--look', v, 3)),
    '--fov': (v) => ([shot.fov] = numbers('--fov', v, 1)),
    '--focus': (v) => (shot.focus = v),
    '--monitor': (v) => (shot.monitor = v),
    '--set': (v) => {
      const [, name, text] = /^(\w+\.\w+)=(.*)$/s.exec(v) ?? [];
      if (!name) throw new Error(`--set: 페이지.이름=값 꼴로 적습니다 (받은 것: ${v})`);
      try {
        shot.tuning[name] = JSON.parse(text);
      } catch {
        shot.tuning[name] = text;
      }
    },
    '--query': (v) => (shot.query = v.replace(/^[?&]/, '')),
  };
  const names = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (flags[arg]) flags[arg]();
    else if (values[arg]) {
      if (i + 1 >= args.length) throw new Error(`${arg}: 값이 없습니다`);
      values[arg](args[++i]);
    } else if (arg.startsWith('--')) throw new Error(`모르는 옵션 ${arg}\n\n${USAGE}`);
    else names.push(arg);
  }
  if (names.length > 1) throw new Error(`콘텐츠는 하나만 적습니다 (받은 것: ${names.join(', ')})`);
  if (names.length === 1) shot.content = names[0];
  if (!(shot.width >= 16 && shot.height >= 16)) throw new Error('--size: 가로세로는 16 이상입니다');
  shot.file ||= `.shots/${shot.content}.png`;
  return shot;
}

const triple = (v) => Array.from(v, (n) => Number(n.toFixed(2))).join(',');

/** 찍은 뒤 보여 줄 글: 자리, 카메라, 그림에서 빠지거나 대신한 것, 오류 */
export function summarize({ out, result, assets, seconds, list }) {
  const { camera } = result;
  const lines = [
    `${out} (${result.width}x${result.height}, 그리기 ${result.draws}, ${seconds.toFixed(0)}초)`,
    `카메라: --camera ${triple(camera.position)} --look ${triple(camera.target)} --fov ${((camera.fovY * 180) / Math.PI).toFixed(1)}`,
  ];
  if (assets.local.size > 0) lines.push(`로컬 시험 자리의 리소스: ${[...assets.local].join(', ')}`);
  if (assets.standIns.size > 0) lines.push(`다시 만든 리소스: ${[...assets.standIns].join(', ')}`);
  if (assets.missing.size > 0) lines.push(`그림에서 빠진 리소스: ${[...assets.missing].join(', ')}${assets.blocked ? ` (${assets.blocked})` : ''}`);
  // 리소스가 없어 난 경고는 위 줄에 모였다
  const problems = assets.blocked ? result.problems.filter((text) => !text.includes(assets.blocked)) : result.problems;
  if (problems.length > 0) lines.push('콘솔 오류·경고:', ...problems.map((text) => `  ${text}`));
  if (list) lines.push(`오브젝트: ${result.objects.join(', ')}`);
  return lines.join('\n');
}
