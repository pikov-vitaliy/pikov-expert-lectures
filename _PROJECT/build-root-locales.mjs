import fs from "node:fs";
import { parseCatalogue } from "./new-site-catalogue.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.dirname(projectDir);
const sourcePath = path.join(rootDir, "index.html");
const targetPath = path.join(rootDir, "ru", "index.html");
const courseMapSourcePath = path.join(rootDir, "course-map.html");
const courseMapTargetPath = path.join(rootDir, "ru", "course-map.html");
const mode = process.argv[2];

if (!new Set(["--write", "--check"]).has(mode)) {
  process.stderr.write("Usage: node _PROJECT/build-root-locales.mjs --write|--check\n");
  process.exit(2);
}

function replaceOnce(source, before, after, label) {
  const first = source.indexOf(before);
  if (first < 0) throw new Error(`Russian locale build: missing ${label}`);
  if (source.indexOf(before, first + before.length) >= 0) {
    throw new Error(`Russian locale build: ${label} is not unique`);
  }
  return source.slice(0, first) + after + source.slice(first + before.length);
}

function buildRussian(english) {
  const russianProfile = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Person",
        "@id": "https://pikov.expert/#person",
        "name": "Пиков Виталий Александрович",
        "alternateName": ["Виталий Пиков", "Vitaliy Pikov", "Vitaly Pikov"],
        "url": "https://pikov.expert/",
        "image": "https://pikov.expert/photo.jpg",
        "email": "mailto:vitaly@pikov.expert",
        "jobTitle": "Архитектор информационной безопасности",
        "affiliation": [
          {
            "@type": "CollegeOrUniversity",
            "name": "Московский авиационный институт (МАИ)"
          },
          {
            "@type": "CollegeOrUniversity",
            "name": "Московский политехнический университет"
          },
          {
            "@type": "CollegeOrUniversity",
            "name": "Российский новый университет (РосНОУ)"
          }
        ],
        "knowsAbout": ["Безопасная разработка ПО", "DevSecOps", "AppSec", "Security by Design", "Моделирование угроз", "SCA и SBOM", "Безопасность цепочки поставок ПО", "Безопасная разработка C/C++", "NIST SSDF", "OWASP", "CWE", "ISO/IEC 27001", "Техническая защита информации", "Astra Linux", "Тестирование на проникновение", "ИИ для инженеров"],
        "sameAs": ["https://t.me/UnderLineSecurity"]
      },
      {
        "@type": "WebSite",
        "@id": "https://pikov.expert/#website",
        "url": "https://pikov.expert/",
        "name": "pikov.expert",
        "inLanguage": ["en", "ru"],
        "description": "Личный каталог авторских лекций и курсов Виталия Пикова по информационной безопасности. Интерфейс каталога доступен на русском и английском языках; учебные материалы преимущественно на русском, отдельные выпуски доступны на английском.",
        "author": { "@id": "https://pikov.expert/#person" }
      }
    ]
  };

  const replacements = [
    ["<html lang=\"en\" data-lang=\"en\">", "<html lang=\"ru\" data-lang=\"ru\">", "document language"],
    ["<a class=\"lang-btn\" id=\"langToggle\" href=\"/ru/\"", "<a class=\"lang-btn\" id=\"langToggle\" href=\"/\"", "language fallback link"],
    ["<title>Secure software development courses and lectures – Vitaliy Pikov</title>", "<title>Курсы и лекции по РБПО и ГОСТ Р 56939-2024 – Виталий Пиков</title>", "title"],
    ["<meta name=\"author\" content=\"Vitaliy Pikov\">", "<meta name=\"author\" content=\"Пиков Виталий Александрович\">", "author"],
    ["<meta name=\"description\" content=\"Courses, lectures and workshops on secure software development (SSDLC), GOST R 56939-2024, certification under FSTEC of Russia order No. 240, SAST, DAST, SBOM and fuzzing, plus Astra Linux hardening. Most materials are in Russian.\">", "<meta name=\"description\" content=\"Курсы, лекции и практикумы по разработке безопасного программного обеспечения (РБПО, БРПО): ГОСТ Р 56939-2024, сертификация по приказу ФСТЭК России № 240, SAST, DAST, SBOM, фаззинг. Отдельно – Astra Linux, КИИ, ИИ для инженеров.\">", "description"],
    ["<link rel=\"canonical\" href=\"https://pikov.expert/\">", "<link rel=\"canonical\" href=\"https://pikov.expert/ru/\">", "canonical"],
    ["<meta property=\"og:locale\" content=\"en_US\">", "<meta property=\"og:locale\" content=\"ru_RU\">", "OpenGraph locale"],
    ["<meta property=\"og:locale:alternate\" content=\"ru_RU\">", "<meta property=\"og:locale:alternate\" content=\"en_US\">", "OpenGraph alternate locale"],
    ["<meta property=\"og:url\" content=\"https://pikov.expert/\">", "<meta property=\"og:url\" content=\"https://pikov.expert/ru/\">", "OpenGraph URL"],
    ["<meta property=\"og:title\" content=\"Secure software development courses and lectures – Vitaliy Pikov\">", "<meta property=\"og:title\" content=\"Курсы и лекции по РБПО и ГОСТ Р 56939-2024 – Виталий Пиков\">", "OpenGraph title"],
    ["<meta property=\"og:description\" content=\"Courses, lectures and workshops on secure software development (SSDLC), GOST R 56939-2024, certification under FSTEC of Russia order No. 240, SAST, DAST, SBOM and fuzzing, plus Astra Linux hardening. Most materials are in Russian.\">", "<meta property=\"og:description\" content=\"Курсы, лекции и практикумы по разработке безопасного программного обеспечения (РБПО, БРПО): ГОСТ Р 56939-2024, сертификация по приказу ФСТЭК России № 240, SAST, DAST, SBOM, фаззинг. Отдельно – Astra Linux, КИИ, ИИ для инженеров.\">", "OpenGraph description"],
    ["<meta property=\"og:image:alt\" content=\"Vitaliy Pikov — portrait\">", "<meta property=\"og:image:alt\" content=\"Пиков Виталий Александрович — фото\">", "OpenGraph image alt"],
    ["<meta property=\"profile:first_name\" content=\"Vitaliy\">", "<meta property=\"profile:first_name\" content=\"Виталий\">", "profile first name"],
    ["<meta property=\"profile:last_name\" content=\"Pikov\">", "<meta property=\"profile:last_name\" content=\"Пиков\">", "profile last name"],
    ["<meta name=\"twitter:title\" content=\"Secure software development courses and lectures – Vitaliy Pikov\">", "<meta name=\"twitter:title\" content=\"Курсы и лекции по РБПО и ГОСТ Р 56939-2024 – Виталий Пиков\">", "Twitter title"],
    ["<meta name=\"twitter:description\" content=\"Courses, lectures and workshops on secure software development (SSDLC), GOST R 56939-2024, certification under FSTEC of Russia order No. 240, SAST, DAST, SBOM and fuzzing, plus Astra Linux hardening. Most materials are in Russian.\">", "<meta name=\"twitter:description\" content=\"Курсы, лекции и практикумы по разработке безопасного программного обеспечения (РБПО, БРПО): ГОСТ Р 56939-2024, сертификация по приказу ФСТЭК России № 240, SAST, DAST, SBOM, фаззинг. Отдельно – Astra Linux, КИИ, ИИ для инженеров.\">", "Twitter description"],
    ["<meta name=\"twitter:image:alt\" content=\"Vitaliy Pikov — portrait\">", "<meta name=\"twitter:image:alt\" content=\"Пиков Виталий Александрович — фото\">", "Twitter image alt"],
    // Значение обязано совпадать байт в байт с portraitAlt в UI.ru (index.html),
    // иначе статическая разметка и runtime-правка alt разойдутся.
    ["alt=\"Vitaliy Pikov — portrait\"", "alt=\"Пиков Виталий Александрович — фото\"", "portrait alt"],
    ["aria-label=\"Main navigation\"", "aria-label=\"Основная навигация\"", "main navigation label"],
    ["aria-label=\"Switch the site to Russian\" title=\"Switch the site to Russian\"", "aria-label=\"Переключить сайт на английский язык\" title=\"Переключить сайт на английский язык\"", "language button label"],
    ["aria-label=\"Catalogue view: cards or list\" title=\"Cards / list\"", "aria-label=\"Вид каталога: карточки или строки\" title=\"Карточки / строки\"", "view button label"],
    ["aria-label=\"Switch the light/dark theme\"", "aria-label=\"Переключить светлую/тёмную тему\"", "theme button label"],
    ["aria-label=\"Course sections\"", "aria-label=\"Разделы лекций\"", "sections label"],
    ["aria-label=\"Materials for the beginner pathway\"", "aria-label=\"Материалы маршрута для начинающего\"", "beginner pathway label"],
    ["aria-label=\"Materials for the administrator pathway\"", "aria-label=\"Материалы маршрута администратора\"", "administrator pathway label"],
    ["aria-label=\"Materials for the developer pathway\"", "aria-label=\"Материалы маршрута разработчика\"", "developer pathway label"],
    ["placeholder=\"Search the catalogue\" aria-label=\"Search the catalogue\"", "placeholder=\"Поиск по лекциям\" aria-label=\"Поиск по лекциям\"", "search label"],
    ["aria-label=\"Filter by type\"", "aria-label=\"Фильтр по типу материала\"", "kind label"],
    ["<a class=\"course-map-link\" href=\"/course-map.html\">", "<a class=\"course-map-link\" href=\"/ru/course-map.html\">", "course map link"],
    ["aria-label=\"Core professional areas\"", "aria-label=\"Основные профессиональные направления\"", "profile areas label"],
    ["aria-label=\"Standards and methodologies\"", "aria-label=\"Стандарты и методологии\"", "standards label"],
    ["aria-label=\"Educational project status\"", "aria-label=\"Статус образовательного проекта\"", "project status label"]
  ];

  let russian = english;
  for (const [before, after, label] of replacements) {
    russian = replaceOnce(russian, before, after, label);
  }
  russian = russian.replace(
    /<script id="ld-profile" type="application\/ld\+json">[\s\S]*?<\/script>/,
    `<script id="ld-profile" type="application/ld+json">\n${JSON.stringify(russianProfile, null, 2)}\n</script>`,
  );
  return russian;
}

// Карта курсов устроена так же, как главная: оба языка едут в разметке парами
// <span data-l>, английский маршрут лежит в корне, русский — под /ru/. Здесь
// переводится только то, что различается между документами: голова,канонический
// адрес, язык корневого элемента и ссылка переключателя.
function buildRussianCourseMap(english) {
  const replacements = [
    ["<html lang=\"en\" data-lang=\"en\">", "<html lang=\"ru\" data-lang=\"ru\">", "document language"],
    ["<title>Course map: secure development and information security – Vitaliy Pikov</title>", "<title>Карта курсов по безопасной разработке и ИБ – Виталий Пиков</title>", "title"],
    ["<meta name=\"author\" content=\"Vitaliy Pikov\">", "<meta name=\"author\" content=\"Пиков Виталий Александрович\">", "author"],
    ["<meta name=\"description\" content=\"Who each secure development and information security course is for, what to know in advance, what it teaches, how results are checked and in what order to take the materials.\">", "<meta name=\"description\" content=\"Для кого каждый курс по РБПО и информационной безопасности, что нужно знать заранее, чему научит, как проверяется результат и в каком порядке проходить материалы.\">", "description"],
    ["<link rel=\"canonical\" href=\"https://pikov.expert/course-map.html\">", "<link rel=\"canonical\" href=\"https://pikov.expert/ru/course-map.html\">", "canonical"],
    ["<meta property=\"og:locale\" content=\"en_US\">", "<meta property=\"og:locale\" content=\"ru_RU\">", "OpenGraph locale"],
    ["<meta property=\"og:locale:alternate\" content=\"ru_RU\">", "<meta property=\"og:locale:alternate\" content=\"en_US\">", "OpenGraph alternate locale"],
    ["<meta property=\"og:title\" content=\"Course map: secure development and information security – Vitaliy Pikov\">", "<meta property=\"og:title\" content=\"Карта курсов по безопасной разработке и ИБ – Виталий Пиков\">", "OpenGraph title"],
    ["<meta property=\"og:description\" content=\"Who each secure development and information security course is for, what to know in advance, what it teaches, how results are checked and in what order to take the materials.\">", "<meta property=\"og:description\" content=\"Для кого каждый курс по РБПО и информационной безопасности, что нужно знать заранее, чему научит, как проверяется результат и в каком порядке проходить материалы.\">", "OpenGraph description"],
    ["<meta property=\"og:url\" content=\"https://pikov.expert/course-map.html\">", "<meta property=\"og:url\" content=\"https://pikov.expert/ru/course-map.html\">", "OpenGraph URL"],
    ["<meta name=\"twitter:title\" content=\"Course map: secure development and information security – Vitaliy Pikov\">", "<meta name=\"twitter:title\" content=\"Карта курсов по безопасной разработке и ИБ – Виталий Пиков\">", "Twitter title"],
    ["<meta name=\"twitter:description\" content=\"Who each secure development and information security course is for, what to know in advance, what it teaches, how results are checked and in what order to take the materials.\">", "<meta name=\"twitter:description\" content=\"Для кого каждый курс по РБПО и информационной безопасности, что нужно знать заранее, чему научит, как проверяется результат и в каком порядке проходить материалы.\">", "Twitter description"],
    ["\"name\": \"Course map: secure development and information security\",\n    \"url\": \"https://pikov.expert/course-map.html\",\n    \"inLanguage\": \"en\",", "\"name\": \"Карта курсов по безопасной разработке и ИБ\",\n    \"url\": \"https://pikov.expert/ru/course-map.html\",\n    \"inLanguage\": \"ru\",", "structured data"],
    ["href=\"/ru/course-map.html\" aria-label=\"Switch the page to Russian\" title=\"Switch the page to Russian\"", "href=\"/course-map.html\" aria-label=\"Переключить страницу на английский язык\" title=\"Переключить страницу на английский язык\"", "language button"],
    ["class=\"brand brand-back\" href=\"https://pikov.expert/\"", "class=\"brand brand-back\" href=\"https://pikov.expert/ru/\"", "catalogue link"],
  ];

  let russian = english;
  for (const [before, after, label] of replacements) {
    russian = replaceOnce(russian, before, after, label);
  }
  return russian;
}

function buildCatalogueFallback(source) {
  const { categories, lectures } = parseCatalogue(source);
  const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const pair = (ru, en) => '<span data-l="ru">' + escape(ru) + '</span><span data-l="en">' + escape(en) + '</span>';
  const n = lectures.length;
  const ruLabel = n % 100 >= 11 && n % 100 <= 14 ? 'учебных материалов' : n % 10 === 1 ? 'учебный материал' : n % 10 >= 2 && n % 10 <= 4 ? 'учебных материала' : 'учебных материалов';
  const fallback = '<noscript><div class="catalog-fallback">' +
    '<p class="catalog-note">' + pair('Полный каталог доступен без JavaScript. Поиск и фильтры работают при его включении.', 'The complete catalogue is available without JavaScript. Enable JavaScript to use search and filters.') + '</p>' +
    categories.map(category => '<section id="cat-' + escape(category.id) + '"><h3>' + pair(category.name, category.nameEn) + '</h3><ul>' +
      lectures.filter(item => item.category === category.id).map(item => '<li><a href="' + escape(item.url) + '">' + pair(item.title, item.titleEn) + '</a><p>' + pair(item.description, item.descriptionEn) + '</p></li>').join('') + '</ul></section>').join('') + '</div></noscript>';
  if ((source.match(/<noscript>/g) || []).length !== 1) throw new Error('Expected one catalogue fallback');
  return source.replace(/(<b id="lectureCount">)[^<]*(<\/b>)/, '$1' + n + '$2')
    .replace(/<span id="lectureCountLabel">[\s\S]*?<\/span>(?:<span data-l="en">[\s\S]*?<\/span><\/span>)?/, '<span id="lectureCountLabel">' + pair(ruLabel, n === 1 ? 'teaching material' : 'teaching materials') + '</span>')
    .replace(/<noscript>[\s\S]*?<\/noscript>/, fallback);
}

const documents = [
  { source: sourcePath, target: sourcePath, build: buildCatalogueFallback },
  { source: sourcePath, target: targetPath, build: buildRussian },
  { source: courseMapSourcePath, target: courseMapTargetPath, build: buildRussianCourseMap },
];

let failed = false;
for (const document of documents) {
  const expected = document.build(fs.readFileSync(document.source, "utf8"));
  const relative = path.relative(rootDir, document.target).split(path.sep).join("/");
  if (mode === "--write") {
    fs.mkdirSync(path.dirname(document.target), { recursive: true });
    fs.writeFileSync(document.target, expected, "utf8");
    process.stdout.write(`ROOT LOCALES WRITE OK ${relative}\n`);
    continue;
  }
  if (!fs.existsSync(document.target)) {
    process.stderr.write(`ROOT LOCALES CHECK FAIL missing ${relative}\n`);
    failed = true;
    continue;
  }
  if (fs.readFileSync(document.target, "utf8") !== expected) {
    process.stderr.write(`ROOT LOCALES CHECK FAIL stale ${relative}\n`);
    failed = true;
    continue;
  }
  process.stdout.write(`ROOT LOCALES CHECK OK ${relative}\n`);
}
if (failed) process.exit(1);
