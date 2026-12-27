// Обратная ссылка в каталог: со страницы на русском – в русский каталог, с английской – в английский.
// Возвращает '' или описание нарушения. Образцы проверяет test-catalogue-link.mjs.
export const catalogueUrl = lang => (lang === 'ru' ? 'https://pikov.expert/ru/' : 'https://pikov.expert/');

export function catalogueLinkProblem(html) {
  const lang = html.match(/<html\b[^>]*\blang="([^"]+)"/i)?.[1];
  if (!lang) return 'у страницы не указан язык';
  const links = [...html.matchAll(/<a\b[^>]*>/gi)].map(m => m[0]).filter(tag => (tag.match(/\bclass="([^"]*)"/i)?.[1] || '').split(/\s+/).includes('brand-back'));
  if (!links.length) return 'нет ссылки brand-back';
  for (const tag of links) {
    const href = tag.match(/\bhref="([^"]*)"/i)?.[1];
    if (href !== catalogueUrl(lang)) return `brand-back ведёт на ${href}, со страницы lang="${lang}" нужно на ${catalogueUrl(lang)}`;
  }
  return '';
}
