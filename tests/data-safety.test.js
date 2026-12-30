// アプリを更新しても、これまでの記録が消えないことを確かめるテスト
// 使い方: npm install && npm test
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const KEY = 'kenko-kiroku-v1';

function open(stored) {
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/#weight',
    beforeParse(w) {
      w.ResizeObserver = class { observe() {} };
      w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
      w.HTMLDialogElement.prototype.close = function () { this.open = false; };
      w.setInterval = () => 0;
      for (const k in stored) w.localStorage.setItem(k, stored[k]);
    },
  });
  return dom.window;
}
const keys = (w) => Array.from({ length: w.localStorage.length }, (_, i) => w.localStorage.key(i));
// ホームの「運動」から運動を1つ選んで保存する
function recordExercise(w) {
  const d = w.document;
  d.getElementById('h-tiles').querySelector('[data-tile="ex"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  d.querySelector('#m-opts input').checked = true;
  d.getElementById('m-form').dispatchEvent(new w.Event('submit', { cancelable: true }));
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// 最初に公開した版（データ形式の番号なし）で保存された記録
const v1 = JSON.stringify({
  days: {
    '2026-12-29': { d: '2026-12-29', w: 68.8, m: { b: { c: ['抜き'], t: '' }, l: { c: [], t: '' }, d: { c: [], t: '' } }, dr: [], drt: '', ex: true, u: 5, futureField: 'x' },
    '2026-12-30': { d: '2026-12-30', w: 68.5, m: { b: { c: [], t: '' }, l: { c: [], t: '' }, d: { c: [], t: '' } }, dr: [], drt: '', ex: false, u: 6 },
  },
  set: { start: 69, goal: 60, sd: null, gd: null, u: 0 }, pend: {},
});

(async () => {
  // 1. 古い版の記録を読み込める／更新前の控えが取られる／知らない項目も消えない
  let w = open({ [KEY]: v1 });
  await wait(100);
  const d = w.document;
  d.querySelector('#w-range [data-r="0"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  assert.equal(d.querySelectorAll('#w-table li').length, 2, '古い記録が表示される');
  assert.ok(keys(w).some((k) => k.startsWith('kenko-kiroku-bk:') && k.endsWith('|update')), '更新前の控えがある');
  recordExercise(w);
  const saved = JSON.parse(w.localStorage.getItem(KEY));
  assert.equal(saved.dv, 1, 'データ形式の番号が付く');
  assert.equal(saved.days['2026-12-29'].futureField, 'x', '知らない項目も残る');
  w.close();

  // 2. 読めないデータは上書きしない
  w = open({ [KEY]: '{broken' });
  await wait(100);
  recordExercise(w);
  assert.equal(w.localStorage.getItem(KEY), '{broken', '読めないデータはそのまま');
  assert.ok(keys(w).some((k) => k.endsWith('|unreadable')), '読めないデータの控えがある');
  w.close();

  console.log('ok: 記録は更新後も残ります');
})().catch((e) => { console.error(e); process.exit(1); });
