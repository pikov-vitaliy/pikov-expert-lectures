/* Поиск по материалам главной. К странице не обращается: сборщик вставляет этот
   текст в неё, а _PROJECT/test-home-search.mjs выполняет тот же файл в Node.

   const finder = createHomeSearch(materials, words, 'ru', lists);
   finder.search('курс по sbom', 'practice');  вернёт
     { mode, list, word, task, course }

   materials – записи каталога: url, kind, category, tags, title, titleEn, format,
     formatEn, description, descriptionEn, queries: { ru: [], en: [] } – обороты
     самого материала, access: 'programme' у программ по договорённости.
   words – содержимое _PROJECT/home/search.json:
     keys         указатель «оборот – материалы»: to – адрес без «.pikov.expert»,
                  первый в списке стоит в выдаче выше. Оборот срабатывает, когда в
                  запросе есть все его слова в любом порядке и форме. Писать только
                  то, что на странице материала действительно есть;
     synonyms     группы равнозначных слов; группа с tag совпадает только с
                  материалами, у которых есть метка, группа с category – ещё и со
                  всеми материалами раздела;
     service      слова вопроса, которые на выдачу не влияют;
     intents      слова о виде материала: kinds – что ставить выше, also – что
                  ещё годится, если спросили вместе с темой;
     abbreviations  сокращения: whole совпадают только целиком (КИИ), names – и с
                  падежным окончанием в тексте (ГОСТов); другое слово в сокращение
                  не превращается (гостями – не ГОСТ);
     whole        сравнения («sast dast sca»): годятся как оборот, но не отдельными
                  словами;
     absent       о чём спрашивают, а на сайте этого нет: ответ пустой, даже если
                  все слова по отдельности где-то встречаются;
     present      слова о материале, с которыми absent не действует: стандарта на
                  английском нет, а вебинар о нём есть;
     apart        слова, похожие на слова сайта, но о другом: опечаткой не считаются
                  (контейнер – не конвейер, thread – не threat);
     course       темы, на которые вместе со словом «курс» отвечает порядок изучения;
     tasks        слова, по которым узнаётся задача: начала слов, «=» – запрос
                  целиком, «$» – слово целиком.
   lists – задачи страницы: id, names – как они названы на кнопках и закладках,
     urls – их материалы по порядку. Запрос, равный названию, отвечает этим списком.
     Без этого аргумента названия ищутся как обычные слова.

   mode – что сказать человеку:
     exact    нашлось всё, о чём спросили;
     fixed    нашлось после исправления опечатки или раскладки, исправленный запрос – в word;
     partial  совпали не все слова, показаны близкие материалы;
     none     ничего нет;
     start    спросили без темы («с чего начать»): предложить задачи;
     kind     запроса нет, выбран вид материала;
     empty    ни запроса, ни вида.
   task – задача, о которой спрашивают; course – нужен порядок изучения. */
function createHomeSearch(materials, words, lang, lists = []) {
  const MAX_QUERY = 120;
  /* Условие, которое подходит такой доле каталога, о теме ничего не говорит. */
  const COMMON = 0.4;
  /* Мерка для веса редкого слова. Постоянная, а не размер каталога: иначе новая карточка меняла бы ответы на чужие запросы. */
  const SCALE = 54;
  const ENDINGS = ['иями', 'ями', 'ами', 'ией', 'иям', 'иях', 'ого', 'его', 'ему', 'ому', 'ыми', 'ими', 'ых', 'их', 'ым', 'им', 'ую', 'юю', 'ой', 'ей', 'ий', 'ый', 'ая', 'яя', 'ое', 'ее', 'ые', 'ие', 'ия', 'ию', 'ии', 'ья', 'ов', 'ев', 'ам', 'ям', 'ах', 'ях', 'ом', 'ем', 'а', 'я', 'ы', 'и', 'е', 'у', 'ю', 'о', 'ь', 'й'];
  const ENDING_SET = new Set(['', ...ENDINGS]);
  const ABBREVIATIONS = new Set([...words.abbreviations.whole, ...words.abbreviations.names]);
  const SERVICE = new Set([...words.service.ru, ...words.service.en]);
  const WHOLE = new Set(words.whole);
  /* «Бесплатные курсы»: программы по договорённости сюда не подходят. */
  const FREE = /^(бесплатн|free$)/;

  /* ---------- Слова ---------- */
  /* C++ набирают и с русской «с»: клавиша та же. */
  const normalize = text => String(text).replace(/№/g, ' ').normalize('NFKC').toLowerCase().replace(/ё/g, 'е').replace(/с\+\+/g, 'c++');
  /* Плюсы – часть названия только у C++; AFL++ спрашивают и без них. */
  /* «Без программирования» – не о программировании: отрицание и слово после него – одно слово. */
  const split = text => (normalize(text).match(/c\+\+|[\p{L}\p{N}]+/gu) || []).reduce((all, word) => {
    const before = all[all.length - 1];
    if (/^(без|without|no)$/.test(before) && !/^\d/.test(word)) all[all.length - 1] = (before === 'no' ? 'without' : before) + '_' + word;
    else all.push(word);
    return all;
  }, []);
  /* «На английском языке» – то же, что «на английском». Язык материала – это не тема, а отбор по полю languages:
     просят на русском – материал только на английском не ответ; просят на английском – сначала ищется среди таких,
     и лишь потом во всём каталоге. Russian national standard – о стандарте, а не о языке. */
  const LANGUAGE = /(?<!\p{L})(английск\p{L}*|русск\p{L}*)\s+язык\p{L}*/giu;
  const RUSSIAN = /(?<!\p{L})(?:на\s+русском|по-русски|русск\p{L}*\s+(?:язык|вебинар|сери|лекци|курс|видео)|in\s+russian(?!\s+(?:national|standard))|russian[\s-]+(?:language|webinar|series|lecture|course|video)|(?:русск\p{L}*|russian)[^\p{L}\p{N}]*$)/iu;
  const ENGLISH = /(?<!\p{L})(?:английск|по-английски|english)/iu;
  const speaks = (entry, code) => (entry.item.languages || ['ru']).includes(code);
  const cyrillic = word => /[а-я]/.test(word);
  const memo = make => { const seen = new Map(); return word => { if (!seen.has(word)) seen.set(word, make(word)); return seen.get(word); }; };
  /* Основа, с которой может начинаться слово текста: анализа – анализ,
     studies – study. Сокращение словаря основой не становится: гостями – не ГОСТ. */
  const base = memo(word => {
    let cut = word;
    if (cyrillic(word)) {
      const ending = word.length > 4 && ENDINGS.find(end => word.endsWith(end) && word.length - end.length >= 4);
      if (ending) cut = word.slice(0, -ending.length);
    } else if (/^[a-z]{5,}$/.test(word)) {
      if (word.endsWith('ies')) cut = word.slice(0, -3) + 'y';
      else if (/(sses|shes|ches|xes)$/.test(word)) cut = word.slice(0, -2);
      else if (/[^sui]s$/.test(word)) cut = word.slice(0, -1);
    }
    return ABBREVIATIONS.has(cut) ? word : cut;
  });
  /* Корень для сравнения целых слов: preparing = prepare. */
  const root = memo(word => {
    const cut = base(word);
    if (!/^[a-z]{5,}$/.test(cut)) return cut;
    const bare = cut.replace(/(ing|ed|e)$/, '');
    return bare.length >= 4 && !ABBREVIATIONS.has(bare) ? bare : cut;
  });
  const UNBROKEN = new Set(words.abbreviations.whole);
  const strict = memo(word => word.length <= 2 || UNBROKEN.has(word) || /^\d{1,3}$/.test(word));
  /* Слово запроса начинает слово текста или совпадает с ним в другой форме. */
  const starts = (text, term, loose) => {
    if (text === term) return true;
    if (strict(term)) return Boolean(loose) && !UNBROKEN.has(term) && text.startsWith(term);
    return text.startsWith(term) || text.startsWith(base(term)) || root(text) === root(term);
  };
  /* Одно и то же слово в другой форме: сетей = сети, networks = network. */
  const same = (a, b) => {
    if (a === b) return true;
    if (strict(a) || strict(b) || ABBREVIATIONS.has(a) || ABBREVIATIONS.has(b)) return false;
    if (!cyrillic(a) || !cyrillic(b)) return root(a) === root(b);
    let common = 0;
    while (common < a.length && common < b.length && a[common] === b[common]) common++;
    for (let cut = common; cut >= 3; cut--) if (ENDING_SET.has(a.slice(cut)) && ENDING_SET.has(b.slice(cut))) return true;
    return false;
  };
  const inText = (text, term, loose) => {
    for (let i = 0; i + term.length <= text.length; i++) if (term.every((word, k) => starts(text[i + k], word, loose))) return true;
    return false;
  };

  /* ---------- Каталог ---------- */
  const slugOf = url => url.replace(/^https?:\/\//, '').replace('.pikov.expert', '').replace(/\/$/, '');
  const plainAddress = text => String(text).replace(/https?:\/\//gi, ' ').replace(/(?:\.|\b)pikov\.expert/gi, ' ').replace(/\.html\b/gi, ' ');
  const groups = words.synonyms.map(group => ({ ...group, terms: group.terms.map(split) }));
  const other = lang === 'en' ? 'ru' : 'en';
  const field = (item, name, language) => item[language === 'en' ? name + 'En' : name] || '';
  const entries = materials.map((item, order) => {
    const queries = [...((item.queries || {}).ru || []), ...((item.queries || {}).en || [])];
    return {
      item, order, queries, slug: slugOf(item.url),
      title: split(field(item, 'title', lang)), titleOther: split(field(item, 'title', other)),
      asked: queries.filter(text => !WHOLE.has(text)).map(split),
      body: [...[lang, other].flatMap(language => ['format', 'description'].map(name => split(field(item, name, language)))), split(plainAddress(item.url))]
    };
  });
  const bySlug = new Map(entries.map(entry => [entry.slug, entry]));

  /* Где в материале есть слово или термин: чем заметнее место, тем больше. */
  function place(entry, term, loose) {
    let value = 0;
    if (inText(entry.title, term, loose)) value += 40;
    else if (inText(entry.titleOther, term, loose)) value += 30;
    if (entry.asked.some(text => inText(text, term, loose))) value += 12;
    if (entry.body.some(text => inText(text, term, loose))) value += 10;
    return value;
  }
  function weigh(entry, condition, loose) {
    if (!condition.group) return place(entry, condition.term, loose);
    const { group } = condition;
    const { tags = [], category } = entry.item;
    let text = condition.typed ? place(entry, condition.typed) : 0;
    if (group.tag && !tags.includes(group.tag)) return text;
    for (const term of group.terms) text = Math.max(text, place(entry, term) * (term.join(' ') === condition.raw ? 1 : 0.8));
    return Math.max(text, group.tag || (group.category && group.category === category) ? 1 : 0);
  }

  /* ---------- Разбор запроса ---------- */
  /* Хвост запроса – начало более длинного термина: «машинное», «fstec of ru». */
  function tailGroup(rest) {
    const last = rest[rest.length - 1];
    if (last.length < (rest.length === 1 ? 4 : 1)) return null;
    const found = groups.filter(group => group.terms.some(term => term.length >= rest.length &&
      rest.slice(0, -1).every((word, k) => same(word, term[k])) && term[rest.length - 1].startsWith(last) &&
      !(term.length === rest.length && same(last, term[rest.length - 1]))));
    return found.length === 1 ? found[0] : null;
  }
  function parse(text, finished) {
    const all = split(text), conditions = [], intents = [];
    for (let i = 0; i < all.length;) {
      let hit = null, length = 0;
      for (const group of groups) for (const term of group.terms) {
        if (term.length > length && i + term.length <= all.length && term.every((word, k) => same(all[i + k], word))) { hit = group; length = term.length; }
      }
      const rest = all.slice(i);
      const tail = !finished && length < rest.length && !SERVICE.has(rest[0]) ? tailGroup(rest) : null;
      if (tail) { conditions.push({ group: tail, raw: rest.join(' '), typed: rest }); break; }
      if (hit) {
        if (!conditions.some(have => have.group === hit)) conditions.push({ group: hit, raw: all.slice(i, i + length).join(' ') });
        i += length;
        continue;
      }
      const word = all[i++];
      if (SERVICE.has(word) || (word.length < 2 && !/\d/.test(word))) continue;
      const intent = words.intents.find(entry => entry.words.some(known => same(word, known)));
      if (intent) { if (!intents.includes(intent)) intents.push(intent); continue; }
      if (!conditions.some(have => have.term && have.term[0] === word)) conditions.push({ term: [word] });
    }
    const tokens = all.filter(word => !SERVICE.has(word));
    return { conditions, intents, tokens, raw: all.join(' '), said: tokens.join(' ') };
  }

  /* ---------- Указатель ---------- */
  const phraseOf = (text, to) => ({ to, ...parse(text, true) });
  const keys = words.keys.flatMap(key => key.q.map(text => phraseOf(text, key.to.map(slug => bySlug.get(slug)).filter(Boolean))));
  const own = entries.flatMap(entry => entry.queries.map(text => phraseOf(text, [entry])));
  const absent = words.absent.map(text => parse(text, true));
  /* have – условие запроса, need – условие оборота. Последнее слово запроса могло
     быть принято за начало термина («тестирование» – «на проникновение»). */
  const meets = (have, need) => {
    if (need.group) return have.group === need.group && !have.typed;
    const word = have.typed ? (have.typed.length === 1 ? have.typed[0] : null) : have.group ? null : have.term[0];
    return word !== null && same(word, need.term[0]);
  };
  const script = tokens => cyrillic(tokens.join(' '));
  function covered(phrase, query) {
    const found = phrase.conditions.map(need => query.conditions.find(have => meets(have, need)));
    if (!found.length && !phrase.intents.length) return null;
    return found.includes(undefined) || !phrase.intents.every(need => query.intents.includes(need)) ? null : found;
  }
  /* Слово в слово, без слов вопроса («что такое sbom» – «sbom») или как-нибудь иначе. */
  const closeness = (phrase, query, word, topic, rest) => phrase.raw === query.raw ? word : phrase.said === query.said ? topic : rest;
  /* Обороты, которые целиком есть в запросе. Длинный важнее короткого, затем точное
     совпадение, язык запроса, то же слово, а не синоним, место в списке и порядок
     оборотов. */
  function pointed(query) {
    const found = new Map();
    const add = (phrase, size, bonus) => phrase.to.forEach((entry, position) => {
      const seen = found.get(entry) || { covers: new Set(), key: 0, own: 0 };
      size.forEach(condition => seen.covers.add(condition));
      bonus(seen, position);
      found.set(entry, seen);
    });
    keys.forEach((phrase, order) => {
      const size = covered(phrase, query);
      if (!size) return;
      const literal = phrase.conditions.every((need, k) => (need.raw || need.term[0]) === (size[k].raw || size[k].term[0]));
      const value = 1e8 * (size.length + phrase.intents.length) + closeness(phrase, query, 4e7, 3e7, 0) + (literal ? 1e7 : 0) + (script(phrase.tokens) === script(query.tokens) ? 2e7 : 0) - order * 1e3;
      add(phrase, size, (seen, position) => { seen.key = Math.max(seen.key, value - position * 1e6); });
    });
    for (const phrase of own) {
      const size = covered(phrase, query);
      if (!size) continue;
      const full = size.length === query.conditions.length && phrase.intents.length === query.intents.length;
      add(phrase, size, seen => { seen.own = Math.max(seen.own, closeness(phrase, query, 1000, 700, full ? 500 : 60 * size.length)); });
    }
    return found;
  }
  /* Оборот указателя ещё набирают: «категориров», «гриф дс». Законченное слово началом другого не считается,
     если по нему что-то нашлось (whole): cyber само ничего не находит, а cyber security – есть. */
  function unfinished(query, pool, whole) {
    const last = query.tokens[query.tokens.length - 1] || '';
    if (last.length < (query.tokens.length === 1 ? 4 : whole ? 2 : 1) || whole && vocabulary.some(term => same(term, last))) return [];
    const found = new Map();
    for (const phrase of [...keys, ...own]) {
      if (!query.tokens.slice(0, -1).every(token => phrase.tokens.some(word => same(token, word))) || !phrase.tokens.some(word => word.startsWith(last))) continue;
      phrase.to.forEach((entry, position) => { if (pool.includes(entry)) found.set(entry, Math.max(found.get(entry) || 0, 100 - position)); });
    }
    return [...found].sort((a, b) => b[1] - a[1] || a[0].order - b[0].order).map(([entry]) => entry.item);
  }

  /* ---------- Выдача ---------- */
  const programme = entry => entry.item.access === 'programme';
  const suits = (entry, kind) => !kind || (kind === 'programme' ? programme(entry) : entry.item.kind === kind);
  /* Программы по договорённости – после того, что можно открыть сразу. */
  const late = entry => programme(entry) ? 1 : 0;
  const listOf = found => found.map(({ entry }) => entry.item);
  function rank(query, pool, loose) {
    const { conditions, intents } = query, keyed = pointed(query);
    return pool.map(entry => {
      const point = keyed.get(entry) || { covers: new Set(), key: 0, own: 0 };
      const values = conditions.map(condition => weigh(entry, condition, loose));
      const met = conditions.map((condition, k) => values[k] > 0 || point.covers.has(condition));
      const first = intents.some(intent => intent.kinds.includes(entry.item.kind));
      const fits = !intents.length || first || point.key > 0 || intents.some(intent => intent.also.includes(entry.item.kind));
      return { entry, met, values, covers: point.covers, fits, key: point.key, score: point.own + values.reduce((sum, value) => sum + value, 0) + (first ? 20 : 0) + (entry.item.featured ? 0.5 : 0) };
    });
  }
  const byRank = (a, b) => b.key - a.key || late(a.entry) - late(b.entry) || b.score - a.score || a.entry.order - b.entry.order;
  function exact(query, pool, loose) {
    const found = rank(query, pool, loose).filter(row => row.met.every(Boolean));
    const narrowed = found.filter(row => row.fits);
    return (narrowed.length ? narrowed : found).sort(byRank);
  }
  /* Совпали не все слова. Чем реже слово в каталоге, тем больше оно значит; тема из
     указателя важнее слова в названии, а слово в описании – вполовину. Слова, которые
     есть у большей части каталога, короткие числа и обычные слова вроде «сборка» сами по
     себе ответом не считаются: нужна тема из словаря или указателя либо два слова. Первыми стоят материалы, чей
     оборот указателя из двух и более слов есть в запросе целиком: «сертификат рбпо». */
  function partial(query, pool) {
    const { conditions } = query, all = rank(query, entries);
    const rarity = conditions.map((condition, k) => {
      const n = all.filter(row => row.met[k]).length;
      return n && n <= entries.length * COMMON && !(condition.term && /^\d{1,2}$/.test(condition.term[0])) ? Math.log(SCALE / n) : 0;
    });
    const worth = (row, k) => !row.met[k] ? 0 : row.covers.has(conditions[k]) ? 1.25 : row.values[k] >= 12 ? 1 : 0.5;
    const telling = row => conditions.some((condition, k) => rarity[k] && worth(row, k) >= 1 && (condition.group || row.covers.has(condition)));
    const scored = all.map(row => ({ ...row, sum: rarity.reduce((sum, value, k) => sum + value * worth(row, k), 0) }))
      .filter(row => row.sum > 0 && (telling(row) || row.met.filter((yes, k) => yes && rarity[k]).length > 1));
    const phrase = row => row.key && row.covers.size > 1 ? row.covers.size : 0;
    const best = Math.max(0, ...scored.filter(row => pool.includes(row.entry)).map(row => row.sum));
    const close = scored.filter(row => row.sum >= best * 0.6 && pool.includes(row.entry)).sort((a, b) => phrase(b) - phrase(a) || b.sum - a.sum || byRank(a, b));
    /* Редкое слово не вытесняет тему: «sast для python» – это прежде всего SAST. Если о теме
       словаря среди близких нет ничего, первым встаёт её главный материал: тот, что назван в
       указателе или в собственных запросах материала. «Студентам» – это не тема. */
    const missing = conditions.filter((condition, k) => condition.group && !condition.typed && rarity[k] && !close.some(row => row.met[k]));
    const main = missing.map(condition => exact(parse(condition.raw, true), pool)[0]).filter(row => row && row.covers.size);
    /* Две темы запроса бывают у одного материала: он стоит один раз, на первом месте. */
    return [...new Map([...main, ...close].map(row => [row.entry, row])).values()];
  }

  /* ---------- Опечатки ---------- */
  const terms = new Set([
    ...entries.flatMap(entry => [...entry.title, ...entry.titleOther, ...entry.asked.flat()]),
    ...keys.flatMap(phrase => phrase.tokens), ...groups.flatMap(group => group.terms.flat())
  ]);
  const vocabulary = [...terms].filter(word => word.length >= 4 && !SERVICE.has(word)).sort();
  /* Слова, которые что-то значат и поодиночке, даже короткие: сокращения, термины и обороты из одного слова. */
  const alone = new Set([...ABBREVIATIONS, ...[...groups.flatMap(group => group.terms), ...[...keys, ...own].map(phrase => phrase.tokens)].filter(term => term.length === 1).flat()]);
  const known = word => SERVICE.has(word) || words.apart.some(term => same(word, term)) || words.intents.some(intent => intent.words.some(term => same(word, term))) ||
    vocabulary.some(term => term.startsWith(word) || same(term, word)) || entries.some(entry => entry.body.some(text => text.some(term => term.startsWith(word) || same(term, word))));
  /* Число правок: замена, вставка, пропуск, перестановка соседних букв (без swap она идёт за две). */
  function distance(a, b, swap = true) {
    const rows = [Array.from({ length: b.length + 1 }, (_, j) => j)];
    for (let i = 1; i <= a.length; i++) {
      rows[i] = [i];
      for (let j = 1; j <= b.length; j++) {
        rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (swap && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
      }
    }
    return rows[a.length][b.length];
  }
  /* Если вся разница в удвоении, это то же слово: фазинг – фаззинг, sasst – sast. */
  const single = text => text.replace(/(.)\1+/gu, '$1');
  const repair = memo(word => {
    if (word.length < 4 || /\d/.test(word) || known(word)) return word;
    /* В коротком слове правятся только соседние буквы, поменявшиеся местами, и удвоение (рпбо – рбпо,
       scaa – sca): гость – не ГОСТ, мета – не тема. В первой букве ошибаются редко: cooking – не looking,
       нормальные – не «формальные». Две правки в слове из 7–8 букв – только перестановка и ещё одна
       буква: питнест – пентест. */
    const letters = text => [...text].sort().join(), bare = single(word), twin = [...alone].find(term => term.length === 3 && single(term) === bare);
    if (twin) return twin;
    let best = word, least = 3;
    for (const term of vocabulary) {
      if (Math.abs(term.length - word.length) > 3) continue;
      const mixed = letters(term) === letters(word), steps = single(term) === bare ? 0 : distance(word, term);
      const limit = mixed ? (word.length >= 7 ? 2 : 1) : Math.min(term.length, word.length) < 5 || term[0] !== word[0] ? 0 : word.length >= 9 || word.length >= 7 && steps === 2 && distance(word, term, false) === 3 ? 2 : 1;
      if (steps <= limit && steps < least) { best = term; least = steps; }
    }
    return best;
  });

  /* ---------- Раскладка ---------- */
  /* Набрано в другой раскладке: h,gj – рбпо, ыищь – sbom. Одинаковые места – одна клавиша. */
  const KEYS = ["`qwertyuiop[]asdfghjkl;'zxcvbnm,.", 'ёйцукенгшщзхъфывапролджэячсмитьбю'];
  const SHIFTED = ['~{}:"<>', "`[];',."];
  function otherLayout(text) {
    const from = cyrillic(normalize(text)) ? 1 : 0;
    return [...text.toLowerCase()].map(sign => {
      const key = from || !SHIFTED[0].includes(sign) ? sign : SHIFTED[1][SHIFTED[0].indexOf(sign)], place = KEYS[from].indexOf(key);
      return place < 0 ? sign : KEYS[1 - from][place];
    }).join('');
  }
  /* Слово понятно: стоит в каталоге или словаре (в том числе среди чужих слов, KB) либо чинится как опечатка. Начало чужого слова после смены
     раскладки ничего не значит: ble – не «иду». */
  const written = new Set([...terms, ...entries.flatMap(entry => entry.body.flat())]);
  const clear = memo(word => /^\d+$/.test(word) || SERVICE.has(word) || words.apart.includes(word) || (word.length > 1 && written.has(word)) || words.intents.some(intent => intent.words.some(term => same(word, term))) ||
    (word.length >= 4 && (known(word) || repair(word) !== word)));
  /* Русское слово может совпасть с английским: ФКУ – are, ФТ – an, УКФ – era. Совпадают короткие, поэтому среди русских слов английским
     из двух букв становится только термин, а из трёх – ещё слово названия, адреса, подписи или русского описания (git, mit).
     Из длинных совпало одно: «вузе» – это dept из адреса tzi-dept. */
  const english = word => word !== 'dept' && clear(word);
  const russianText = new Set(entries.flatMap(({ item }) => [field(item, 'description', 'ru'), field(item, 'format', 'ru'), field(item, 'format', 'en'), plainAddress(item.url)].flatMap(split)));
  const borrowed = word => english(word) && (word.length > 3 || alone.has(word) || (word.length > 2 && (russianText.has(word) || terms.has(word))));
  /* Слова смотрятся по одному: «SBOM acn'r» – sbom фстэк, «sbom/acn'r» – тоже. Меняется то, что непонятно как
     набрано и понятно в другой раскладке, а рядом с ним и недописанное: «h,gj ac» – рбпо фс. Одни короткие и
     служебные слова (gj – по, щту – one) ничего не доказывают, кроме сокращений и «бесплатно»: rbb – кии. Но
     рядом с понятным словом меняются и они: «rfr внедрить» – как внедрить, «курс пше» – курс git. Одна
     буква сама не меняется (gost r), из двух – только служебные слова: «gost gj rbpo» – по, а DC в «курс
     по DC» – не «ВС». «Ещё» – не to: ё в английском слове нет. Менять нечего – пустая строка. */
  /* Знак после слова – это знак, а не буква: «,tcgkfnyj, пентест». Но «b,» – иб: понятное целиком, без исправления опечатки, важнее. */
  function turn(typed) {
    const whole = otherLayout(typed), word = typed.replace(/[,.;:]+$/, ''), cut = otherLayout(word);
    return word && word !== typed && !split(whole).every(word => clear(word) && repair(word) === word) && split(cut).every(clear) ? cut : whole;
  }
  function retype(text) {
    /* Знак кончает слово и без пробела, если стоит между буквами разных алфавитов («,tcgkfnyj,пентест») или рядом с «бесплатно»
       и free («акуу,пентест»). В остальных словах он остаётся буквой: h,gj – рбпо. */
    const free = piece => split(turn(piece)).some(word => FREE.test(word));
    const apart = typed => typed.replace(/\p{L}[,.;:](?=.)/gu, '$& ').split(' ').map(piece => free(piece) ? ` ${piece} ` : piece).join('');
    const parts = text.replace(/[a-z][,.;:](?=[а-яё])|[а-яё][,.;:](?=[a-z,.;])/gi, '$& ').replace(/[^\s/-]+/g, apart).split(/([\s/-]+)/).map(typed => ({ typed, plain: split(typed).every(clear), from: cyrillic(normalize(typed)) }));
    const spoken = new Set(parts.filter(({ typed, plain }) => plain && /\p{L}/u.test(typed)).map(({ from }) => from)), sure = new Set();
    /* Сначала русские слова, набранные латиницей: «rehc gj ФТ» – тоже русский запрос. Рядом с латинским словом русским считается
       набранное прописными (ФКУ SBOM) и последнее (sbom фку): на are и an английский запрос не кончается. */
    const last = parts[parts.length - 1];
    for (const part of [...parts].sort((a, b) => a.from - b.from)) if (!part.plain) {
      part.turned = turn(part.typed);
      part.strict = part.from && (spoken.has(true) || sure.has(false) || (spoken.has(false) && (part === last || part.typed === part.typed.toUpperCase())));
      const read = split(part.turned), said = read.join('');
      part.whole = said.length > 1 && read.every(!part.from ? clear : part.strict ? borrowed : english);
      part.fits = part.whole && spoken.size > 0 && said === normalize(part.turned) && (said.length > 2 || read.every(word => SERVICE.has(word)));
      if (part.whole && read.some(word => (word.length > 3 && !SERVICE.has(word)) || alone.has(word) || FREE.test(word))) sure.add(part.from);
    }
    if (!sure.size && !parts.some(({ fits }) => fits)) return '';
    return parts.map(({ typed, turned, plain, from, strict, whole, fits }) => !plain && (fits || (sure.size && whole) || (sure.has(from) && !strict)) ? turned : typed).join('');
  }

  /* ---------- Задача, порядок изучения, адрес ---------- */
  const goals = [...Object.entries(words.tasks.ru), ...Object.entries(words.tasks.en)];
  function taskOf(text) {
    const said = split(text), raw = said.join(' ');
    let best = '', size = 0;
    for (const [task, phrases] of goals) for (const phrase of phrases) {
      const parts = phrase.replace('=', '').split(' ');
      const yes = phrase[0] === '=' ? raw === phrase.slice(1) : parts.every(part => said.some(word => part.length <= 3 || part.endsWith('$') ? word === part.replace('$', '') : word.startsWith(part)));
      if (yes && parts.length > size) { best = task; size = parts.length; }
    }
    return best;
  }
  const courseTopics = words.course[lang].map(text => parse(text, true).conditions);
  const courseAround = words.course.around.flatMap(text => parse(text, true).conditions);
  function isCourse(query) {
    const among = (condition, list) => list.some(need => meets(condition, need));
    return query.intents.some(intent => intent.id === 'course') && courseTopics.some(topic => topic.every(need => query.conditions.some(have => meets(have, need)))) &&
      query.conditions.every(have => among(have, courseTopics.flat()) || among(have, courseAround));
  }
  /* Вставленный адрес материала: rubin.pikov.expert, https://tests.pikov.expert/. */
  function byAddress(text) {
    const match = text.match(/(?:^|\s)(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+)\.pikov\.expert(?::\d+)?(?![^\s/?#])(\/[^\s?#]*)?(?:\?[^\s#]*)?(#\S*)?/i);
    if (!match) return null;
    const parts = url => url.match(/^https:\/\/([^/#]+)(\/[^#]*)?(#.*)?$/) || [];
    const host = entries.filter(entry => parts(entry.item.url)[1] === match[1].toLowerCase() + '.pikov.expert');
    const page = host.filter(entry => { const [, , path, hash] = parts(entry.item.url); return (match[2] || '/') === (path || '/') && (match[3] || '') === (hash || ''); });
    return host.length ? (page.length ? page : host) : null;
  }

  /* Набрано название задачи, как на кнопке: «Astra Linux, Linux и Windows». */
  const plainWords = text => split(plainAddress(text)).join(' ');
  const named = new Map(lists.flatMap(list => list.names.map(name => [plainWords(name), list])));
  const byUrl = new Map(entries.map(entry => [entry.item.url, entry]));

  /* Восстановленный запрос отвечает так же, как набранный верно: с теми же условиями и видами. Если по нему
     ничего нет, остаётся набранное: «static ap» – начало слова application, а не «static фз». Отказ остаётся
     отказом: такого вида или бесплатного нет, о такой теме на сайте не пишут. */
  function search(text, kind) {
    const typed = String(text).slice(0, MAX_QUERY).replace(/№/g, ' ').normalize('NFKC').slice(0, MAX_QUERY).trim(), turned = retype(typed);
    if (!turned) return answerTo(typed, kind);
    const found = answerTo(turned, kind);
    if (!found.list.length && !found.refused && !split(turned).some(word => FREE.test(word))) {
      const plain = answerTo(typed, kind);
      return plain.list.length ? plain : found;
    }
    return { ...found, mode: found.mode === 'exact' ? 'fixed' : found.mode, word: found.word || plainWords(turned).replace(/_/g, ' ') };
  }
  function answerTo(asked, kind) {
    const text = asked.replace(LANGUAGE, '$1'), russian = RUSSIAN.test(asked);
    const free = split(text).some(word => FREE.test(word)), pool = entries.filter(entry => suits(entry, kind) && !(free && programme(entry)) && (!russian || speaks(entry, 'ru')));
    const answer = (mode, list, more) => ({ mode: list.length || mode !== 'exact' ? mode : 'none', list, word: '', task: '', course: false, ...more });
    const refuse = more => answer('none', [], { ...more, refused: true });
    if (split(text).join('').length < 2) return kind ? answer('kind', [...pool].sort((a, b) => late(a) - late(b)).map(entry => entry.item)) : answer('empty', []);
    const address = byAddress(text);
    if (address) return answer('exact', address.filter(entry => pool.includes(entry)).map(entry => entry.item));
    const list = named.get(plainWords(text));
    if (list) return answer('exact', list.urls.map(url => byUrl.get(url)).filter(entry => suits(entry, kind)).map(entry => entry.item), { task: list.id });
    const plain = plainAddress(text), query = parse(plain), more = { task: taskOf(plain), course: isCourse(query) };
    if (!query.conditions.length) {
      if (!query.intents.length) return answer('start', [], more);
      /* «Курс» или «лекции» без темы – все материалы этого вида. */
      const wanted = query.intents.map(intent => intent.kinds[0]);
      return answer('exact', pool.filter(entry => wanted.includes(entry.item.kind)).sort((a, b) => late(a) - late(b)).map(entry => entry.item), more);
    }
    const present = split(plain).some(word => words.present.some(known => same(word, known)));
    if (!present && absent.some(phrase => covered(phrase, query))) return refuse(more);
    const inLanguage = (query, text) => {
      const first = !russian && ENGLISH.test(text) ? exact(query, pool.filter(entry => speaks(entry, 'en'))) : [];
      return first.length ? first : exact(query, pool);
    };
    let found = inLanguage(query, text);
    if (!found.length) found = exact(query, pool, true);
    /* Пока последнее слово не дописано, в конец встаёт и то, к чему оно ведёт. */
    const started = unfinished(query, pool, found.length > 0);
    const mended = split(plain).map(repair).join(' '), changed = mended !== split(plain).join(' '), fixed = parse(mended, true);
    /* «Гост на англиском» – тот же вопрос, на который на сайте ответа нет. */
    if (!present && changed && absent.some(phrase => covered(phrase, fixed))) return refuse(more);
    const again = changed && fixed.conditions.length ? inLanguage(fixed, mended) : [];
    const repaired = () => answer('fixed', listOf(again), { word: mended.replace(/_/g, ' '), task: taskOf(mended), course: isCourse(fixed) });
    /* «Композиционый анализ» находит тексты по началу слова, а исправленный запрос – их же и всю тему. */
    if (found.length && again.length > found.length + started.length && found.every(row => again.some(({ entry }) => entry === row.entry))) return repaired();
    if (found.length) return answer('exact', [...new Set([...listOf(found), ...started])], more);
    /* Точный ответ есть, но другого вида: ослаблять запрос незачем. */
    if (kind && exact(query, entries).length) return refuse(more);
    if (started.length) return answer('exact', started, more);
    if (again.length) return repaired();
    if (changed) {
      const near = partial(fixed, pool);
      if (near.length) return answer('partial', listOf(near), { ...more, word: mended.replace(/_/g, ' ') });
    }
    const near = partial(query, pool);
    return near.length ? answer('partial', listOf(near), more) : answer('none', [], more);
  }
  return { search, normalize, MAX_QUERY };
}
if (typeof module === 'object' && module.exports) module.exports = createHomeSearch;
