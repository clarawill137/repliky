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
const names = ['LIFE_TAGS', 'BLOCK_TAGS', 'gcDivs', 'plain', 'cleanLine', 'mdStrip', 'normWs', 'escRe', 'nthIndex', 'countBefore', 'prose', 'rawToS', 'spanOf', 'locate', 'findItem', 'TAIL', 'keepTags', 'takeAlts', 'rawFrom', 'validate', 'sameAs', 'inPost', 'keyOf', 'KEEP_POSTS', 'trimStore'];
const code = names.map(grab).join('\n') + '\nreturn { ' + names.join(', ') + ' };';
const whoOk = () => true, targetOf = () => null;
const env = { chat: [], store: {} };
const R = new Function('whoOk', 'targetOf', 'chat', 'store', code)(whoOk, targetOf, () => env.chat, () => env.store);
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
// 0.4: шапка GC со вложенными <div> — целиком, проза после неё — вся; незакрытая плашка пост не съедает
const top = '<div data-gc="top" style="x"><div>🕰 18:40 · <b>кухня</b></div><div>❄ снег</div></div>\n<div data-gc="scene"><div>В сцене</div></div>\n— Ешь, — сказал он.';
ok(R.plain(top) === '— Ешь, — сказал он.', `шапка вырезана целиком: ${JSON.stringify(R.plain(top))}`);
ok(R.plain('<div data-gc="top"><div>обрыв\n— Ешь.').includes('— Ешь.'), 'незакрытая плашка не съела реплику');
ok(R.locate(R.prose(top), 'Ешь,').pos === top.indexOf('Ешь,'), 'место реплики после шапки — точное');
// 0.4: только те, кто есть в посте
const cast = [{ name: 'Bucky Barnes', aliases: ['Bucky Barnes', 'Баки'] }, { name: 'Тони Старк', aliases: ['Тони Старк', 'Тони'] }, { name: 'Sam Wilson', aliases: ['Sam Wilson', 'Сэм'] }];
ok(R.inPost('— Ешь, — сказал он. Тони хмыкнул.', cast, 'Bucky Barnes').map(x => x.name).join() === 'Bucky Barnes,Тони Старк', 'автор и названный, без Сэма');
ok(R.inPost('— Ешь. Земо поднял бровь.', [...cast, { name: 'Гельмут Земо', aliases: ['Гельмут Земо', 'Гельмут'] }], 'Bucky Barnes').map(x => x.name).join() === 'Bucky Barnes,Гельмут Земо', 'по фамилии из карточки');
ok(R.inPost('— Ешь.', cast, 'Рассказчик').length === 3, 'никого не узнали — все');
// 0.4: записи — у последних ответов; у последнего — всех его вариантов
env.chat = Array.from({ length: 140 }, (_, i) => ({ is_user: i % 2 === 0, send_date: `d${i}`, swipe_id: 0, swipe_info: [{ send_date: `d${i}` }], mes: 'x' }));
env.chat[139] = { is_user: false, send_date: 'b2', swipe_id: 2, swipe_info: [{ send_date: 'b0' }, { send_date: 'b1' }, { send_date: 'b2' }], mes: 'x' };
env.store = Object.fromEntries([...env.chat.filter(m => !m.is_user).map(m => `${m.send_date}|${m.swipe_id}`), 'b0|0', 'b1|1', 'd137|3', 'сирота|0'].map(k => [k, { items: [] }]));
const gone = R.trimStore();
ok(Object.keys(env.store).length === R.KEEP_POSTS + 2 && env.store['b0|0'] && env.store['b1|1'] && env.store['b2|2'] && !env.store['d137|3'] && !env.store['сирота|0'], `осталось ${Object.keys(env.store).length}, убрано ${gone}`);
env.chat = []; env.store = { 'b2|2': {} };
ok(R.trimStore() === 0 && env.store['b2|2'], 'чат ещё не загружен — ничего не трогает');
// 0.4: разбор только новой части — реплика, что есть и в старой, берётся в новой
const long = `— Ладно, — сказал он.\n\n${'Он молчал и смотрел на снег. '.repeat(20)}\n\n— Ладно, — сказал он ещё раз.`;
const from = R.rawFrom(long, R.plain(long).length - 60);
ok(R.validate(long, [{ who: 'Баки', orig: 'Ладно,', alts: ['Хорошо,'] }], { tone: 3, dry: 0 }, null, from)[0].pos === long.lastIndexOf('Ладно,'), 'новая часть: реплика найдена в ней');

console.log(fails ? `упало: ${fails}` : 'Реплики 0.4.0: всё зелёное');
process.exit(fails ? 1 : 0);
