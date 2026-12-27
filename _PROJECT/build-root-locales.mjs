import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.dirname(projectDir);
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

// Оба языка карты курсов едут в разметке парами <span data-l>: английская карта лежит
// в корне, русская – под /ru/. Здесь переводится только то, что различается между
// документами: голова, канонический адрес, язык корневого элемента и ссылка
// переключателя. Главные страницы собирает home/build.py.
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

const documents = [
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
