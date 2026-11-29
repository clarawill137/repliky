// Реплики 0.3.1: поиск сквозь теги и замена с тегами — пост в разметке Life (шёпот) и синтетика. Запуск: node tests/tags.test.mjs
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8');
const grab = (name) => {
  const re = new RegExp(`(^|\\n)((?:async )?function ${name}\\b|const ${name}\\b)`);
  const m = re.exec(src); if (!m) throw new Error('no ' + name);
  let i = m.index + m[1].length;
  if (src.startsWith('const', i)) { const e = src.indexOf(';\n', i); return src.slice(i, e + 1); }
  let d = 0, j = src.indexOf('{', i);
  for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}') { d--; if (!d) break; } }
  return src.slice(i, j + 1);
};
const names = ['LIFE_TAGS', 'BLOCK_TAGS', 'plain', 'cleanLine', 'mdStrip', 'normWs', 'escRe', 'nthIndex', 'countBefore', 'prose', 'rawToS', 'spanOf', 'locate', 'findItem', 'TAIL', 'keepTags', 'takeAlts', 'validate'];
const code = names.map(grab).join('\n') + '\nreturn { ' + names.join(', ') + ' };';
const whoOk = () => true, targetOf = () => null;
const R = new Function('whoOk', 'targetOf', code)(whoOk, targetOf);
let fails = 0;
const ok = (c, msg) => { console.log(`${c ? '✓' : '✗'} ${msg}`); if (!c) fails++; };

// пост в разметке Life (как её #850): шёпот — только слова, тире и «шепнул он» снаружи
const raw = [
  '<details><summary>HUD</summary>Нет, Ясенька, — это в плашке</details>',
  'Он прижал её к себе.',
  '',
  '— Нет, Ясенька, — твёрдо ответил он. — Не необходимо.',
  '',
  '— <whisper>Прошу прощения у руководства, dragostea mea, гарнизон жрать просит не вовремя</whisper>, — шепнул он. — <whisper>Слышишь песню из кино? Считай, я тебя уже пригласил на медляк, я тебя люблю до одури</whisper>.',
  '',
  '— <whisper>Виноват, мэм, больше не перебиваю</whisper>, — шепнул он.',
].join('\n');
const wh = ['Прошу прощения у руководства, dragostea mea, гарнизон жрать просит не вовремя,', 'Слышишь песню из кино? Считай, я тебя уже пригласил на медляк, я тебя люблю до одури.', 'Виноват, мэм, больше не перебиваю,', 'Нет, Ясенька,'];
const P = R.prose(raw);
for (const o of wh) { const h = R.locate(P, o); ok(!!h, `нашла: ${o.slice(0, 40)}…`); }
ok(R.locate(P, 'Нет, Ясенька,').pos === raw.indexOf('— Нет, Ясенька,') + 2, '«Нет, Ясенька,» — в прозе, не в плашке');
const c = { tone: 3, dry: 0 };
const lines = wh.map(o => ({ who: 'Bucky Barnes', orig: o, alts: ['Вариант один,', 'Вариант два,', 'Вариант три,'] }));
const items = R.validate(raw, lines, c, null);
ok(items.length === 4, `validate: все 4 реплики (в 0.3.0 шёпот выпадал), есть ${items.length}`);

// замена шёпота: тег на месте
const it = items.find(x => x.cur.startsWith('Прошу'));
const hit = R.findItem(raw, it);
const span = raw.slice(hit.pos, hit.pos + hit.len);
ok(/вовремя<\/whisper>,$/.test(span), `сырой кусок шёпота — с закрывающим тегом перед запятой`);
const rep = R.keepTags(span, 'Простите, начальство, гарнизон проголодался,');
ok(rep === 'Простите, начальство, гарнизон проголодался</whisper>,', `замена: тег перед запятой — ${JSON.stringify(rep)}`);
const mes2 = raw.slice(0, hit.pos) + rep + raw.slice(hit.pos + hit.len);
ok(mes2.includes('— <whisper>Простите, начальство, гарнизон проголодался</whisper>, — шепнул он.'), 'в сообщении: — <whisper>…</whisper>, — шепнул он');
const it2 = { ...it, cur: 'Простите, начальство, гарнизон проголодался,', pos: hit.pos };
const back = R.findItem(mes2, it2);
ok(!!back, 'после замены реплика находится по позиции');
const mes3 = mes2.slice(0, back.pos) + R.keepTags(mes2.slice(back.pos, back.pos + back.len), it.orig) + mes2.slice(back.pos + back.len);
ok(mes3 === raw, 'вернуть оригинал — сообщение как было, символ в символ');

// синтетика
const s1 = '— <whisper>Не здесь</whisper>, — шепнул он. — Потом.';
const P1 = R.prose(s1);
const h1 = R.locate(P1, 'Не здесь,');
ok(h1 && s1.slice(h1.pos, h1.pos + h1.len) === 'Не здесь</whisper>,', 'локейт сквозь закрывающий тег');
ok(R.keepTags('Не здесь</whisper>,', 'Только не тут,') === 'Только не тут</whisper>,', 'замена: </whisper> перед запятой');
ok(R.keepTags('Не здесь</whisper>!', 'Тише') === 'Тише</whisper>', 'замена без хвоста: тег в конце');
ok(R.keepTags('Да, <i>мэм</i>,', 'Так точно,') === 'Так точно,', 'выделенное слово внутри — уходит со словами');
ok(R.keepTags('Не здесь, <whisper>потом</whisper>,', 'Не тут, позже,') === 'Не тут, <whisper>позже</whisper>,', 'шёпот до конца реплики — к началу слова на той же доле');
ok(R.keepTags('Ладно,', 'Хорошо,') === 'Хорошо,', 'без тегов — как было');
const s2 = 'Текст.<details><summary>x</summary>Нет, Ясенька, тут</details>\n\n— Нет, Ясенька, — сказал он.';
const h2 = R.locate(R.prose(s2), 'Нет, Ясенька,');
ok(h2 && h2.pos === s2.lastIndexOf('Нет, Ясенька,'), 'в плашке не ищем — стена');
const s3 = '— Один<br>два, — сказал он.';
ok(!!R.locate(R.prose(s3), 'Один два,'), '<br> — как перевод строки');
// старые записи (pos по сырому тексту) находятся как раньше
const s4 = '— Привет, — сказал он. — Как дела?';
ok(R.findItem(s4, { cur: 'Как дела?', pos: s4.indexOf('Как дела?'), occ: 0 })?.pos === s4.indexOf('Как дела?'), 'старая запись без тегов — по той же позиции');
console.log(fails ? `упало: ${fails}` : 'Реплики 0.3.1: всё зелёное');
process.exit(fails ? 1 : 0);
