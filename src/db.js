const sql = require('mssql');
const { config } = require('./config');

let pool;

function buildSqlConfig() {
  const sqlConfig = {
    server: config.sql.server,
    database: config.sql.database,
    options: {
      ...config.sql.options,
    },
    pool: {
      max: 5,
      min: 0,
      idleTimeoutMillis: 30000,
    },
  };

  if (config.sql.user) {
    sqlConfig.user = config.sql.user;
    sqlConfig.password = config.sql.password || '';
  } else {
    // Windows auth via ODBC driver
    sqlConfig.driver = 'msnodesqlv8';
    sqlConfig.options.trustedConnection = true;
  }

  return sqlConfig;
}

async function getPool() {
  if (pool) return pool;
  pool = await new sql.ConnectionPool(buildSqlConfig()).connect();
  return pool;
}

async function ensureSchema() {
  const p = await getPool();
  await p.request().batch(`
IF OBJECT_ID(N'dbo.Convocatorias', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.Convocatorias (
    Id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    ExternalId INT NOT NULL,
    Titulo NVARCHAR(500) NOT NULL,
    Organizacion NVARCHAR(300) NULL,
    Tiempo NVARCHAR(100) NULL,
    Descripcion NVARCHAR(MAX) NULL,
    VigenciaTexto NVARCHAR(100) NULL,
    VigenciaFecha DATE NULL,
    SueldoTexto NVARCHAR(50) NULL,
    SueldoMonto DECIMAL(12,2) NULL,
    Departamento NVARCHAR(100) NULL,
    Vacantes INT NULL,
    TipoContrato NVARCHAR(50) NULL,
    DetalleUrl NVARCHAR(1000) NOT NULL,
    LogoUrl NVARCHAR(1000) NULL,
    CarreraId INT NOT NULL CONSTRAINT DF_Conv_Carrera DEFAULT (18),
    DepartamentoFiltro NVARCHAR(50) NOT NULL CONSTRAINT DF_Conv_Dep DEFAULT (N'Cusco'),
    Activa BIT NOT NULL CONSTRAINT DF_Conv_Activa DEFAULT (1),
    NotifiedAt DATETIME2 NULL,
    FirstSeenAt DATETIME2 NOT NULL CONSTRAINT DF_Conv_First DEFAULT (SYSUTCDATETIME()),
    UpdatedAt DATETIME2 NOT NULL CONSTRAINT DF_Conv_Upd DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT UQ_Convocatorias_ExternalId UNIQUE (ExternalId)
  );
END;

IF OBJECT_ID(N'dbo.ScrapeRuns', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.ScrapeRuns (
    Id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    StartedAt DATETIME2 NOT NULL,
    FinishedAt DATETIME2 NULL,
    PagesFetched INT NULL,
    CardsFound INT NULL,
    ExpectedCount INT NULL,
    Upserted INT NULL,
    Deactivated INT NULL,
    Notified INT NULL,
    Success BIT NOT NULL CONSTRAINT DF_ScrapeRuns_Success DEFAULT (0),
    ErrorMessage NVARCHAR(MAX) NULL
  );
END;
`);
}

async function startRun() {
  const p = await getPool();
  const result = await p
    .request()
    .input('StartedAt', sql.DateTime2, new Date())
    .query(
      `INSERT INTO dbo.ScrapeRuns (StartedAt) OUTPUT INSERTED.Id VALUES (@StartedAt);`
    );
  return result.recordset[0].Id;
}

async function finishRun(runId, stats) {
  const p = await getPool();
  await p
    .request()
    .input('Id', sql.Int, runId)
    .input('FinishedAt', sql.DateTime2, new Date())
    .input('PagesFetched', sql.Int, stats.pagesFetched ?? null)
    .input('CardsFound', sql.Int, stats.cardsFound ?? null)
    .input('ExpectedCount', sql.Int, stats.expectedCount ?? null)
    .input('Upserted', sql.Int, stats.upserted ?? null)
    .input('Deactivated', sql.Int, stats.deactivated ?? null)
    .input('Notified', sql.Int, stats.notified ?? null)
    .input('Success', sql.Bit, stats.success ? 1 : 0)
    .input('ErrorMessage', sql.NVarChar(sql.MAX), stats.errorMessage ?? null)
    .query(`
UPDATE dbo.ScrapeRuns
SET FinishedAt=@FinishedAt,
    PagesFetched=@PagesFetched,
    CardsFound=@CardsFound,
    ExpectedCount=@ExpectedCount,
    Upserted=@Upserted,
    Deactivated=@Deactivated,
    Notified=@Notified,
    Success=@Success,
    ErrorMessage=@ErrorMessage
WHERE Id=@Id;
`);
}

async function upsertConvocatorias(cards) {
  const p = await getPool();
  const transaction = new sql.Transaction(p);
  await transaction.begin();

  try {
    const existing = await new sql.Request(transaction).query(
      `SELECT ExternalId, NotifiedAt FROM dbo.Convocatorias;`
    );
    const existingMap = new Map(
      existing.recordset.map((r) => [r.ExternalId, r.NotifiedAt])
    );

    let upserted = 0;
    const newCards = [];

    for (const card of cards) {
      const req = new sql.Request(transaction);
      req.input('ExternalId', sql.Int, card.externalId);
      req.input('Titulo', sql.NVarChar(500), card.titulo);
      req.input('Organizacion', sql.NVarChar(300), card.organizacion);
      req.input('Tiempo', sql.NVarChar(100), card.tiempo);
      req.input('Descripcion', sql.NVarChar(sql.MAX), card.descripcion);
      req.input('VigenciaTexto', sql.NVarChar(100), card.vigenciaTexto);
      req.input('VigenciaFecha', sql.Date, card.vigenciaFecha);
      req.input('SueldoTexto', sql.NVarChar(50), card.sueldoTexto);
      req.input('SueldoMonto', sql.Decimal(12, 2), card.sueldoMonto);
      req.input('Departamento', sql.NVarChar(100), card.departamento);
      req.input('Vacantes', sql.Int, card.vacantes);
      req.input('TipoContrato', sql.NVarChar(50), card.tipoContrato);
      req.input('DetalleUrl', sql.NVarChar(1000), card.detalleUrl);
      req.input('LogoUrl', sql.NVarChar(1000), card.logoUrl);
      req.input('CarreraId', sql.Int, config.carreraId);
      req.input('DepartamentoFiltro', sql.NVarChar(50), config.departamentoFiltro);

      await req.query(`
MERGE dbo.Convocatorias AS t
USING (SELECT @ExternalId AS ExternalId) AS s
ON t.ExternalId = s.ExternalId
WHEN MATCHED THEN UPDATE SET
  Titulo=@Titulo,
  Organizacion=@Organizacion,
  Tiempo=@Tiempo,
  Descripcion=@Descripcion,
  VigenciaTexto=@VigenciaTexto,
  VigenciaFecha=@VigenciaFecha,
  SueldoTexto=@SueldoTexto,
  SueldoMonto=@SueldoMonto,
  Departamento=@Departamento,
  Vacantes=@Vacantes,
  TipoContrato=@TipoContrato,
  DetalleUrl=@DetalleUrl,
  LogoUrl=@LogoUrl,
  CarreraId=@CarreraId,
  DepartamentoFiltro=@DepartamentoFiltro,
  Activa=1,
  UpdatedAt=SYSUTCDATETIME()
WHEN NOT MATCHED THEN INSERT (
  ExternalId, Titulo, Organizacion, Tiempo, Descripcion, VigenciaTexto, VigenciaFecha,
  SueldoTexto, SueldoMonto, Departamento, Vacantes, TipoContrato, DetalleUrl, LogoUrl,
  CarreraId, DepartamentoFiltro, Activa
) VALUES (
  @ExternalId, @Titulo, @Organizacion, @Tiempo, @Descripcion, @VigenciaTexto, @VigenciaFecha,
  @SueldoTexto, @SueldoMonto, @Departamento, @Vacantes, @TipoContrato, @DetalleUrl, @LogoUrl,
  @CarreraId, @DepartamentoFiltro, 1
);
`);

      upserted += 1;
      if (!existingMap.has(card.externalId)) {
        newCards.push(card);
      }
    }

    const ids = cards.map((c) => c.externalId);
    let deactivated = 0;
    if (ids.length > 0) {
      const deactivateReq = new sql.Request(transaction);
      const placeholders = ids.map((_, i) => {
        const name = `id${i}`;
        deactivateReq.input(name, sql.Int, ids[i]);
        return `@${name}`;
      });
      deactivateReq.input('CarreraId', sql.Int, config.carreraId);
      deactivateReq.input('DepartamentoFiltro', sql.NVarChar(50), config.departamentoFiltro);
      const deact = await deactivateReq.query(`
UPDATE dbo.Convocatorias
SET Activa=0, UpdatedAt=SYSUTCDATETIME()
WHERE CarreraId=@CarreraId
  AND DepartamentoFiltro=@DepartamentoFiltro
  AND Activa=1
  AND ExternalId NOT IN (${placeholders.join(',')});
SELECT @@ROWCOUNT AS Deactivated;
`);
      deactivated = deact.recordset[0]?.Deactivated ?? 0;
    }

    await transaction.commit();
    return { upserted, deactivated, newCards };
  } catch (err) {
    try {
      await transaction.rollback();
    } catch (_) {
      /* ignore */
    }
    throw err;
  }
}

async function getPendingNotifications() {
  const p = await getPool();
  const result = await p
    .request()
    .input('CarreraId', sql.Int, config.carreraId)
    .input('DepartamentoFiltro', sql.NVarChar(50), config.departamentoFiltro)
    .query(`
SELECT
  ExternalId AS externalId,
  Titulo AS titulo,
  Organizacion AS organizacion,
  Tiempo AS tiempo,
  Descripcion AS descripcion,
  VigenciaTexto AS vigenciaTexto,
  SueldoTexto AS sueldoTexto,
  Departamento AS departamento,
  Vacantes AS vacantes,
  TipoContrato AS tipoContrato,
  DetalleUrl AS detalleUrl
FROM dbo.Convocatorias
WHERE Activa=1
  AND NotifiedAt IS NULL
  AND CarreraId=@CarreraId
  AND DepartamentoFiltro=@DepartamentoFiltro
ORDER BY FirstSeenAt ASC;
`);
  return result.recordset;
}

async function markNotified(externalIds) {
  if (!externalIds.length) return;
  const p = await getPool();
  const req = p.request();
  const placeholders = externalIds.map((id, i) => {
    const name = `id${i}`;
    req.input(name, sql.Int, id);
    return `@${name}`;
  });
  await req.query(`
UPDATE dbo.Convocatorias
SET NotifiedAt=SYSUTCDATETIME()
WHERE ExternalId IN (${placeholders.join(',')});
`);
}

async function closePool() {
  if (pool) {
    await pool.close();
    pool = null;
  }
}

module.exports = {
  ensureSchema,
  startRun,
  finishRun,
  upsertConvocatorias,
  getPendingNotifications,
  markNotified,
  closePool,
};
