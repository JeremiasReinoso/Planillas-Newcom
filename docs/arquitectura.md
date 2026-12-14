# Arquitectura de Planillas Newcom

## Modelo Local-First

1. **Almacenamiento primario en dispositivo (`IndexedDB` + `Dexie.js`)**: cada computadora o tablet opera de forma autónoma sin requerir conexión permanente para consultar equipos, listas de buena fe, registrar partidos o generar PDFs.
2. **Sincronización remota (`Supabase PostgreSQL` + `Auth` + `RLS`)**: cuando existe conexión, una cola de cambios pendientes envía modificaciones locales y descarga cambios remotos con detección de conflictos para evitar sobrescrituras silenciosas.
3. **Importación Excel (`SheetJS Community Edition`)**: análisis flexible por hoja y mapeo explícito de columnas con vista previa antes de guardar.
4. **Generación de planillas oficiales (`JSZip` + `PLANILLA DE JUEGO (BLANCO).xlsx`)**: escritura quirúrgica exclusivamente en las celdas del recuadro `EQUIPOS` (`BJ27:BW54`) del archivo Excel oficial `public/plantillas/PLANILLA DE JUEGO (BLANCO).xlsx`, preservando byte a byte el diseño, estilos, bordes, dimensiones, dibujos y sectores restantes.

## Estado de implementación

- **Etapa 1**: React + Vite + JavaScript (ES6+ y JSX), estructura de carpetas, diseño del dashboard, Git, GitHub Actions y GitHub Pages.
- **Etapa 2**: Esquema `Dexie.js` (IndexedDB) en `src/database/db.js` y administración de torneos en `src/services/torneosService.js` y `src/pages/Torneos/TorneosPage.jsx`.
- **Etapa 3 y 4**: Gestión centralizada de equipos, jugadores y listas de buena fe (manual, Excel, PDF, Word, foto/OCR y exportación `.xlsx`) en `src/imports/`, `src/services/equiposService.js`, `src/services/listasService.js` y `src/pages/Equipos/`.
- **Etapa 5**: Selección manual de partidos y vinculación de listas en `src/services/partidosService.js` y `src/pages/Partidos/PartidosPage.jsx`.
- **Etapa 6**: Generador de planillas PDF A4 en `src/pdf/planillaGenerator.js`, `src/pdf/planillaCoordinates.js` y `src/pages/Planillas/PlanillasPage.jsx` (soporta `public/plantillas/planilla-oficial.pdf` o plantilla PDF cargada en IndexedDB + formato base A4).
- **Etapa 7**: Esquema SQL con RLS en `supabase/schema.sql`, cliente/cola/sincronización con detección de conflictos en `src/synchronization/`, respaldos JSON en `src/services/backupService.js` y `src/pages/Sincronizacion/SincronizacionPage.jsx`.
- **Etapa 8**: PWA completa con `vite-plugin-pwa` (Service Worker Workbox + `public/manifest.json`) configurada en `vite.config.js` para `/Planillas-Newcom/`.
