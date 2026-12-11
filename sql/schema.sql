IF DB_ID(N'CAS') IS NULL
BEGIN
  CREATE DATABASE CAS;
END
GO

USE CAS;
GO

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
END
GO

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
END
GO
