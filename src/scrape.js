const { config } = require('./config');
const { fetchText, sleep } = require('./http');
const { parseCards, parseExpectedCount, buildPageUrl } = require('./parse');
const {
  ensureSchema,
  startRun,
  finishRun,
  upsertConvocatorias,
  getPendingNotifications,
  markNotified,
  closePool,
} = require('./db');
const { notifyNewCards, notifySummary } = require('./telegram');

async function scrapeAllPages() {
  const byId = new Map();
  let expectedCount = null;
  let pagesFetched = 0;

  for (let page = 1; page <= config.maxPages; page++) {
    const url = buildPageUrl(config.listingUrl, page);
    console.log(`Fetching page ${page}: ${url}`);
    const html = await fetchText(url);
    pagesFetched += 1;

    if (page === 1) {
      expectedCount = parseExpectedCount(html);
      if (expectedCount != null) {
        console.log(`Expected count: ${expectedCount}`);
      }
    }

    const cards = parseCards(html);
    console.log(`Page ${page}: ${cards.length} cards`);
    if (cards.length === 0) break;

    for (const card of cards) {
      byId.set(card.externalId, card);
    }

    // If fewer than a full page, likely last page
    if (cards.length < 30) break;
    await sleep(config.requestDelayMs);
  }

  const cards = [...byId.values()];
  if (
    expectedCount != null &&
    cards.length !== expectedCount &&
    config.strictCount
  ) {
    throw new Error(
      `Count mismatch: scraped ${cards.length}, expected ${expectedCount}`
    );
  }

  if (expectedCount != null && cards.length !== expectedCount) {
    console.warn(
      `Warning: scraped ${cards.length} != expected ${expectedCount}`
    );
  }

  return { cards, pagesFetched, expectedCount };
}

async function main() {
  const started = Date.now();
  let runId = null;
  const stats = {
    pagesFetched: 0,
    cardsFound: 0,
    expectedCount: null,
    upserted: 0,
    deactivated: 0,
    notified: 0,
    skippedNotify: 0,
    success: false,
    errorMessage: null,
  };

  try {
    await ensureSchema();
    runId = await startRun();

    const { cards, pagesFetched, expectedCount } = await scrapeAllPages();
    stats.pagesFetched = pagesFetched;
    stats.cardsFound = cards.length;
    stats.expectedCount = expectedCount;

    const { upserted, deactivated, newCards } = await upsertConvocatorias(cards);
    stats.upserted = upserted;
    stats.deactivated = deactivated;

    console.log(
      `DB upserted=${upserted} new=${newCards.length} deactivated=${deactivated}`
    );

    const pending = await getPendingNotifications();
    if (pending.length > 0 && config.telegram.botToken) {
      try {
        const { notifiedIds, skipped } = await notifyNewCards(pending);
        await markNotified(notifiedIds);
        stats.notified = notifiedIds.length;
        stats.skippedNotify = skipped;
        console.log(`Telegram notified=${notifiedIds.length} skipped=${skipped}`);
      } catch (tgErr) {
        console.warn('Telegram notify failed:', tgErr.message);
        stats.errorMessage = `DB OK; Telegram: ${tgErr.message}`;
      }
    }

    stats.success = true;
    if (runId) await finishRun(runId, stats);

    try {
      await notifySummary(stats);
    } catch (tgErr) {
      console.warn('Summary Telegram failed:', tgErr.message);
    }

    console.log(`Done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  } catch (err) {
    stats.success = false;
    stats.errorMessage = err.message || String(err);
    console.error('Scrape failed:', err);
    if (runId) {
      try {
        await finishRun(runId, stats);
      } catch (_) {
        /* ignore */
      }
    }
    try {
      await notifySummary(stats);
    } catch (_) {
      /* ignore */
    }
    process.exitCode = 1;
  } finally {
    await closePool();
  }
}

main();
