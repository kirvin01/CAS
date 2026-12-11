require('dotenv').config();

function intEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : fallback;
}

function boolEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(raw).toLowerCase());
}

const config = {
  sql: {
    server: process.env.SQLSERVER_SERVER || 'localhost\\SQLEXPRESS',
    database: process.env.SQLSERVER_DATABASE || 'CAS',
    user: process.env.SQLSERVER_USER || undefined,
    password: process.env.SQLSERVER_PASSWORD || undefined,
    options: {
      encrypt: boolEnv('SQLSERVER_ENCRYPT', true),
      trustServerCertificate: boolEnv('SQLSERVER_TRUST_CERT', true),
      enableArithAbort: true,
    },
  },
  listingUrl:
    process.env.LISTING_URL ||
    'https://www.convocatoriasdetrabajo.com/buscar-trabajos-en-CUSCO-7.html?carrera=18&contrato=&nivel_estudios=0&sort=',
  carreraId: intEnv('CARRERA_ID', 18),
  departamentoFiltro: process.env.DEPARTAMENTO_FILTRO || 'Cusco',
  maxPages: intEnv('MAX_PAGES', 100),
  requestDelayMs: intEnv('REQUEST_DELAY_MS', 500),
  requestTimeoutMs: intEnv('REQUEST_TIMEOUT_MS', 20000),
  strictCount: boolEnv('STRICT_COUNT', false),
  maxTelegramNew: intEnv('MAX_TELEGRAM_NEW', 20),
  telegram: {
    botToken: process.env.TELEGRAM_BOT_TOKEN || '',
    chatId: process.env.TELEGRAM_CHAT_ID || '',
  },
  userAgent:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
};

module.exports = { config };
