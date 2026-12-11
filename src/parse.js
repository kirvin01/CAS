const cheerio = require('cheerio');

const MONTHS = {
  ene: 0,
  feb: 1,
  mar: 2,
  abr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  ago: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dic: 11,
};

function cleanText(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractExternalId(url) {
  const match = String(url || '').match(/-(\d+)\.html(?:[?#]|$)/i);
  return match ? Number.parseInt(match[1], 10) : null;
}

function parseSueldoMonto(text) {
  const match = cleanText(text).replace(/\s/g, '').match(/([\d]+(?:[.,]\d+)?)/);
  if (!match) return null;
  const normalized = match[1].replace(',', '.');
  const n = Number.parseFloat(normalized);
  return Number.isFinite(n) ? n : null;
}

function parseVigenciaFecha(text) {
  const match = cleanText(text).match(/(\d{1,2})\s+([a-záéíóúñ]{3,})\s+(\d{4})/i);
  if (!match) return null;
  const day = Number.parseInt(match[1], 10);
  const monthKey = match[2]
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .slice(0, 3);
  const year = Number.parseInt(match[3], 10);
  const month = MONTHS[monthKey];
  if (month === undefined || !day || !year) return null;
  const d = new Date(Date.UTC(year, month, day));
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function itemMap($, article) {
  const map = {};
  $(article)
    .find('.convocatoria__info--grid .item')
    .each((_, item) => {
      const key = cleanText($(item).find('.item__title p').first().text()).toLowerCase();
      const value = cleanText($(item).find('.item__value').first().text());
      if (key) map[key] = value;
    });
  return map;
}

function parseExpectedCount(html) {
  const $ = cheerio.load(html);
  const text = cleanText($('body').text());
  const match = text.match(/Hay\s+(\d+)\s+vacante/i);
  return match ? Number.parseInt(match[1], 10) : null;
}

function parseCards(html) {
  const $ = cheerio.load(html);
  const cards = [];

  $('article.convocatoria').each((_, article) => {
    const titleAnchor = $(article).find('h2.convocatoria__title a').first();
    const detailAnchor = $(article).find('a.convocatoria__links__info').first();
    const detailUrl = cleanText(detailAnchor.attr('href') || titleAnchor.attr('href'));
    const externalId = extractExternalId(detailUrl);
    if (!externalId || !detailUrl) return;

    // Usar el texto completo del <p>: la fecha vive fuera del span interno
    // <span><span>Vigente hasta:</span> 10 nov 2026</span>
    const infoTexts = $(article)
      .find('.convocatoria__info > p')
      .map((__, p) => cleanText($(p).text()))
      .get()
      .filter(Boolean);

    const descripcion = infoTexts[0] || null;
    const vigenciaTexto =
      infoTexts.find((t) => /vigente\s*hasta/i.test(t)) ||
      infoTexts[1] ||
      null;

    const items = itemMap($, article);
    const sueldoTexto = items.sueldo || null;

    cards.push({
      externalId,
      titulo: cleanText(titleAnchor.text()),
      organizacion: cleanText($(article).find('.convocatoria__logo h3').first().text()) || null,
      tiempo: cleanText($(article).find('span.main__pills').first().text()) || null,
      descripcion,
      vigenciaTexto,
      vigenciaFecha: parseVigenciaFecha(vigenciaTexto || ''),
      sueldoTexto,
      sueldoMonto: parseSueldoMonto(sueldoTexto || ''),
      departamento: items.departamento || null,
      vacantes: items.vacantes ? Number.parseInt(items.vacantes, 10) || null : null,
      tipoContrato: items.contrato || null,
      detalleUrl: detailUrl,
      logoUrl: cleanText($(article).find('.convocatoria__logo img').attr('src')) || null,
    });
  });

  return cards;
}

function buildPageUrl(baseUrl, page) {
  const url = new URL(baseUrl);
  if (page <= 1) {
    url.searchParams.delete('page');
  } else {
    url.searchParams.set('page', String(page));
  }
  return url.toString();
}

module.exports = {
  parseCards,
  parseExpectedCount,
  buildPageUrl,
  extractExternalId,
};
