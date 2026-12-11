const { config } = require('./config');
const { sleep } = require('./http');

const TG_MAX = 3900; // margen bajo el límite 4096 de Telegram

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function shortDesc(text, max = 160) {
  const t = cleanOneLine(text);
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}

function cleanOneLine(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatCardBlock(card, index, total) {
  const n = String(index).padStart(2, '0');
  const totalPad = String(total).padStart(2, '0');
  const lines = [
    `━━━━━━━━━━━━━━━━━━━━`,
    `📌 <b>${n}/${totalPad}</b>  ${escapeHtml(card.organizacion || 'Sin organización')}`,
    ``,
    `🧾 <b>${escapeHtml(card.titulo || 'Sin título')}</b>`,
  ];

  if (card.tiempo) {
    lines.push(`⏳ ${escapeHtml(card.tiempo)}`);
  }
  if (card.vigenciaTexto) {
    lines.push(`📅 ${escapeHtml(card.vigenciaTexto)}`);
  }
  if (card.descripcion) {
    lines.push(`🎓 ${escapeHtml(shortDesc(card.descripcion))}`);
  }

  lines.push(``);
  lines.push(
    [
      card.sueldoTexto ? `💰 ${escapeHtml(card.sueldoTexto)}` : null,
      card.vacantes != null ? `👥 ${escapeHtml(String(card.vacantes))} vac.` : null,
      card.tipoContrato ? `📑 ${escapeHtml(card.tipoContrato)}` : null,
      card.departamento ? `📍 ${escapeHtml(card.departamento)}` : null,
    ]
      .filter(Boolean)
      .join('   ')
  );

  if (card.detalleUrl) {
    lines.push(`🔗 <a href="${escapeHtml(card.detalleUrl)}">Ver detalle</a>`);
  }

  return lines.join('\n');
}

function formatDigestHeader(count, part, parts) {
  const partLabel = parts > 1 ? `  ·  parte ${part}/${parts}` : '';
  return [
    `🚨 <b>Nuevas convocatorias</b>${partLabel}`,
    ` Cusco  ·  Ing. de Sistemas`,
    `📦 ${count} oferta${count === 1 ? '' : 's'} pendiente${count === 1 ? '' : 's'}`,
    ``,
  ].join('\n');
}

function formatDigestFooter() {
  return [
    `━━━━━━━━━━━━━━━━━━━━`,
    `✅ Solo se avisan ofertas nuevas en próximas corridas.`,
  ].join('\n');
}

function buildDigestMessages(cards) {
  if (!cards.length) return [];

  const blocks = cards.map((card, i) => formatCardBlock(card, i + 1, cards.length));
  const headerPrototype = formatDigestHeader(cards.length, 1, 1);
  const footer = formatDigestFooter();

  // Empaqueta bloques completos sin cortar una card a la mitad
  const chunks = [];
  let currentBlocks = [];
  let currentLen = 0;

  const measure = (hdr, blks) =>
    hdr.length + blks.join('\n\n').length + (blks.length ? 2 : 0) + 2 + footer.length;

  for (const block of blocks) {
    const trial = [...currentBlocks, block];
    const hdr = formatDigestHeader(cards.length, 1, 1);
    if (measure(hdr, trial) <= TG_MAX || currentBlocks.length === 0) {
      currentBlocks = trial;
      currentLen = measure(hdr, trial);
      continue;
    }
    chunks.push(currentBlocks);
    currentBlocks = [block];
    currentLen = measure(hdr, currentBlocks);
  }
  if (currentBlocks.length) chunks.push(currentBlocks);

  return chunks.map((blks, idx) => {
    const header = formatDigestHeader(cards.length, idx + 1, chunks.length);
    return [header, blks.join('\n\n'), footer].join('\n');
  });
}

async function sendTelegramMessage(text) {
  const { botToken, chatId } = config.telegram;
  if (!botToken || !chatId) {
    throw new Error('TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID no configurados');
  }

  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        throw new Error(data.description || `Telegram error HTTP ${res.status}`);
      }
      return data;
    } catch (err) {
      lastError = err;
      await sleep(400 * attempt);
    }
  }
  throw lastError;
}

async function notifyNewCards(cards, { max = config.maxTelegramNew } = {}) {
  const toSend = cards.slice(0, max);
  if (!toSend.length) {
    return { notifiedIds: [], skipped: Math.max(0, cards.length), messagesSent: 0 };
  }

  const messages = buildDigestMessages(toSend);
  for (const msg of messages) {
    await sendTelegramMessage(msg);
    await sleep(400);
  }

  return {
    notifiedIds: toSend.map((c) => c.externalId),
    skipped: Math.max(0, cards.length - toSend.length),
    messagesSent: messages.length,
  };
}

async function notifySummary(summary) {
  // Si ya se envió el digest de nuevas, el resumen va corto aparte solo si no hubo notificaciones
  // o si hubo error. Cuando hay notificaciones, el digest ya explica el lote.
  if (summary.notified > 0 && summary.success && !summary.errorMessage) {
    return;
  }

  const icon = summary.success ? '✅' : '❌';
  const text = [
    `${icon} <b>Resumen scrape CAS</b>`,
    `📍 ${escapeHtml(config.departamentoFiltro)}  ·  🎓 carrera ${config.carreraId}`,
    `📄 Páginas: ${summary.pagesFetched ?? 0}`,
    `📦 Encontradas: ${summary.cardsFound ?? 0}` +
      (summary.expectedCount != null ? ` / ${summary.expectedCount}` : ''),
    `💾 Upsert: ${summary.upserted ?? 0}`,
    `🔔 Notificadas: ${summary.notified ?? 0}` +
      (summary.skippedNotify ? ` (omitidas ${summary.skippedNotify})` : ''),
    `💤 Desactivadas: ${summary.deactivated ?? 0}`,
    summary.success
      ? `🟢 Estado: OK`
      : `🔴 Estado: ERROR\n${escapeHtml(summary.errorMessage || '')}`,
  ].join('\n');

  await sendTelegramMessage(text);
}

module.exports = {
  notifyNewCards,
  notifySummary,
  sendTelegramMessage,
  buildDigestMessages,
  formatCardBlock,
};
