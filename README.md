# CAS

Scraper de convocatorias laborales (Cusco / Ingeniería de Sistemas) que guarda resultados en **SQL Server** y opcionalmente notifica por **Telegram**.

## Requisitos

- [Node.js](https://nodejs.org/) 18+ (probado con 22)
- SQL Server (p. ej. SQL Express) con acceso ODBC / autenticación SQL
- (Opcional) Bot de Telegram y chat destino

## Instalación

```bash
git clone https://github.com/TU_USUARIO/CAS.git
cd CAS
npm install
cp .env.example .env
```

Edita `.env` con tus credenciales de SQL Server y, si aplica, Telegram.

## Base de datos

Crea el esquema (requiere `sqlcmd` y acceso al servidor):

```bash
npm run schema
```

O ejecuta manualmente el script `sql/schema.sql` contra tu instancia.

El scraper también puede asegurar el esquema al arrancar si tu usuario tiene permisos.

## Uso

```bash
# Ejecutar scrape + upsert + notificaciones
npm run scrape

# Descubrir chat IDs del bot (después de /start al bot)
npm run telegram:setup
```

## Variables de entorno

| Variable | Descripción |
|---|---|
| `SQLSERVER_*` | Conexión a SQL Server |
| `LISTING_URL` | URL base del listado a scrapear |
| `CARRERA_ID` / `DEPARTAMENTO_FILTRO` | Filtros de negocio |
| `MAX_PAGES` | Tope de páginas a recorrer |
| `REQUEST_DELAY_MS` | Pausa entre páginas |
| `STRICT_COUNT` | Fallar si el conteo scraped ≠ esperado |
| `MAX_TELEGRAM_NEW` | Máximo de avisos nuevos por corrida |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | Notificaciones |

Nunca subas el archivo `.env` (está en `.gitignore`). Usa solo `.env.example` como plantilla.

## Estructura

```
CAS/
├── src/
│   ├── scrape.js          # Entrada principal
│   ├── config.js          # Configuración desde .env
│   ├── parse.js           # Parsing HTML
│   ├── http.js            # Fetch con timeout/delay
│   ├── db.js              # SQL Server (mssql + msnodesqlv8)
│   ├── telegram.js        # Notificaciones
│   └── telegram-setup.js  # Helper de chat IDs
├── sql/
│   └── schema.sql         # Tablas Convocatorias / ScrapeRuns
├── .env.example
└── package.json
```

## Licencia

[ISC](./LICENSE)
