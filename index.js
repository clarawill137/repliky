// 🗨 Реплики — после поста отдельная модель (по умолчанию Аргон) пишет свои варианты реплик персонажей.
// Пост целиком пишет основная модель; здесь ничего не упрощается, только предлагается.
// Реплики в посте подчёркнуты пунктиром: тап → шторка с вариантами → выбранный встаёт в сообщение
// (и остаётся в истории, так что модель дальше тянется к этому голосу). Оригинал всегда можно вернуть.
// 0.2: варианты пишутся в тон сцены — режимы пульта Life (нежнятинка и др.), настроение, секс и близость, пожелание к ответу;
// манера: «в тон» / «вперемешку» / «без сиропа» (сбивает слащавость его способом).
// 0.3.1: реплики «микротекстом» (Life: — <whisper>Не здесь</whisper>, — шепнул он) — тоже с вариантами. Раньше закрывающий
// тег стоял между словами и запятой, и реплика в сыром тексте не находилась — Карбон её разбирал, а мы выкидывали.
// Теперь поиск сквозь теги (плашки — по-прежнему стена), а замена теги сохраняет: </whisper> — перед хвостовыми знаками.
// 0.4 (22.12): 1) записи не копятся — варианты живут у последних постов, у сыгранных вариантов ответа их нет (в её чате
// было 2 МБ, и они ехали на сервер с каждым сохранением); 2) модели — карточки и голоса только тех, кто есть в посте, а не
// всей группы; 3) пост дописали («⤓ продолжить» Life, обрыв связи) — разбирается только новая часть; 4) шапка GC со
// вложенными <div> вырезается целиком.

const MODULE = 'repliky';
const VERSION = '0.4.2';
const STORE_KEY = 'repliky';
const KEEP_POSTS = 40;   // у скольких последних ответов хранить варианты (у прошлых — только показанного свайпа)

const DEFAULTS = {
    enabled: true,
    auto: true,
    profile: '',
    effort: 'low',
    tokens: 6000,
    timeoutSec: 120,
    count: 3,
    ctxMsgs: 6,
    lorebook: 'Hedy Bucky Psyche',
    card: true,
    chars: {},
    aliases: '',
    note: '',
    mark: 'badge', // как отмечать реплики в посте: badge — значок в конце, line — пунктир, none — никак
    manner: 'mix', // tone — все в тон; mix — в тон и один «без сиропа»; dry — все «без сиропа»
    scene: true,   // тон сцены из Life: режимы пульта, настроение, секс и близость, пожелание к ответу
};

// манера вариантов
const MANNERS = [['tone', 'в тон'], ['mix', 'вперемешку'], ['dry', 'без сиропа']];
const TONE_RULE = 'в том же регистре, что оригинал и сцена: нежная реплика остаётся нежной (можно и нежнее), сладкая — сладкой, игривая — игривой, пошлая — пошлой, злая — злой. Мягкое не огрубляй, грубое не смягчай. Живость — от конкретики, его словечек и прозвищ, а не от грубости. Если в правилах голоса сказано, что чувства у него выходят грубовато, — здесь бери его мягкую сторону, она тоже в его голосе; грубоватая ласка — только если она уже есть в оригинале.';
const DRY_RULE = 'тот же смысл и то же чувство, но его способом сбить лишнее: где сироп и сюсюканье — подколка, ворчание, грубоватая ласка, мат любя; где пафос — буднично; где многословно — коротко. Чувство не пропадает и не холодеет — меняется только подача. Если сиропа нет — просто суше и короче.';
// как режимы пульта Life звучат в репликах (у Life тексты про прозу целиком, здесь — про то, как говорят)
const MODE_LINES = {
    tender: 'нежность на полную: ласковые прозвища (из карточки, из истории и новые на ходу), сюсюканье, глупые нежности, признания хоть пять раз подряд — можно и нужно; это его голос с ней, а не слабость',
    fire: 'под каждой репликой желание: флирт с зубами, подначки, голодное или пошлое — вслух и его словами; без жестокости и без слов-собственности',
    laugh: 'по-настоящему смешно: подколка, абсурд, сухой дедпан, ворчание, панчлайн в конце фразы; шутку не объяснять',
    fight: 'рублено: команды, мат, колкость сквозь зубы, одна фраза — одно дело; без речей посреди драки',
};
const MODE_NAMES = { tender: ['💗', 'Нежнятинка'], fire: ['🫦', 'Огонь'], laugh: ['😂', 'Ржака'], fight: ['⚔️', 'Боевка'] };
// пока персонажа не выключили в настройках — включены все карточки чата (кроме рассказчика)
const NARR = /рассказчик|narrator|мастер|game ?master|(^|[^a-z])gm([^a-z]|$)|мнемозина/i;
// как модель зовёт их по-русски — иначе её «кто говорит: Тони» не сходится с карточкой «Tony Stark»
const BUILTIN_ALIASES = [
    [/bucky/i, ['Баки', 'Бак', 'Джеймс', 'Барнс', 'Джимми']],
    [/tony|stark/i, ['Тони', 'Старк', 'Энтони']],
    [/natasha|romanoff/i, ['Наташа', 'Нат', 'Таша', 'Наталья', 'Романофф']],
    [/steve|rogers/i, ['Стив', 'Роджерс', 'Кэп']],
    [/yelena|belova/i, ['Елена', 'Лена', 'Белова']],
    [/sam wilson|^sam\b/i, ['Сэм', 'Уилсон']],
];

const ctx = () => SillyTavern.getContext();
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const cut = (t, n) => { t = String(t ?? ''); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
const cutMid = (t, n) => { t = String(t ?? ''); if (t.length <= n) return t; const h = Math.floor(n / 2); return `${t.slice(0, h).trimEnd()} […] ${t.slice(-h).trimStart()}`; };
function plural(n, one, few, many) {
    const a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b > 1 && b < 5) return few;
    return b === 1 ? one : many;
}

function toast(kind, msg, opts = {}) {
    try { window.toastr?.[kind]?.(msg, '🗨 Реплики', { timeOut: 3000, ...opts }); } catch { /* */ }
}

function settings() {
    const ext = ctx().extensionSettings;
    if (!ext[MODULE] || typeof ext[MODULE] !== 'object') ext[MODULE] = {};
    const s = ext[MODULE];
    for (const [k, v] of Object.entries(DEFAULTS)) if (s[k] === undefined) s[k] = JSON.parse(JSON.stringify(v));
    if (!s.chars || typeof s.chars !== 'object') s.chars = {};
    return s;
}
const save = () => { try { ctx().saveSettingsDebounced(); } catch { /* */ } };

// ───────────── чат, персонажи ─────────────

const chat = () => ctx().chat || [];
const chatId = () => { const c = ctx(); return String(c.chatId || c.getCurrentChatId?.() || ''); };

function lastAiIndex() {
    const a = chat();
    for (let i = a.length - 1; i >= 0; i--) if (a[i] && !a[i].is_user && !a[i].is_system) return i;
    return -1;
}

function eligible(m) {
    return !!m && !m.is_user && !m.is_system && m.extra?.type !== 'comment' && String(m.mes || '').length > 40;
}

function members() {
    const c = ctx();
    const chars = c.characters || [];
    if (c.groupId) {
        const g = (c.groups || []).find(x => String(x.id) === String(c.groupId));
        return (g?.members || []).map(av => chars.find(x => x.avatar === av)).filter(Boolean);
    }
    if (c.characterId !== undefined && chars[c.characterId]) return [chars[c.characterId]];
    return [];
}

function isOn(name) {
    const s = settings();
    return s.chars[name] !== undefined ? !!s.chars[name] : !NARR.test(name);
}

function parseAliases(text) {
    const out = {};
    for (const line of String(text || '').split('\n')) {
        const m = line.split('=');
        if (m.length < 2) continue;
        const card = m[0].trim();
        if (card) out[card] = m.slice(1).join('=').split(',').map(x => x.trim()).filter(Boolean);
    }
    return out;
}

function aliasesOf(name) {
    const ext = ctx().extensionSettings || {};
    const set = new Set([name, String(name).split(/\s+/)[0]]);
    for (const t of [ext.wardrobe?.aliases, ext.life?.aliases, settings().aliases]) (parseAliases(t)[name] || []).forEach(a => set.add(a));
    for (const [re, list] of BUILTIN_ALIASES) if (re.test(name)) list.forEach(a => set.add(a));
    return [...set].filter(Boolean);
}

function targets() {
    const user = ctx().name1 || '';
    const out = [];
    for (const ch of members()) {
        if (!ch.name || ch.name === user || NARR.test(ch.name) || !isOn(ch.name) || out.some(t => t.name === ch.name)) continue;
        out.push({ name: ch.name, card: ch, aliases: aliasesOf(ch.name) });
    }
    return out;
}

// ───────────── хранилище: в метаданных чата, ключ — время сообщения + свайп ─────────────

function store() {
    const md = ctx().chatMetadata;
    if (!md) return {};
    if (!md[STORE_KEY] || typeof md[STORE_KEY] !== 'object') md[STORE_KEY] = {};
    return md[STORE_KEY];
}
function keyOf(m, i) { return `${m?.send_date || `#${i}`}|${m?.swipe_id ?? 0}`; }
function recOf(i) { const m = chat()[i]; return m ? store()[keyOf(m, i)] || null : null; }
function saveMeta() { try { ctx().saveMetadataDebounced?.(); } catch { /* */ } }
/** Оставить записи последних KEEP_POSTS ответов (у самого последнего — всех его свайпов: их ещё листают). → сколько убрано */
function trimStore() {
    const st = store(), a = chat();
    if (a.length < 2) return 0;                      // чат ещё грузится — не судить
    const keep = new Set();
    let n = 0;
    for (let i = a.length - 1; i >= 0 && n < KEEP_POSTS; i--) {
        const m = a[i];
        if (!m || m.is_user || m.is_system) continue;
        n++;
        keep.add(keyOf(m, i));
        if (n === 1 && Array.isArray(m.swipe_info)) m.swipe_info.forEach((x, k) => keep.add(`${x?.send_date || `#${i}`}|${k}`));
    }
    let gone = 0;
    for (const k of Object.keys(st)) if (!keep.has(k)) { delete st[k]; gone++; }
    return gone;
}

// ───────────── текст ─────────────

const BLOCK_TAGS = 'think|thinking|details|art|diary|matrix|preg|compass|horae|horaeevent|hud|tracker|style|script|summary';

/** Плашки пресета <div data-gc…> целиком, со вложенными <div> (простой поиск обрывался на первом </div>, и в «прозу»
 *  попадали погода и подписи шапки). to(кусок) — чем заменить. */
function gcDivs(t, to) {
    const open = /<div\b[^>]*data-gc[^>]*>/gi;
    let out = '', last = 0, m;
    while ((m = open.exec(t))) {
        const re = /<(\/?)div\b[^>]*>/gi;
        re.lastIndex = m.index;
        let d = 0, x, end = -1;
        while ((x = re.exec(t))) { d += x[1] ? -1 : 1; if (!d) { end = re.lastIndex; break; } }
        if (end < 0) break;                          // не закрыта — не трогать, чтобы не съесть пост
        out += t.slice(last, m.index) + to(t.slice(m.index, end));
        last = open.lastIndex = end;
    }
    return out + t.slice(last);
}

/** Пост без плашек, тегов и картинок — проза остаётся символ в символ. */
function plain(mes) {
    let t = String(mes || '');
    t = t.replace(new RegExp(`<(${BLOCK_TAGS})\\b[\\s\\S]*?<\\/\\1>`, 'gi'), '\n');
    t = gcDivs(t, () => '\n');
    t = t.replace(/<!--[\s\S]*?-->/g, '');
    t = t.replace(/<img\b[^>]*>/gi, '');
    t = t.replace(/<[^>]+>/g, '');
    return t.replace(/\n{3,}/g, '\n\n').trim();
}

const cleanLine = (t) => String(t ?? '').replace(/^[\s—–\-«"„“]+/, '').replace(/[»"”\s]+$/, '').trim();
const mdStrip = (t) => String(t ?? '').replace(/\*\*|__|~~|[*_`]/g, '');
const normWs = (t) => String(t ?? '').replace(/[\s ]+/g, ' ').trim();
const escRe = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function nthIndex(hay, needle, n) {
    let pos = -1;
    for (let k = 0; k <= n; k++) { pos = hay.indexOf(needle, pos + 1); if (pos < 0) return -1; }
    return pos;
}
function countBefore(hay, needle, pos) {
    let c = 0, p = -1;
    while ((p = hay.indexOf(needle, p + 1)) >= 0 && p < pos) c++;
    return c;
}

/** 0.3.1: проза для поиска реплик — сквозь теги. s — текст без тегов (плашки, комментарии и картинки — стена \u0001,
 *  <br> — перевод строки), at[k] — где k-й символ s стоит в сыром тексте. */
function prose(mes) {
    const t = String(mes || '');
    const wall = (x) => '\u0001'.repeat(x.length);
    let r = t.replace(new RegExp(`<(${BLOCK_TAGS})\\b[\\s\\S]*?<\\/\\1>`, 'gi'), wall);
    r = gcDivs(r, wall);
    r = r.replace(/<!--[\s\S]*?-->/g, wall);
    r = r.replace(/<img\b[^>]*>/gi, wall);
    r = r.replace(/<br\b[^>]*>/gi, (x) => '\n' + '\u0000'.repeat(x.length - 1));
    r = r.replace(/<[^>]+>/g, (x) => '\u0000'.repeat(x.length));
    let str = '';
    const at = [];
    for (let k = 0; k < r.length; k++) { if (r[k] === '\u0000') continue; str += r[k]; at.push(k); }
    return { s: str, at };
}
/** Первый символ s, что стоит в сыром тексте не раньше raw. */
function rawToS(P, raw) {
    let lo = 0, hi = P.at.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (P.at[mid] < raw) lo = mid + 1; else hi = mid; }
    return lo;
}
/** Кусок s [k, k+n) в сыром тексте: от первого символа до последнего, теги внутри — его. */
function spanOf(P, k, n) {
    const pos = P.at[k];
    return { pos, len: P.at[k + n - 1] + 1 - pos, k };
}

/** Найти реплику: сначала точно, потом без учёта пробелов. from — в сыром тексте. → {pos, len, k, text} */
function locate(P, needle, from = 0) {
    if (!needle) return null;
    const f = rawToS(P, from);
    let k = P.s.indexOf(needle, f);
    if (k < 0 && f > 0) k = P.s.indexOf(needle);
    let n = needle.length;
    if (k < 0) {
        const re = new RegExp(escRe(normWs(needle)).replace(/ /g, '[\\s\\u00a0]+'), 'g');
        re.lastIndex = f;
        let m = re.exec(P.s);
        if (!m && f > 0) { re.lastIndex = 0; m = re.exec(P.s); }
        if (!m) return null;
        k = m.index;
        n = m[0].length;
    }
    return { ...spanOf(P, k, n), text: P.s.slice(k, k + n) };
}

/** Где реплика сейчас: по сохранённой позиции, по номеру вхождения, по первому вхождению. → {pos, len, k} | null */
function findItem(mes, it) {
    const P = prose(mes);
    if (!it?.cur) return null;
    if (Number.isInteger(it.pos)) {
        const k = rawToS(P, it.pos);
        if (P.at[k] === it.pos && P.s.substr(k, it.cur.length) === it.cur) return spanOf(P, k, it.cur.length);
    }
    let k = nthIndex(P.s, it.cur, it.occ || 0);
    if (k < 0) k = P.s.indexOf(it.cur);
    return k >= 0 ? spanOf(P, k, it.cur.length) : null;
}

/** 0.3.1: новый текст на место куска сырого текста — с его тегами. Одиночный закрывающий у конца («…вовремя</whisper>,»)
 *  встаёт перед хвостовыми знаками нового текста; прочие одиночные — на ту же долю текста, к началу слова; парные внутри
 *  (выделенное слово) уходят вместе со старыми словами — кроме шёпота/мысли Life, что тянется до конца реплики. */
const TAIL = /[\s.,!?…:;»"”'’)\]—–-]*$/;
const LIFE_TAGS = /^(whisper|thought|memory)$/;
function keepTags(rawSpan, next) {
    const tags = [];
    let text = '', last = 0, m;
    const re = /<[^>]+>/g;
    while ((m = re.exec(rawSpan))) { text += rawSpan.slice(last, m.index); tags.push({ tag: m[0], at: text.length }); last = m.index + m[0].length; }
    text += rawSpan.slice(last);
    if (!tags.length) return next;
    const nameOf = (t) => (t.match(/^<\/?\s*([a-z][\w-]*)/i) || [])[1]?.toLowerCase() || '';
    const closing = (t) => /^<\//.test(t);
    const lone = (t) => /\/>$/.test(t) || /^<(br|img|hr|wbr)\b/i.test(t);
    const mate = new Map();
    const stack = [];
    tags.forEach((x, k) => {
        if (lone(x.tag)) return;
        if (!closing(x.tag)) { stack.push(k); return; }
        for (let j = stack.length - 1; j >= 0; j--) if (nameOf(tags[stack[j]].tag) === nameOf(x.tag)) { mate.set(stack[j], k); mate.set(k, stack[j]); stack.splice(j, 1); break; }
    });
    const core = text.length - text.match(TAIL)[0].length;
    const coreN = next.length - next.match(TAIL)[0].length;
    // к началу ближайшего слова
    const snap = (p) => {
        p = Math.max(0, Math.min(coreN, p));
        const start = (q) => q <= 0 || (/[\s(«"„“—–-]/.test(next[q - 1]) && !/\s/.test(next[q] || ' '));
        for (let d = 0; d <= coreN; d++) { if (p - d >= 0 && start(p - d)) return p - d; if (p + d <= coreN && start(p + d)) return p + d; }
        return p;
    };
    const place = [];
    tags.forEach((x, k) => {
        if (mate.has(k)) {
            const o = mate.get(k);
            const close = k > o ? k : o;
            // пара внутри реплики (выделенное слово) — со старыми словами; шёпот/мысль Life до конца реплики — остаётся
            if (tags[close].at < core || !LIFE_TAGS.test(nameOf(x.tag))) return;
        }
        const at = x.at >= core ? coreN + Math.min(x.at - core, next.length - coreN) : snap(Math.round(x.at / Math.max(1, core) * coreN));
        place.push({ at, tag: x.tag, k });
    });
    place.sort((a, b) => a.at - b.at || a.k - b.k);
    let out = '', p = 0;
    for (const x of place) { out += next.slice(p, x.at) + x.tag; p = x.at; }
    return out + next.slice(p);
}

function properNames() {
    const set = new Set();
    const c = ctx();
    if (c.name1) set.add(c.name1.split(/\s+/)[0]);
    members().forEach(ch => aliasesOf(ch.name).forEach(a => set.add(a.split(/\s+/)[0])));
    for (const t of [c.extensionSettings?.wardrobe?.aliases, c.extensionSettings?.life?.aliases]) Object.entries(parseAliases(t)).forEach(([k, v]) => [k, ...v].forEach(a => set.add(a.split(/\s+/)[0])));
    return set;
}

/** Подогнать вариант под место: концовка (запятая перед словами автора) и регистр первой буквы. */
function fit(cur, alt) {
    let a = cleanLine(alt);
    if (!a) return a;
    const endCur = (cur.match(/[.,!?…:;]+$/) || [''])[0];
    const endAlt = (a.match(/[.,!?…:;]+$/) || [''])[0];
    if (endCur.endsWith(',')) {
        if (!/[?!…]$/.test(endAlt)) a = a.replace(/[.,:;]+$/, '') + ',';
    } else if (endCur) {
        if (endAlt.endsWith(',') || endAlt.endsWith(';')) a = a.replace(/[,;]+$/, '') + '.';
        else if (!endAlt) a += /[?!…]/.test(endCur) ? endCur.slice(-1) : '.';
    }
    const c0 = cur.charAt(0), a0 = a.charAt(0);
    const word = (a.match(/^[\p{L}-]+/u) || [''])[0];
    if (c0 && c0 === c0.toLowerCase() && c0 !== c0.toUpperCase() && a0 !== a0.toLowerCase() && !properNames().has(word)) a = a0.toLowerCase() + a.slice(1);
    else if (c0 && c0 !== c0.toLowerCase() && a0 && a0 === a0.toLowerCase() && a0 !== a0.toUpperCase()) a = a0.toUpperCase() + a.slice(1);
    return a;
}

// ───────────── что знает модель ─────────────

async function loadBook(name) {
    if (!name) return null;
    const c = ctx();
    try { if (typeof c.loadWorldInfo === 'function') return await c.loadWorldInfo(name); } catch { /* */ }
    try { const wi = await import('../../../world-info.js'); return await wi.loadWorldInfo(name); } catch (e) { console.warn('[Реплики] лорбук', e); }
    return null;
}

/** Записи со ★ (ядро, голос) этого персонажа: по фильтру карточки, иначе по имени в названии. */
function voiceEntries(book, t) {
    const list = Object.values(book?.entries || {}).filter(e => e && !e.disable && /★/.test(e.comment || ''));
    const out = [];
    for (const e of list) {
        const names = e.characterFilter?.names || [];
        const byFilter = names.length && !e.characterFilter?.isExclude && names.includes(t.name);
        const byName = !names.length && t.aliases.some(a => a.length > 2 && (e.comment || '').toLowerCase().includes(a.toLowerCase()));
        if (byFilter || byName) out.push(e);
    }
    // голос — последним, он важнее всего
    return out.sort((a, b) => (/голос/i.test(a.comment) ? 1 : 0) - (/голос/i.test(b.comment) ? 1 : 0)).map(e => String(e.content || '').trim()).filter(Boolean);
}

/**
 * Лорбук голосов, как его видно из этого чата («Священный таймлайн»): в эпохе не по умолчанию записи без разметки
 * (они про основную ролку — «Баки — ядро (конец 2024)») мимо, размеченные — по эпохе и дате, как у модели.
 * Тогда голос — из карточки этой эпохи. Без ядра и вне мира — книга как есть.
 */
async function eraBook(name) {
    const book = await loadBook(name);
    const ST = globalThis.SacredTimeline;
    if (!book || typeof ST?.visible !== 'function') return book;
    try {
        const x = ST.context?.();
        let list = Object.values(book.entries || {});
        if (x?.era?.id && x?.world?.defaultEra && String(x.era.id) !== String(x.world.defaultEra)) list = list.filter(e => e?.gc);
        list = await ST.visible(list, name);
        return { ...book, entries: Object.fromEntries(list.map((e, i) => [i, e])) };
    } catch (e) { console.warn('[Реплики] эпоха', e); return book; }
}

async function charsBlock(list) {
    const s = settings();
    const book = await eraBook(s.lorebook);
    return list.map(t => {
        const d = t.card.data || {};
        const bits = [`### ${t.name}${t.aliases.length > 1 ? ` (в тексте: ${t.aliases.filter(a => a !== t.name).join(', ')})` : ''}`];
        if (s.card) {
            const desc = String(t.card.description || d.description || '').trim();
            const pers = String(t.card.personality || d.personality || '').trim();
            if (desc) bits.push(`[Карточка]\n${cut(desc, 1800)}`);
            if (pers) bits.push(`[Личность]\n${cut(pers, 800)}`);
        }
        const v = book ? voiceEntries(book, t) : [];
        if (v.length) bits.push(`[Ядро и голос]\n${v.join('\n\n')}`);
        return bits.join('\n');
    }).join('\n\n');
}

function recentBlock(i, n) {
    const out = [];
    const a = chat();
    for (let k = i - 1; k >= 0 && out.length < n; k--) {
        const m = a[k];
        if (!m || m.is_system || m.extra?.type === 'comment') continue;
        const t = plain(m.mes);
        if (t) out.unshift(`${m.name || (m.is_user ? ctx().name1 : '?')}: ${cutMid(t, 1400)}`);
    }
    return out.join('\n\n');
}

// ───────────── сцена из Life и манера ─────────────

/** Сцена поста из Life: режимы пульта, тон, секс и близость, пожелание к ответу. Life старше 0.68.5 — хотя бы режимы. */
function sceneOf(i) {
    if (!settings().scene) return null;
    const L = globalThis.LifeBridge?.api;
    if (!L) return null;
    try { if (typeof L.scene === 'function') return L.scene(i) || null; } catch (e) { console.warn('[Реплики] сцена из Life', e); }
    try {
        const ids = L.chatMeta?.()?.modes?.on;
        const modes = (Array.isArray(ids) ? ids : []).filter(id => MODE_NAMES[id]).map(id => ({ id, emo: MODE_NAMES[id][0], label: MODE_NAMES[id][1] }));
        return { modes, label: modes.map(m => `${m.emo} ${m.label}`).join(' · ') };
    } catch { return null; }
}

/** Сцена словами — для модели вариантов. */
function sceneText(sc) {
    if (!sc) return '';
    const out = [];
    for (const m of Array.isArray(sc.modes) ? sc.modes : []) out.push(`- Режим «${m.label}» ${m.emo || ''} — включён игроком кнопкой и держится: ${MODE_LINES[m.id] || 'держи его тон'}.`);
    if (sc.mood?.label) out.push(`- Настроение сцены${sc.mood.manual ? ' (задано игроком)' : ''}: ${sc.mood.label.toLowerCase()}${sc.mood.text ? ` — ${sc.mood.text}` : ''}.`);
    if (sc.intim) out.push(`- Сейчас секс${sc.intim.tone?.label ? `, оттенок — ${sc.intim.tone.label.toLowerCase()}: ${sc.intim.tone.text || ''}` : ''}.`);
    else if (sc.after) out.push('- Секс только что закончился — «после»: тихо, тепло, забота, шутки вполголоса.');
    if (sc.bond) out.push(`- Эмоциональная близость: сцена держится на чувствах${sc.bond.tone?.label ? `, оттенок — ${sc.bond.tone.label.toLowerCase()}: ${sc.bond.tone.text || ''}` : ''}.`);
    // 0.3: Пульт мастера Life (0.80) — манера, жанр и тон сцены; варианты реплик звучат так же, как пост
    const pl = sc.pult;
    if (Array.isArray(pl?.styles) && pl.styles.length) out.push(`- Манера сцены (Пульт мастера, задала игрок): ${pl.styles.map(x => `${x.name} — ${x.short}${x.who ? ` (только для ${x.who})` : ''}`).join('; ')}. Варианты реплик — в этой манере: тот же словарь и ритм, что у поста.`);
    if (pl?.genre?.name) out.push(`- Жанр сцены: ${pl.genre.name}${pl.genre.phase ? `, фаза «${String(pl.genre.phase).toLowerCase()}»` : ''}.`);
    if (pl?.tone) out.push(`- Тон сцены по ползункам: ${pl.tone}.`);
    if (String(sc.wish || '').trim()) out.push(`- Пожелание игрока к этому ответу: «${cut(String(sc.wish).trim(), 200)}» — если оно про тон, держи его и в вариантах.`);
    return out.join('\n');
}

function mannerOf() { const m = settings().manner; return MANNERS.some(x => x[0] === m) ? m : 'mix'; }
const mannerLabel = (m = mannerOf()) => (MANNERS.find(x => x[0] === m) || MANNERS[1])[1];

/** Сколько вариантов какой манеры: tone — в тон, dry — без сиропа. */
function counts(manner, n) {
    if (manner === 'tone') return { tone: n, dry: 0 };
    if (manner === 'dry') return { tone: 0, dry: n };
    return { tone: Math.max(1, n - 1), dry: 1 };
}

const nv = (k) => `${k} ${plural(k, 'вариант', 'варианта', 'вариантов')}`;

function rules(list, sc, c, single = false) {
    const s = settings();
    const U = ctx().name1 || 'игрок';
    const names = list.map(t => t.aliases.join(' / ')).join('; ');
    const total = c.tone + c.dry;
    const scene = sceneText(sc);
    const manner = single
        ? `Манера этих вариантов — ${c.dry ? `«без сиропа»: ${DRY_RULE}` : `«в тон»: ${TONE_RULE}`}`
        : `Манера:\n${[
            c.tone ? `- alts — ${nv(c.tone)} «в тон»: ${TONE_RULE}` : '',
            c.dry ? `- dry — ${nv(c.dry)} «без сиропа»: ${DRY_RULE}` : '',
        ].filter(Boolean).join('\n')}`;
    return `Ты — сценарист реплик для ролевой истории на русском. Тебе дают готовый пост. Найди в нём прямую речь указанных персонажей и к каждой реплике придумай ${total} ${plural(total, 'свой вариант', 'своих варианта', 'своих вариантов')} — так, как этот человек мог бы сказать в этот момент.

Что искать:
- Только прямую речь этих персонажей: ${names}. Кто говорит — понимай по тексту (слова автора, обращения, смысл). Реплики других людей и игрока (${U}) не трогай. Мысли, внутренний голос, тексты сообщений и записок не трогай.
- orig — точная копия реплики из поста, символ в символ: без начального тире и без слов автора. Если реплика разорвана словами автора («— Ешь, — буркнул он. — Двоих кормишь.»), каждый кусок — отдельный пункт: «Ешь,» и «Двоих кормишь.».
- who — кто говорит: имя карточки ровно как в списке (${list.map(t => t.name).join(', ')}).
- Порядок — как в посте.

Какими быть вариантам:
- Это НЕ перефразирование. Каждый вариант — своя реплика, другими словами и с другого захода, но в том же месте сцены: делает то же самое (шутка остаётся шуткой, уход от ответа — уходом, признание — признанием, приказ — приказом) и обращена к тому же человеку. Так текст вокруг — реакции, ответы, слова автора — остаётся верным.
- Голос — строго по ядру и правилам голоса персонажа. Образцы фраз там только для того, чтобы услышать интонацию: не повторяй их и не перекраивай.
- Живо, в характере, с его словечками и юмором; мат — если он в его голосе и к месту. Без пафоса, красивостей и терапевтического языка.
- Варианты разные между собой по заходу: один короче, один с его словечком или прозвищем, один неожиданный, но всё равно его.
- Длина — примерно как у оригинала, можно короче. Если оригинал кончается запятой (дальше слова автора) — вариант тоже кончается запятой, вопросом или восклицанием. Если оригинал начинается со строчной — вариант тоже.
- Не повторяй его реплики из недавних сообщений.
- does — 2–6 слов: что реплика делает в сцене.

${manner}${scene ? `\n\nСЦЕНА СЕЙЧАС (так её ведёт Life; это же знала основная модель, когда писала пост — держи и ты):\n${scene}` : ''}${s.note?.trim() ? `\n\nДополнительно от игрока:\n${s.note.trim()}` : ''}`;
}

const slots = (k, word) => Array.from({ length: k }, (_, x) => `"${word} ${x + 1}"`).join(',');

function sysAll(list, sc, c) {
    const fields = [c.tone ? `"alts":[${slots(c.tone, 'в тон')}]` : '', c.dry ? `"dry":[${slots(c.dry, 'без сиропа')}]` : ''].filter(Boolean).join(',');
    return `${rules(list, sc, c)}

Ответ — только JSON, без пояснений и без markdown:
{"lines":[{"who":"имя","orig":"точный текст реплики","does":"что делает",${fields}}]}
Если реплик этих персонажей в посте нет — {"lines":[]}.`;
}

function sysOne(list, sc, c) {
    const n = c.tone + c.dry;
    return `${rules(list, sc, c, true)}

Сейчас нужна ОДНА реплика: дай ещё ${n} ${plural(n, 'новый вариант', 'новых варианта', 'новых вариантов')} в этой манере, не похожих на уже предложенные.
Ответ — только JSON: {"alts":[${slots(n, 'вариант')}]}`;
}

// ───────────── запрос к модели ─────────────

function profiles() { return ctx().extensionSettings?.connectionManager?.profiles || []; }
function pickProfile() {
    const s = settings();
    const list = profiles();
    let p = list.find(x => x.name === s.profile) || list.find(x => x.id === s.profile);
    if (!p && !s.profile) {
        p = list.find(x => /argon|аргон/i.test(x.name || '')) || list.find(x => /carbon|карбон/i.test(x.name || ''));
        if (p) { s.profile = p.name; save(); }
    }
    return p || null;
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
/** Почему не вышло — словами: таверна прячет причину внутрь ошибки, наружу идёт одно «API request failed». */
function whyOf(e) {
    try { const w = globalThis.LifeBridge?.api?.whyOf?.(e); if (w) return w; } catch { /* Life старая или её нет */ }
    const all = [];
    for (let x = e, k = 0; x && k < 6; x = x.cause, k++) { const t = String(x?.message ?? x ?? '').trim(); if (t) all.unshift(t); }
    const raw = all.find(t => !/^API request failed\.?$/i.test(t)) || '';
    return !raw ? 'провайдер отказал и не сказал почему' : /load failed|failed to fetch|network|connection/i.test(raw) ? 'связь прервалась' : /too many requests|rate.?limit|\b429\b/i.test(raw) ? 'слишком много запросов подряд' : /in[-_ ]?flight/i.test(raw) ? 'деньги на счёте заняты соседними запросами' : /payment required|insufficient|\b402\b|(?:available|more|add) credits|can only afford/i.test(raw) ? 'на счёте провайдера не хватает денег' : raw;
}
/** Само проходит через несколько секунд — стоит повторить. */
const SOON = /^(?:слишком много запросов|модель перегружена)/;
/** OpenRouter ещё немного держит деньги под дорогой ответ, который только что дописан, и варианты сразу за ним получали отказ (0.4.2). */
const HELD = /^деньги на счёте заняты/;
/** Сколько токенов дать на ответ. Варианты пишутся к каждой реплике, а в длинном посте их под сотню: на прежних 6000 ответ
 *  обрывался посреди JSON, и вариантов не было вовсе — у Астры ни разу (0.4.1). Это потолок, а не расход. */
function needTokens(part, n) {
    const talk = String(part).split('\n').filter(l => /^\s*[—–-]\s/.test(l)), w = talk.reduce((a, l) => a + l.split(/\s+/).length, 0);
    return Math.min(24000, Math.round((w * 3.5 * (n + 1) + talk.length * 190) * 0.45) + 1500);
}

async function ask(messages, tokens = 0) {
    const c = ctx();
    const s = settings();
    if (!c.ConnectionManagerRequestService?.sendRequest) throw new Error('в таверне нет Connection Manager');
    const p = pickProfile();
    if (!p) throw new Error('выбери профиль модели: Расширения → Реплики');
    const override = s.effort ? { reasoning_effort: s.effort } : {};
    const max = Math.max(Number(s.tokens) || 6000, tokens), wait = Math.max(Number(s.timeoutSec) || 120, Math.round(max / 60));
    for (let tries = 0; ; tries++) {
        const ac = typeof AbortController === 'function' ? new AbortController() : null;      // не дождались — модель дальше не пишет
        let timer = null;
        try {
            const r = await Promise.race([
                c.ConnectionManagerRequestService.sendRequest(p.id, messages, max, { stream: false, extractData: true, includePreset: false, includeInstruct: false, ...(ac ? { signal: ac.signal } : {}) }, override),
                new Promise((_, rej) => { timer = setTimeout(() => { rej(new Error('модель не ответила вовремя')); try { ac?.abort(); } catch { /* */ } }, wait * 1000); }),
            ]);
            const text = typeof r === 'string' ? r : (r?.content ?? r?.choices?.[0]?.message?.content ?? '');
            if (!String(text).trim()) throw new Error('пустой ответ (возможно, фильтр модели)');
            return String(text);
        } catch (e) {
            const why = whyOf(e), held = HELD.test(why);
            if (tries > (held ? 1 : 0) || !(held || SOON.test(why))) throw new Error(why, { cause: e });
            await sleep(held ? 15000 * (tries + 1) : 7000 + Math.random() * 6000);
        } finally { clearTimeout(timer); }
    }
}

/** Ответ оборвался посреди JSON (кончились токены): реплики, что дошли целиком, — берём. cut — список не дописан. */
function rescue(text) {
    const t = String(text), a = t.indexOf('[', Math.max(0, t.indexOf('"lines"')));
    if (t.indexOf('"lines"') < 0 || a < 0) return null;
    const lines = [];
    for (let k = a + 1, d = 0, from = -1, str = false; k < t.length; k++) {
        const ch = t[k];
        if (str) { if (ch === '\\') k++; else if (ch === '"') str = false; continue; }
        if (ch === '"') str = true;
        else if (ch === '{') { if (!d++) from = k; }
        else if (ch === '}') { if (--d === 0 && from >= 0) { try { lines.push(JSON.parse(t.slice(from, k + 1).replace(/,\s*([}\]])/g, '$1'))); } catch { /* кривая — мимо */ } from = -1; } }
        else if (ch === ']' && d <= 0) return { lines };
    }
    return lines.length ? { lines, cut: true } : null;
}
function parseJson(text) {
    const t = String(text).replace(/```(?:json)?/gi, '');
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a < 0 || b <= a) throw new Error(a >= 0 ? 'ответ оборвался на полуслове — прибавь токенов в настройках Реплик' : 'в ответе нет JSON');
    const x = t.slice(a, b + 1);
    try { return JSON.parse(x); } catch { /* */ }
    try { return JSON.parse(x.replace(/,\s*([}\]])/g, '$1').replace(/[“”]/g, '"')); } catch { /* */ }
    const r = rescue(t);
    if (r) return r;
    throw new Error('модель прислала не то, что просили');
}

// ───────────── генерация ─────────────

const busy = new Map(); // key → 'run' | 'err:…'

function postMentions(mes, list, author) {
    if (list.some(t => t.name === author)) return true;
    const low = String(mes).toLowerCase();
    return list.some(t => t.aliases.some(a => a.length > 2 && low.includes(a.toLowerCase())));
}

/** Кто из выбранных есть в этом посте: автор и названные — по прозвищам, по фамилии из карточки («Земо») и по словарю имён
 *  Life. Никого — все (лучше лишний, чем пропустить). */
function inPost(mes, list, author) {
    const text = plain(mes), low = text.toLowerCase();
    let seen = [];
    try { seen = globalThis.LifeFaces?.inText?.(text) || []; } catch { /* без Life */ }
    const got = list.filter(t => t.name === author
        || [...t.aliases, ...t.name.split(/\s+/)].some(a => a.length > 2 && low.includes(a.toLowerCase()))
        || (Array.isArray(seen) && seen.some(n => sameAs(n, t))));
    return got.length ? got : list;
}

/** Ответ ещё дописывает сервер (Веб-патч 1.1 — связь оборвалась): разбирать обрывок рано. */
const unfinished = () => { try { return !!globalThis.WebPatch?.pending?.(); } catch { return false; } };

async function run(i, { manual = false, tail = false, round = 1 } = {}) {
    const s = settings();
    if (!s.enabled && !manual) return;
    const m0 = chat()[i];
    if (!eligible(m0)) { if (manual) toast('info', 'В этом сообщении нечего разбирать'); return; }
    const key = keyOf(m0, i);
    if (busy.get(key) === 'run') return;
    const every = targets();
    if (!every.length) { if (manual) toast('info', 'Не выбран ни один персонаж: Расширения → Реплики'); return; }
    if (!manual && !postMentions(m0.mes, every, m0.name)) return;
    const list = inPost(m0.mes, every, m0.name);
    // пост дописали — старые реплики уже разобраны, нужна только новая часть (с хвостиком прежней — чтобы было видно, кто говорит)
    const old = tail ? recOf(i) : null;
    const body = plain(m0.mes);
    const part = old?.len ? body.slice(Math.max(0, old.len - 300)) : body;
    const cid = chatId();
    let left = false;                        // ответ упёрся в лимит — остаток поста следующим заходом
    busy.set(key, 'run');
    paintSoon(i, 0);
    try {
        const n = Math.max(1, Math.min(6, Number(s.count) || 3));
        const manner = mannerOf();
        const c = counts(manner, n);
        const sc = sceneOf(i);
        const user = `ПЕРСОНАЖИ (для них пишем реплики):\n${await charsBlock(list)}\n\nНЕДАВНЕЕ (контекст, не править):\n${recentBlock(i, Number(s.ctxMsgs) || 6) || '—'}\n\nПОСТ${old ? ' (его новая часть)' : ''} (ищи реплики здесь):\n${part}`;
        const raw = await ask([{ role: 'system', content: sysAll(list, sc, c) }, { role: 'user', content: user }], needTokens(part, n));
        if (chatId() !== cid) return;
        const json = parseJson(raw);
        const m = chat()[i];
        if (!m || keyOf(m, i) !== key) return;
        let items = validate(m.mes, json?.lines || [], c, list, old ? rawFrom(m.mes, old.len - 300) : 0);
        const was = old ? recOf(i)?.items || [] : [];
        if (was.length) items = [...was, ...items.filter(x => !was.some(y => (findItem(m.mes, y)?.pos ?? y.pos) === x.pos))].sort((a, b) => a.pos - b.pos);
        if (json?.cut && !items.length) throw new Error('ответ оборвался на полуслове — прибавь токенов в настройках Реплик');
        const all = plain(m.mes).length, end = json?.cut ? endOf(m.mes, items.at(-1)) : all;
        left = end < all - 200 && end > (old?.len || 0) && round < 4;
        store()[key] = { at: Date.now(), items, manner, scene: String(sc?.label || ''), len: end };
        trimStore();
        saveMeta();
        busy.delete(key);
        if (!items.length && manual) toast('info', 'Реплик выбранных персонажей в посте не нашлось');
    } catch (e) {
        console.warn('[Реплики]', e);
        if (round === 1) busy.set(key, `err:${e?.message || e}`);      // дальше первого захода варианты уже есть — остаток доберёт следующий раз
        if (manual) toast('warning', esc(e?.message || e));
    } finally {
        if (busy.get(key) === 'run') busy.delete(key);
        paintSoon(i, 0);
    }
    if (left && chatId() === cid && chat()[i] && keyOf(chat()[i], i) === key) await run(i, { manual, tail: true, round: round + 1 });
}
/** Докуда по прозе поста (в знаках) дошла эта реплика. */
function endOf(mes, it) { return it && Number.isInteger(it.pos) ? plain(String(mes).slice(0, it.pos + String(it.cur || '').length)).length : 0; }

/** Это ли персонаж t: по имени и прозвищам, а если стоит Life — и по его сверке имён (алиасы, «Тони» = «Tony»). */
function sameAs(who, t) {
    const w = String(who || '').trim().toLowerCase();
    if (!w || !t) return false;
    try { const L = globalThis.LifeBridge?.api; if (L?.sameName?.(who, t.name)) return true; } catch { /* */ }
    const first = w.split(/\s+/)[0];
    return t.aliases.some(a => { const x = a.toLowerCase(); return x === w || x.split(/\s+/)[0] === first || w.includes(x); });
}

function whoOk(who, list) {
    if (!String(who || '').trim() || !list?.length) return true;
    return list.some(t => sameAs(who, t));
}

/** Карточка, чья реплика: по подписи модели, иначе — по автору поста. */
function targetOf(who, list, author = '') {
    return list.find(t => sameAs(who, t)) || list.find(t => t.name === author) || null;
}

/** Варианты без пустых и повторов (seen — общий на реплику: в тон и без сиропа не дублируют друг друга). */
function takeAlts(arr, seen, max) {
    const out = [];
    for (const a of Array.isArray(arr) ? arr : []) {
        const v = cleanLine(a);
        const k = normWs(v).toLowerCase();
        if (!v || seen.has(k)) continue;
        seen.add(k);
        out.push(v);
        if (out.length >= max) break;
    }
    return out;
}

/** Место в сыром тексте, где у прозы начинается n-й знак (примерно: проза режет переводы строк). */
function rawFrom(mes, n) {
    const P = prose(mes);
    return n > 0 && P.at.length ? P.at[Math.min(P.at.length - 1, Math.max(0, n))] : 0;
}

function validate(mes, lines, c, list = null, from = 0) {
    const items = [];
    const taken = [];
    let cursor = from;
    const P = prose(mes);
    for (const ln of Array.isArray(lines) ? lines : []) {
        const orig = cleanLine(ln?.orig);
        if (!orig || orig.length < 2) continue;
        if (!whoOk(ln?.who, list)) continue;
        const hit = locate(P, orig, cursor);
        if (!hit) continue;
        const end = hit.pos + hit.len;
        if (taken.some(([a, b]) => hit.pos < b && end > a)) continue;
        const seen = new Set([normWs(hit.text).toLowerCase()]);
        // просили только «без сиропа», а модель сложила их в alts — это они и есть
        const dryIn = !c.tone && !Array.isArray(ln?.dry) ? ln?.alts : ln?.dry;
        const alts = c.tone ? takeAlts(ln?.alts, seen, c.tone + 3) : [];
        const dry = c.dry ? takeAlts(dryIn, seen, c.dry + 2) : [];
        if (!alts.length && !dry.length) continue;
        taken.push([hit.pos, end]);
        cursor = end;
        const owner = list ? targetOf(ln?.who, list) : null;
        items.push({ who: owner?.name || String(ln?.who || '').trim(), does: String(ln?.does || '').trim(), orig: hit.text, cur: hit.text, pos: hit.pos, occ: countBefore(P.s, hit.text, hit.k), alts, dry });
    }
    return items.sort((a, b) => a.pos - b.pos);
}

/** «↻ ещё» к одной реплике. kind: tone — в тон, dry — без сиропа. */
async function moreFor(i, idx, kind = 'tone') {
    const m = chat()[i];
    const rec = recOf(i);
    const it = rec?.items?.[idx];
    if (!m || !it) return;
    const list = targets();
    const t = targetOf(it.who, list, m.name) || list[0];
    if (!t) { toast('info', 'Не выбран ни один персонаж'); return; }
    const s = settings();
    const n = Math.max(1, Math.min(6, Number(s.count) || 3));
    const c = kind === 'dry' ? { tone: 0, dry: n } : { tone: n, dry: 0 };
    if (!Array.isArray(it.dry)) it.dry = [];
    const was = [...it.alts, ...it.dry];
    const user = `ПЕРСОНАЖ:\n${await charsBlock([t])}\n\nНЕДАВНЕЕ (контекст):\n${recentBlock(i, 3) || '—'}\n\nПОСТ:\n${plain(m.mes)}\n\nРЕПЛИКА: «${it.cur}»${it.cur !== it.orig ? ` (в оригинале было: «${it.orig}»)` : ''}${it.does ? `\nЧто делает: ${it.does}` : ''}\nУЖЕ ПРЕДЛАГАЛИ (не повторять):\n${was.map(a => `- ${a}`).join('\n') || '—'}`;
    const raw = await ask([{ role: 'system', content: sysOne([t], sceneOf(i), c) }, { role: 'user', content: user }]);
    const json = parseJson(raw);
    const seen = new Set([it.orig, it.cur, ...was].map(x => normWs(x).toLowerCase()));
    const got = takeAlts(json?.alts || json?.dry, seen, n + 3);
    const into = kind === 'dry' ? it.dry : it.alts;
    into.push(...got);
    if (into.length > 15) into.splice(0, into.length - 15);
    saveMeta();
    return got.length;
}

// ───────────── замена реплики ─────────────

async function apply(i, idx, text, { dom = null } = {}) {
    const c = ctx();
    const m = chat()[i];
    const rec = recOf(i);
    const it = rec?.items?.[idx];
    if (!m || !it) return false;
    const hit = findItem(m.mes, it);
    if (!hit) { toast('warning', 'Реплику в сообщении уже поправили руками — не нашла её'); return false; }
    const pos = hit.pos;
    const next = text === it.orig ? it.orig : fit(it.orig, text);
    if (!next || next === it.cur) return true;
    const oldMes = m.mes;
    // 0.3.1: теги внутри реплики (шёпот Life и т. п.) остаются на месте
    const repl = keepTags(oldMes.slice(pos, pos + hit.len), next);
    const delta = repl.length - hit.len;
    m.mes = oldMes.slice(0, pos) + repl + oldMes.slice(pos + hit.len);
    const sw = m.swipe_id ?? 0;
    if (Array.isArray(m.swipes) && m.swipes[sw] !== undefined) m.swipes[sw] = m.mes;
    // свой ключ хранилища не меняется (время + свайп), позиции остальных реплик сдвигаем
    for (const [k, o] of rec.items.entries()) {
        if (k === idx) continue;
        if (Number.isInteger(o.pos) && o.pos > pos) o.pos += delta;
    }
    const P = prose(m.mes);
    for (const [k, o] of rec.items.entries()) {
        if (k === idx || !Number.isInteger(o.pos)) continue;
        const ok = rawToS(P, o.pos);
        if (P.at[ok] === o.pos && P.s.substr(ok, o.cur.length) === o.cur) o.occ = countBefore(P.s, o.cur, ok);
    }
    it.cur = next;
    it.pos = pos;
    it.occ = countBefore(P.s, next, rawToS(P, pos));
    // Life держит свои записи по тексту сообщения — переносим
    try { globalThis.LifeBridge?.api?.rekeyMessage?.(i, oldMes); } catch { /* */ }
    saveMeta();
    try { await c.saveChat(); } catch (e) { console.warn('[Реплики] сохранение', e); }
    const span = dom || document.querySelector(`#chat .mes[mesid="${i}"] .rp-line[data-rp-i="${idx}"]`);
    // внутри реплики свои элементы (шёпот Life) — пусть таверна перерисует пост целиком, тогда они на месте
    if (span && span.isConnected && !span.dataset.loose && !span.querySelector('*')) {
        span.textContent = mdStrip(next);
        span.classList.toggle('changed', next !== it.orig);
        const badge = span.closest('.mes_text')?.querySelector(`.rp-badge[data-rp-i="${idx}"]`);
        badge?.classList.toggle('changed', next !== it.orig);
        span.classList.add('flash');
        setTimeout(() => span.classList.remove('flash'), 900);
    } else {
        try {
            const upd = c.updateMessageBlock || (await import('../../../../script.js')).updateMessageBlock;
            upd?.(i, m);
            await c.eventSource.emit(c.eventTypes.MESSAGE_UPDATED, i);
        } catch (e) { console.warn('[Реплики] перерисовка', e); }
        paintSoon(i, 300);
    }
    return true;
}

// ───────────── в чате: пунктир и плашка ─────────────

const SKIP_SEL = 'details, .gca, .gc-mx, .gc-diary, .gc-preg, .cmp, .rp-chip, .rp-badge, script, style, code, pre, [data-gc], .lf-detail, img';

const looseCh = (ch) => { const c = ch.toLowerCase(); return c === 'ё' ? 'е' : (/[\p{L}\p{N}]/u.test(c) ? c : ''); };
/** Только буквы и цифры, между словами один пробел: так сравниваются тексты, которые тема или регексы перекрасили по-своему. */
function loose(t) {
    let out = '';
    for (const ch of mdStrip(t)) { const c = looseCh(ch); if (c) out += c; else if (out && !out.endsWith(' ')) out += ' '; }
    return out.trim();
}

function textMap(root) {
    const nodes = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => (n.parentElement?.closest(SKIP_SEL) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    let n;
    while ((n = walker.nextNode())) nodes.push(n);
    let str = '', lstr = '';
    const map = [], lmap = [];
    let space = true;
    for (const node of nodes) {
        const t = node.nodeValue;
        for (let k = 0; k < t.length; k++) {
            const ch = t[k];
            if (/[\s ]/.test(ch)) { if (!space) { str += ' '; map.push([node, k]); space = true; } }
            else { str += ch; map.push([node, k]); space = false; }
            const c = looseCh(ch);
            if (c) { lstr += c; lmap.push([node, k, Math.max(0, str.length - 1)]); }
            else if (lstr && !lstr.endsWith(' ')) { lstr += ' '; lmap.push([node, k, Math.max(0, str.length - 1)]); }
        }
    }
    return { str, map, lstr, lmap };
}

/**
 * Где в тексте реплика: сначала как есть, не нашли — по одним буквам. tm — textMap поста, taken — уже найденные куски.
 * → { a, b: [узел, место] начала и последней буквы, s, end — в «точной» строке, loose } или null.
 */
function findIn(tm, needle, from, taken) {
    const { str, map, lstr, lmap } = tm;
    const free = (s, e) => !taken.some(t => s < t.end && e > t.s);
    const q = normWs(mdStrip(needle));
    if (q) {
        for (const start of [from, 0]) {
            let p = str.indexOf(q, start);
            while (p >= 0 && !free(p, p + q.length)) p = str.indexOf(q, p + 1);
            if (p >= 0) return { a: map[p], b: map[p + q.length - 1], s: p, end: p + q.length, loose: false };
        }
    }
    const lq = loose(needle);
    if (lq.length < 2) return null;
    const l0 = Math.max(0, lmap.findIndex(x => x[2] >= from));
    const okAt = (p) => (p === 0 || lstr[p - 1] === ' ') && (p + lq.length >= lstr.length || lstr[p + lq.length] === ' ') && free(lmap[p][2], lmap[p + lq.length - 1][2] + 1);
    for (const start of [l0, 0]) {
        let p = lstr.indexOf(lq, start);
        while (p >= 0 && !okAt(p)) p = lstr.indexOf(lq, p + 1);
        if (p >= 0) { const b = lmap[p + lq.length - 1]; return { a: lmap[p], b, s: lmap[p][2], end: b[2] + 1, loose: true }; }
    }
    return null;
}
/** Обернуть найденное пунктиром. */
function wrap(r, attrs) {
    const range = document.createRange();
    range.setStart(r.a[0], r.a[1]);
    range.setEnd(r.b[0], r.b[1] + 1);
    const span = document.createElement('span');
    span.className = 'rp-line';
    for (const [k, v] of Object.entries(attrs)) span.setAttribute(k, v);
    if (r.loose) span.dataset.loose = '1';
    try { span.appendChild(range.extractContents()); range.insertNode(span); } catch (e) { console.warn('[Реплики] обёртка', e); }
}

const BADGE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8h12l-3.5-3.5M18 16H6l3.5 3.5"/></svg>';

function markMode() { const m = settings().mark; return m === 'line' || m === 'none' ? m : 'badge'; }

function unwrapAll(root) {
    root.querySelectorAll('.rp-badge').forEach(b => b.remove());
    root.querySelectorAll('.rp-line').forEach(sp => { sp.replaceWith(...sp.childNodes); });
    root.normalize();
}

function chipHtml(i) {
    const m = chat()[i];
    if (!m) return '';
    const key = keyOf(m, i);
    const st = busy.get(key);
    const rec = recOf(i);
    if (st === 'run') { const pn = settings().profile || ''; return `<span class="rp-spin"></span>${/carbon|карбон/i.test(pn) ? 'Карбон пишет' : /argon|аргон/i.test(pn) ? 'Аргон пишет' : 'Пишу'} варианты реплик…`; }
    if (st?.startsWith('err:')) return `<span>⚠ Варианты не вышли: ${esc(cut(st.slice(4).replace(/\s*\([^()]*\)$/, ''), 80))}</span> <b>↻ ещё раз</b>`;
    if (rec?.items?.length) {
        const marked = document.querySelectorAll(`#chat .mes[mesid="${i}"] .mes_text .rp-line`).length;
        return `🗨 Варианты реплик · ${rec.items.length}${marked < rec.items.length ? ` <small>(в тексте отмечено ${marked})</small>` : ''}`;
    }
    if (rec) return '🗨 Реплик для вариантов не нашлось · <b>↻</b>';
    return '🗨 Варианты реплик';
}

function paint(i) {
    const s = settings();
    const mesEl = document.querySelector(`#chat .mes[mesid="${i}"]`);
    const text = mesEl?.querySelector('.mes_text');
    if (!text) return;
    const m = chat()[i];
    const on = s.enabled && eligible(m);
    const rec = on ? recOf(i) : null;
    const key = m ? keyOf(m, i) : '';
    // пунктир
    const items = rec?.items || [];
    const have = [...text.querySelectorAll('.rp-line')];
    const want = painted.get(i);
    const mode = markMode();
    // та же запись, что в прошлый раз (после «разобрать заново» запись новая — тогда значки ставятся заново)
    const sameRec = want?.key === key && want.at === (rec?.at || 0) && want.items === items.length;
    const ok = (!want || want.mark === mode)
        && have.length === (sameRec ? want.n : items.length)
        && (mode !== 'badge' || text.querySelectorAll('.rp-badge').length === have.length)
        && have.every(sp => sp.dataset.rpKey === key && loose(sp.textContent) === loose(items[Number(sp.dataset.rpI)]?.cur || ''));
    if (!ok) {
        unwrapAll(text);
        // 0.4: карта текста — одна на пост (раньше строилась заново на каждую реплику): сперва найти все, потом обернуть
        // с конца — места впереди от этого не съезжают
        const tm = items.length ? textMap(text) : null;
        const hits = [];
        let from = 0;
        items.forEach((it, idx) => {
            const r = findItem(m.mes, it) ? findIn(tm, it.cur, from, hits) : null;
            if (r) { hits.push({ ...r, idx }); from = r.end; }
        });
        hits.sort((x, y) => y.s - x.s).forEach(h => wrap(h, { 'data-rp-key': key, 'data-rp-i': String(h.idx) }));
        text.querySelectorAll('.rp-line').forEach(sp => {
            const it = items[Number(sp.dataset.rpI)];
            if (!it) return;
            sp.classList.toggle('changed', it.cur !== it.orig);
            if (mode === 'badge') {
                const b = document.createElement('span');
                b.className = `rp-badge${it.cur !== it.orig ? ' changed' : ''}`;
                b.dataset.rpI = sp.dataset.rpI;
                b.setAttribute('role', 'button');
                b.title = 'Варианты реплики';
                b.innerHTML = BADGE_SVG;
                // значок — после закрывающих кавычек и знаков, а не внутри «…»
                let anchor = sp;
                const nx = sp.nextSibling;
                const tail = nx?.nodeType === 3 ? (nx.nodeValue.match(/^[»"”’'.,!?…:;)\]]+/) || [''])[0] : '';
                if (tail) { if (tail.length < nx.nodeValue.length) nx.splitText(tail.length); anchor = nx; }
                anchor.after(b);
            }
        });
        painted.set(i, { key, n: text.querySelectorAll('.rp-line').length, mark: mode, at: rec?.at || 0, items: items.length });
    }
    // плашка: у последнего поста всегда, у старых — только если есть варианты или идёт работа
    const block = text.parentElement;
    let chip = block?.querySelector(':scope > .rp-chip');
    const showChip = on && (i === lastAiIndex() || rec?.items?.length || busy.has(key));
    if (!showChip) { chip?.remove(); return; }
    if (!chip) {
        chip = document.createElement('div');
        chip.className = 'rp-chip';
        text.after(chip);
    }
    chip.dataset.mes = String(i);
    chip.classList.toggle('busy', busy.get(key) === 'run');
    chip.classList.toggle('err', !!busy.get(key)?.startsWith('err:'));
    const html = chipHtml(i);
    if (chip.innerHTML !== html) chip.innerHTML = html;
}

const paintTimers = new Map();
const painted = new Map(); // i → { key, n } — сколько реплик удалось подчеркнуть в прошлый раз
function paintSoon(i, ms = 250) {
    clearTimeout(paintTimers.get(i));
    paintTimers.set(i, setTimeout(() => { paintTimers.delete(i); try { paint(i); } catch (e) { console.warn('[Реплики] отрисовка', e); } }, ms));
}
function paintAll() {
    document.querySelectorAll('#chat .mes[mesid]').forEach(el => { const i = Number(el.getAttribute('mesid')); if (Number.isFinite(i)) paintSoon(i, 50); });
}

// чужие скрипты (артефакты, компас, дневник) пересобирают текст сообщения — пунктир возвращаем
let observer = null;
function watchChat() {
    const host = document.getElementById('chat');
    if (!host || observer) return !!host;
    observer = new MutationObserver((muts) => {
        const ids = new Set();
        for (const mu of muts) {
            const el = mu.target?.nodeType === 1 ? mu.target : mu.target?.parentElement;
            if (!el || el.closest?.('.rp-chip') || el.closest?.('.rp-line') || el.closest?.('.rp-badge')) continue;
            const mes = el.closest?.('.mes[mesid]');
            if (mes) ids.add(Number(mes.getAttribute('mesid')));
        }
        for (const i of ids) {
            const rec = recOf(i);
            if (!rec?.items?.length) continue;
            const t = document.querySelector(`#chat .mes[mesid="${i}"] .mes_text`);
            const was = painted.get(i)?.n ?? rec.items.length;
            if (t && t.querySelectorAll('.rp-line').length < was) paintSoon(i, 400);
        }
    });
    observer.observe(host, { childList: true, subtree: true });
    return true;
}

// ───────────── шторка ─────────────

let sheet = null; // { i, idx|null }
let sheetAt = 0;  // когда открыли: «призрачный» второй клик iOS после тапа не должен её закрыть или выбрать вариант

function closeSheet() {
    sheet = null;
    const h = document.getElementById('rp-sheet');
    if (!h) return;
    h.id = 'rp-sheet-closing';
    h.classList.remove('on');
    setTimeout(() => { try { h.close?.(); } catch { /* */ } h.remove(); }, 220);
}

const bare = (t) => normWs(mdStrip(t)).replace(/[.,!?…:;]+$/, '').toLowerCase();

function optionHtml(it, idx, text, label = '', cls = '') {
    const cur = bare(it.cur) === bare(text);
    const shown = text === it.orig ? text : fit(it.orig, text);
    return `<button class="rp-opt${cur ? ' cur' : ''}${cls ? ` ${cls}` : ''}" data-rp="pick" data-i="${idx}" data-t="${esc(text)}">${label ? `<small>${esc(label)}</small>` : ''}<span>${esc(mdStrip(shown))}</span>${cur ? '<em>✓</em>' : ''}</button>`;
}

function lineHtml(it, idx, full) {
    const dry = Array.isArray(it.dry) ? it.dry : [];
    const opts = [
        it.cur !== it.orig ? optionHtml(it, idx, it.orig, 'оригинал') : '',
        ...it.alts.map(a => optionHtml(it, idx, a)),
        ...dry.map(a => optionHtml(it, idx, a, 'без сиропа', 'dry')),
    ].join('');
    return `<div class="rp-line-card${full ? ' full' : ''}">
        <div class="rp-line-head"><b>${esc(it.who || 'Реплика')}</b>${it.does ? `<span>${esc(it.does)}</span>` : ''}</div>
        <div class="rp-now">«${esc(mdStrip(it.cur))}»${it.cur !== it.orig ? '<i>изменена</i>' : ''}</div>
        <div class="rp-opts">${opts}</div>
        <div class="rp-more-row">
            <button class="rp-more" data-rp="more" data-k="tone" data-i="${idx}">↻ ещё в тон</button>
            <button class="rp-more dry" data-rp="more" data-k="dry" data-i="${idx}">↻ ещё без сиропа</button>
        </div>
    </div>`;
}

/** Манера и модель — прямо в шторке, чтобы не лезть в «Расширения» с айфона. */
function ctlHtml() {
    const s = settings();
    const profs = profiles();
    pickProfile();
    return `<div class="rp-ctl">
        <div class="rp-ctl-row"><span>Манера</span><div class="rp-pills">${MANNERS.map(([v, l]) => `<button class="rp-pill${v === mannerOf() ? ' on' : ''}" data-rp="manner" data-v="${v}">${esc(l)}</button>`).join('')}</div></div>
        <div class="rp-ctl-row"><span>Модель</span><select class="rp-model" data-rp-model="1"><option value="">— выбери —</option>${profs.map(p => `<option value="${esc(p.name)}" ${p.name === s.profile ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
        <div class="rp-ctl-hint">Новая манера и модель — для следующих постов и «↻ ещё»; этот пост переделает «↻ Разобрать заново».</div>
    </div>`;
}

function renderSheet() {
    if (!sheet) return;
    const rec = recOf(sheet.i);
    if (!rec?.items?.length) { closeSheet(); return; }
    let h = document.getElementById('rp-sheet');
    if (!h) {
        // <dialog> через showModal() — верхний слой браузера: его не перекроет ни тема, ни другое расширение
        h = document.createElement('dialog');
        h.id = 'rp-sheet';
        h.className = 'rp-sheet';
        h.innerHTML = '<div class="rp-back" data-rp="close"></div><div class="rp-panel"><div class="rp-grab"></div><div class="rp-body"></div></div>';
        document.body.appendChild(h);
        h.addEventListener('click', onSheetClick);
        h.addEventListener('change', onSheetChange);
        h.addEventListener('cancel', (e) => { e.preventDefault(); closeSheet(); });
        let y0 = null;
        const grab = h.querySelector('.rp-grab');
        grab.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true });
        grab.addEventListener('touchend', e => { if (y0 !== null && e.changedTouches[0].clientY - y0 > 60) closeSheet(); y0 = null; }, { passive: true });
        try { h.showModal(); } catch { h.setAttribute('open', ''); }
        requestAnimationFrame(() => requestAnimationFrame(() => h.classList.add('on')));
    }
    const one = Number.isInteger(sheet.idx) && rec.items[sheet.idx];
    const body = h.querySelector('.rp-body');
    const top = body.scrollTop;
    body.innerHTML = one
        ? `${lineHtml(rec.items[sheet.idx], sheet.idx, true)}
           <div class="rp-foot">${rec.items.length > 1 ? `<button class="rp-link" data-rp="all">Все реплики поста · ${rec.items.length}</button>` : ''}<button class="rp-link" data-rp="close">Закрыть</button></div>`
        : `<div class="rp-title">Реплики поста</div>${rec.scene || rec.manner ? `<div class="rp-scene">${[rec.manner ? mannerLabel(rec.manner) : '', esc(rec.scene || '')].filter(Boolean).join(' · ')}</div>` : ''}${rec.items.map((it, k) => lineHtml(it, k, false)).join('')}
           ${ctlHtml()}
           <div class="rp-foot"><button class="rp-link" data-rp="regen">↻ Разобрать пост заново</button><button class="rp-link" data-rp="close">Закрыть</button></div>`;
    body.scrollTop = top;
}

function openSheet(i, idx = null) {
    sheetAt = Date.now();
    sheet = { i, idx };
    renderSheet();
}

async function onSheetClick(ev) {
    const el = ev.target.closest('[data-rp]');
    if (!el || !sheet) return;
    if (Date.now() - sheetAt < 450) return; // призрачный клик от того же тапа
    const act = el.dataset.rp;
    const i = sheet.i;
    if (act === 'close') return closeSheet();
    if (act === 'all') { sheet.idx = null; return renderSheet(); }
    if (act === 'pick') {
        const ok = await apply(i, Number(el.dataset.i), el.dataset.t);
        if (ok && Number.isInteger(sheet?.idx)) { setTimeout(closeSheet, 160); return; }
        return renderSheet();
    }
    if (act === 'more') {
        if (el.classList.contains('busy')) return;
        el.classList.add('busy');
        el.textContent = 'Думаю…';
        try {
            const n = await moreFor(i, Number(el.dataset.i), el.dataset.k === 'dry' ? 'dry' : 'tone');
            if (!n) toast('info', 'Новых вариантов не придумалось');
        } catch (e) { toast('warning', esc(e?.message || e)); }
        return renderSheet();
    }
    if (act === 'manner') {
        const v = el.dataset.v;
        if (!MANNERS.some(x => x[0] === v)) return;
        settings().manner = v;
        save();
        renderSettings();
        return renderSheet();
    }
    if (act === 'regen') {
        closeSheet();
        const m = chat()[i];
        if (m) { delete store()[keyOf(m, i)]; saveMeta(); }
        await run(i, { manual: true });
    }
}

function onSheetChange(ev) {
    const el = ev.target;
    if (!el?.dataset?.rpModel) return;
    settings().profile = el.value;
    save();
    renderSettings();
    toast('info', el.value ? `Модель: ${esc(el.value)}` : 'Модель не выбрана');
}

function onChatClick(ev) {
    const badge = ev.target.closest?.('#chat .rp-badge');
    const line = badge || (markMode() === 'line' ? ev.target.closest?.('#chat .rp-line') : null);
    if (line) {
        const mes = line.closest('.mes[mesid]');
        const sel = window.getSelection?.();
        if (sel && String(sel).length > 0) return; // выделяют текст — не мешаем
        ev.preventDefault();
        ev.stopPropagation();
        openSheet(Number(mes.getAttribute('mesid')), Number(line.dataset.rpI));
        return;
    }
    const chip = ev.target.closest?.('#chat .rp-chip');
    if (chip) {
        ev.preventDefault();
        ev.stopPropagation();
        const i = Number(chip.dataset.mes);
        const m = chat()[i];
        if (!m) return;
        const key = keyOf(m, i);
        if (busy.get(key) === 'run') return;
        // этот ответ сейчас переписывается свайпом: под его номером пока старый текст — разбирать нечего (0.4.2)
        if (document.body.dataset.swiping === 'true' && i === lastAiIndex()) { toast('info', 'Ответ ещё пишется — допишет, и варианты будут к новому'); return; }
        const rec = recOf(i);
        if (rec?.items?.length) return openSheet(i, null);
        busy.delete(key);
        if (rec) { delete store()[key]; saveMeta(); }
        run(i, { manual: true });
    }
}

// ───────────── настройки ─────────────

async function worldNames() {
    const c = ctx();
    if (Array.isArray(c.worldNames)) return c.worldNames;
    try { const wi = await import('../../../world-info.js'); return wi.world_names || []; } catch { return []; }
}

async function renderSettings() {
    const host = document.getElementById('extensions_settings2');
    if (!host) return;
    const s = settings();
    let box = document.getElementById('rp_settings');
    const open = box?.querySelector('.inline-drawer-content')?.style.display === 'block';
    const profs = profiles();
    pickProfile();
    const books = await worldNames();
    const mem = members().filter(ch => ch.name !== ctx().name1);
    const html = `
      <div class="inline-drawer">
        <div class="inline-drawer-toggle inline-drawer-header"><b>🗨 Реплики</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div>
        <div class="inline-drawer-content"${open ? ' style="display:block"' : ''}>
          <label class="checkbox_label"><input type="checkbox" data-rp-set="enabled" ${s.enabled ? 'checked' : ''}> Включено</label>
          <label class="checkbox_label"><input type="checkbox" data-rp-set="auto" ${s.auto ? 'checked' : ''}> Сами после каждого поста (иначе — тап по «🗨» под постом)</label>
          <label>Модель (профиль подключения)</label>
          <select class="text_pole" data-rp-set="profile"><option value="">— выбери —</option>${profs.map(p => `<option value="${esc(p.name)}" ${p.name === s.profile ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
          <div class="flex-container">
            <div class="flex1"><label>Вариантов на реплику</label><input class="text_pole" type="number" min="1" max="6" data-rp-set="count" value="${esc(s.count)}"></div>
            <div class="flex1"><label>Сообщений контекста</label><input class="text_pole" type="number" min="0" max="20" data-rp-set="ctxMsgs" value="${esc(s.ctxMsgs)}"></div>
          </div>
          <label>Манера вариантов</label>
          <select class="text_pole" data-rp-set="manner">${MANNERS.map(([v, l]) => `<option value="${v}" ${v === mannerOf() ? 'selected' : ''}>${l} — ${{ tone: 'нежное нежным, грубое грубым', mix: 'в тон и один без сиропа', dry: 'сбивать слащавость его способом' }[v]}</option>`).join('')}</select>
          <label class="checkbox_label"><input type="checkbox" data-rp-set="scene" ${s.scene ? 'checked' : ''}> Тон сцены из Life: режимы пульта (💗 нежнятинка и др.), настроение, секс и близость, пожелание к ответу</label>
          <label>Персонажи, чьи реплики переписываем ${mem.length ? '' : '<small>(откроется список в групповом чате)</small>'}</label>
          <div class="rp-set-chars">${mem.map(ch => `<label class="checkbox_label"><input type="checkbox" data-rp-char="${esc(ch.name)}" ${isOn(ch.name) ? 'checked' : ''}> ${esc(ch.name)}</label>`).join('') || '<small>—</small>'}</div>
          <label>Лорбук голосов <small>(берутся записи со ★ этого персонажа: ядро и голос)</small></label>
          <select class="text_pole" data-rp-set="lorebook"><option value="">— без лорбука —</option>${books.map(b => `<option value="${esc(b)}" ${b === s.lorebook ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>
          <label>Как отмечать реплики в посте</label>
          <select class="text_pole" data-rp-set="mark">${[['badge', 'значок ⇄ в конце реплики'], ['line', 'пунктир под репликой'], ['none', 'никак — только плашка под постом']].map(([v, t]) => `<option value="${v}" ${v === markMode() ? 'selected' : ''}>${t}</option>`).join('')}</select>
          <label class="checkbox_label"><input type="checkbox" data-rp-set="card" ${s.card ? 'checked' : ''}> Карточка персонажа (описание, личность) — модели</label>
          <label>Как зовут персонажей в тексте <small>(Имя карточки = прозвища; из Life и Гардероба уже учтены)</small></label>
          <textarea class="text_pole" rows="2" data-rp-set="aliases" placeholder="Bucky Barnes = Баки, Джеймс">${esc(s.aliases)}</textarea>
          <label>Свои указания модели</label>
          <textarea class="text_pole" rows="2" data-rp-set="note" placeholder="например: больше сленга сороковых">${esc(s.note)}</textarea>
          <div class="flex-container">
            <div class="flex1"><label>Размышления</label><select class="text_pole" data-rp-set="effort">${['', 'low', 'medium', 'high'].map(v => `<option value="${v}" ${v === s.effort ? 'selected' : ''}>${v || 'не трогать'}</option>`).join('')}</select></div>
            <div class="flex1"><label>Токены</label><input class="text_pole" type="number" min="1000" max="32000" step="500" data-rp-set="tokens" value="${esc(s.tokens)}"></div>
            <div class="flex1"><label>Ждать, сек</label><input class="text_pole" type="number" min="20" max="600" data-rp-set="timeoutSec" value="${esc(s.timeoutSec)}"></div>
          </div>
          <div class="flex-container"><div class="menu_button" data-rp-btn="last">🗨 Варианты для последнего поста</div></div>
          <small>Тап по значку ⇄ после реплики — её варианты; «🗨» под постом — все реплики. Команда <code>/repliky</code> (номер сообщения — для старого поста, <code>on</code>/<code>off</code>). Реплики v${VERSION}</small>
        </div>
      </div>`;
    if (!box) {
        box = document.createElement('div');
        box.id = 'rp_settings';
        host.appendChild(box);
        box.addEventListener('change', onSettingsChange);
        box.addEventListener('click', (ev) => { if (ev.target.closest('[data-rp-btn="last"]')) { const i = lastAiIndex(); if (i >= 0) run(i, { manual: true }); } });
    }
    box.innerHTML = html;
}

function onSettingsChange(ev) {
    const el = ev.target;
    const s = settings();
    if (el.dataset.rpChar) { s.chars[el.dataset.rpChar] = el.checked; save(); return; }
    const k = el.dataset.rpSet;
    if (!k) return;
    if (el.type === 'checkbox') s[k] = el.checked;
    else if (el.type === 'number') s[k] = Number(el.value) || DEFAULTS[k];
    else s[k] = el.value;
    save();
    if (k === 'enabled' || k === 'mark') { syncMarkClass(); paintAll(); }
}

function syncMarkClass() { document.body.dataset.rpMark = markMode(); }

// ───────────── команда ─────────────

function registerSlash() {
    try {
        const { SlashCommandParser, SlashCommand, SlashCommandArgument, ARGUMENT_TYPE } = ctx();
        SlashCommandParser.addCommandObject(SlashCommand.fromProps({
            name: 'repliky',
            callback: async (_a, v) => {
                const arg = String(v ?? '').trim();
                const s = settings();
                if (arg === 'on' || arg === 'off') { s.enabled = arg === 'on'; save(); paintAll(); renderSettings(); toast('info', s.enabled ? 'Включены' : 'Выключены'); return ''; }
                const i = arg ? Number(arg) : lastAiIndex();
                if (Number.isFinite(i) && i >= 0) await run(i, { manual: true });
                return '';
            },
            unnamedArgumentList: [SlashCommandArgument.fromProps({ description: 'номер сообщения | on | off', typeList: [ARGUMENT_TYPE.STRING], isRequired: false })],
            helpString: 'Реплики: варианты реплик персонажей для поста (по умолчанию — последнего).',
        }));
    } catch (e) { console.warn('[Реплики] команда', e); }
}

// ───────────── старт ─────────────

jQuery(async () => {
    settings();
    syncMarkClass();
    await renderSettings();
    registerSlash();
    document.addEventListener('click', onChatClick, true);
    if (!watchChat()) { let t = 0; const iv = setInterval(() => { if (watchChat() || ++t > 40) clearInterval(iv); }, 500); }
    const { eventSource, eventTypes: E } = ctx();
    const onAi = (id, type) => {
        const i = Number(id);
        if (!Number.isFinite(i)) return;
        paintSoon(i, 1200);
        paintSoon(i, 3500);
        const s = settings();
        if (!s.enabled || !s.auto || type === 'impersonate' || i !== lastAiIndex()) return;
        const m = chat()[i];
        if (!eligible(m) || recOf(i) || busy.has(keyOf(m, i)) || unfinished()) return;
        setTimeout(() => { if (chat()[i] === m && i === lastAiIndex() && !recOf(i)) run(i); }, 1500);
    };
    // пост стал заметно длиннее, чем при разборе (дописали) — разобрать новую часть; правки фраз сюда не попадают
    let growTimer = null;
    const grown = (id) => {
        const i = Number(id), s = settings();
        clearTimeout(growTimer);
        if (!Number.isFinite(i) || !s.enabled || !s.auto) return;
        const m = chat()[i];
        growTimer = setTimeout(() => {
            if (chat()[i] !== m || i !== lastAiIndex() || !eligible(m) || unfinished() || busy.get(keyOf(m, i)) === 'run') return;
            const rec = recOf(i);
            if (rec?.len && plain(m.mes).length > rec.len + 500) run(i, { tail: true });
        }, 4000);
    };
    if (E.CHARACTER_MESSAGE_RENDERED) eventSource.on(E.CHARACTER_MESSAGE_RENDERED, onAi);
    else if (E.MESSAGE_RECEIVED) eventSource.on(E.MESSAGE_RECEIVED, onAi);
    for (const ev of [E.MESSAGE_SWIPED, E.MESSAGE_EDITED, E.MESSAGE_UPDATED]) if (ev) eventSource.on(ev, (id) => { const i = Number(id); if (Number.isFinite(i)) { paintSoon(i, 500); paintSoon(i, 1500); } });
    for (const ev of [E.CHARACTER_MESSAGE_RENDERED, E.MESSAGE_UPDATED]) if (ev) eventSource.on(ev, grown);
    for (const ev of [E.MESSAGE_DELETED, E.MORE_MESSAGES_LOADED, E.USER_MESSAGE_RENDERED]) if (ev) eventSource.on(ev, () => setTimeout(paintAll, 400));
    if (E.CHAT_CHANGED) eventSource.on(E.CHAT_CHANGED, () => {
        closeSheet(); busy.clear(); painted.clear(); renderSettings(); setTimeout(paintAll, 700);
        try { if (trimStore()) console.log('[Реплики] убраны варианты давно сыгранных постов'); } catch (e) { console.warn('[Реплики] чистка', e); }   // запишется со следующим сохранением чата
    });
    if (E.APP_READY) eventSource.on(E.APP_READY, () => { watchChat(); renderSettings(); paintAll(); });
    setTimeout(paintAll, 1500);
    console.log(`[Реплики] загружены ${VERSION}`);
});
