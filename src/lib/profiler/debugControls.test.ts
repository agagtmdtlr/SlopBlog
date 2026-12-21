import { describe, expect, it } from 'vitest';
import { DebugControls, flagHref } from './debugControls';

describe('DebugControls', () => {
  it('바로 단추를 올리고 내리면 목록과 버전이 바뀐다', () => {
    const controls = new DebugControls();
    let on = true;
    const button = controls.toggle('culling', () => on, (value) => (on = value));
    expect(controls.toggleList().map((t) => t.name)).toEqual(['culling']);
    const version = controls.version;
    controls.toggleList()[0].set(false);
    expect(on).toBe(false);
    button.dispose();
    button.dispose();
    expect(controls.toggleList()).toEqual([]);
    expect(controls.version).toBe(version + 1);
  });

  it('주소 단추는 쿼리마다 하나, 같은 값을 다시 알리면 버전이 그대로다', () => {
    const controls = new DebugControls();
    controls.flag({ param: 'post', on: true });
    const version = controls.version;
    controls.flag({ param: 'post', on: true });
    expect(controls.version).toBe(version);
    controls.flag({ param: 'post', on: false });
    expect(controls.flagList()).toEqual([{ param: 'post', on: false }]);
    expect(controls.version).toBe(version + 1);
  });
});

describe('flagHref', () => {
  const base = 'https://example.com/SlopBlog/';
  it('켜진 값은 끈 쿼리를 붙이고, 꺼진 값은 쿼리를 지운다. 다른 쿼리와 값 없는 쿼리는 그대로다', () => {
    expect(flagHref(`${base}?content=sponza&profile`, { param: 'post', on: true })).toBe(`${base}?content=sponza&profile&post=off`);
    expect(flagHref(`${base}?post=off&edit#x`, { param: 'post', on: false })).toBe(`${base}?edit#x`);
    expect(flagHref(`${base}?post=off`, { param: 'post', on: false })).toBe(base);
  });

  it('켤 값·끌 값을 정할 수 있다', () => {
    expect(flagHref(base, { param: 'uber', on: false, onValue: '1', offValue: null })).toBe(`${base}?uber=1`);
    expect(flagHref(`${base}?uber=1`, { param: 'uber', on: true, onValue: '1', offValue: null })).toBe(base);
    expect(flagHref(`${base}?cache=off`, { param: 'cache', on: false, onValue: 'on', offValue: 'off' })).toBe(`${base}?cache=on`);
  });
});
