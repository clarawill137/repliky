// Реплики 0.4.1: длинный ответ с полусотней реплик — ответ модели обрывается посреди JSON; причина отказа — словами. Запуск: node tests/long.test.mjs
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8');
const grab = (name) => {
  const m = new RegExp(`(^|\\n)((?:async )?function ${name}\\b|const ${name}\\b)`).exec(src); if (!m) throw new Error('no ' + name);
  let i = m.index + m[1].length;
  if (src.startsWith('const', i)) { const e = src.indexOf(';\n', i); return src.slice(i, e + 1); }
  let d = 0, j = src.indexOf(') {', i) + 2;
  for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}') { d--; if (!d) break; } }
  return src.slice(i, j + 1);
};
const names = ['LIFE_TAGS', 'BLOCK_TAGS', 'gcDivs', 'plain', 'whyOf', 'SOON', 'HELD', 'needTokens', 'endOf'];
const CODE = names.map(grab).join('\n')
const R = new Function(CODE + '\n' + src.slice(src.indexOf('function rescue(text) {'), src.indexOf('// ───────────── генерация ─────────────')) + '\nreturn { ' + names.join(', ') + ', parseJson };')();
let fails = 0;
const ok = (c, msg, x = '') => { console.log(`${c ? '✓' : '✗'} ${msg}${c || !x ? '' : ` — ${x}`}`); if (!c) fails++; };

const line = (k) => ({ who: 'Марк', orig: `Реплика ${k}: "сядь", {сказал} и [всё] \\ тут`, does: 'просит', alts: ['Раз.', 'Два.'], dry: ['Сухо.'] });
const full = JSON.stringify({ lines: Array.from({ length: 9 }, (_, k) => line(k)) });
ok(R.parseJson(full).lines.length === 9 && !R.parseJson(full).cut, 'целый ответ — как раньше');
ok(R.parseJson('```json\n' + full + '\n```').lines.length === 9, 'и в ограде ```json');
const at = full.indexOf('Реплика 6') + 12, half = full.slice(0, at), r = R.parseJson(half);
ok(r.cut === true && r.lines.length === 6 && r.lines[5].orig === line(5).orig, 'обрыв посреди седьмой — шесть целых на месте, скобки и кавычки внутри реплик не мешают', JSON.stringify(r).slice(0, 200));
const bad = full.replace('"does":"просит","alts":["Раз.","Два."]', '"does":"просит" "alts":["Раз.","Два."]');
ok(R.parseJson(bad).lines.length === 8, 'одна реплика кривая — остальные целы');
let e1 = ''; try { R.parseJson('{"lines":[{"who":"Мар'); } catch (e) { e1 = e.message; } ok(/оборвался/.test(e1), 'оборвался на первой же — сказано словами', e1);
let e2 = ''; try { R.parseJson('не могу помочь'); } catch (e) { e2 = e.message; } ok(/нет JSON/.test(e2), 'не JSON — тоже');

const talk = (n, w) => Array.from({ length: n }, () => `— ${Array(w).fill('слово').join(' ')}.`).join('\n\n');
ok(R.needTokens('Он молчал.\n\nИ она.', 3) < 2000 && R.needTokens(talk(12, 40), 3) < 7000, 'обычному посту хватает прежнего лимита', `${R.needTokens(talk(12, 40), 3)}`);
ok(R.needTokens(talk(59, 27), 3) > 14000 && R.needTokens(talk(400, 60), 6) === 24000, 'полсотни реплик — больше, но с потолком', `${R.needTokens(talk(59, 27), 3)}`);

const mes = '<div data-gc="top">12:16</div>\n\n<details><summary>В сцене</summary>двое</details>\n\nОн сел.\n\n— Сядь, — сказал он.\n\nОна села.\n\n— Молодец.';
const it = { pos: mes.indexOf('Сядь,'), cur: 'Сядь,' };
ok(R.plain(mes).slice(0, R.endOf(mes, it)).endsWith('— Сядь,') && R.endOf(mes, null) === 0, 'докуда разобрали — по прозе, без плашек');

const wrap = (t, C = Error) => new Error('API request failed', { cause: new C(t) });
ok(R.whyOf(wrap('Load failed', TypeError)) === 'связь прервалась' && R.whyOf(wrap('Payment Required')) === 'на счёте провайдера не хватает денег' && R.whyOf(wrap('Too Many Requests')) === 'слишком много запросов подряд' && R.whyOf(new Error('API request failed')) === 'провайдер отказал и не сказал почему', 'вместо «API request failed» — причина');
ok(R.SOON.test(R.whyOf(wrap('Too Many Requests'))) && !R.SOON.test(R.whyOf(wrap('Payment Required'))), 'сам повторит только то, что проходит само');
{ const t = ["This request's maximum cost exceeds your available credits. Add credits, or lower max_tokens or prompt size.", 'requires more credits, or fewer max_tokens', 'can only afford 900'].map(x => R.whyOf(wrap(x))), h = R.whyOf(wrap('cannot cover this request given your current in-flight requests. Retry after 20 seconds.'));
ok(t.every(x => x === 'на счёте провайдера не хватает денег') && !t.some(x => R.SOON.test(x) || R.HELD.test(x)) && R.HELD.test(h) && !R.SOON.test(h), 'не хватает денег и «заняты соседними запросами» — разное: второе пройдёт само', JSON.stringify([t, h])); }
globalThis.LifeBridge = { api: { whyOf: () => 'из Life' } }; ok(R.whyOf(new Error('x')) === 'из Life', 'есть Life — её словами');
console.log(fails ? `упало: ${fails}` : 'всё прошло'); process.exit(fails ? 1 : 0);
