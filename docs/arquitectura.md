# Arquitectura de Planillas Newcom

## Modelo Local-First

1. **Almacenamiento primario en dispositivo (`IndexedDB` + `Dexie.js`)**: cada computadora o tablet opera de forma autónoma sin requerir conexión permanente para consultar equipos, listas de buena fe, registrar partidos o generar PDFs.
2. **Sincronización remota (`Supabase PostgreSQL` + `Auth` + `RLS`)**: cuando existe conexión, una cola de cambios pendientes envía modificaciones locales y descarga cambios remotos con detección de conflictos para evitar sobrescrituras silenciosas.
3. **Importación Excel (`SheetJS Community Edition`)**: análisis flexible por hoja y mapeo explícito de columnas con vista previa antes de guardar.
4. **Generación de planillas (`pdf-lib`)**: superposición precisa de texto sobre la plantilla oficial PDF en tamaño A4, conservando íntegramente su diseño original. Ver referencia estructural en `docs/planilla-referencia.csv`.

## Plan de etapas

- **Etapa 1**: React + Vite + JavaScript (ES6+ y JSX), estructura de carpetas, diseño del dashboard, Git, GitHub Actions y GitHub Pages.
- **Etapa 2**: Esquema `Dexie.js` (IndexedDB) y administración de torneos.
- **Etapa 3**: Importador flexible de listas de buena fe desde Excel.
- **Etapa 4**: Administración de equipos, categorías, ramas, jugadores y responsables.
- **Etapa 5**: Selección manual de partidos y vinculación de listas.
- **Etapa 6**: Generador de planillas PDF sobre plantilla oficial A4.
- **Etapa 7**: Supabase Auth, RLS, sincronización multidispositivo y exportación/importación JSON.
- **Etapa 8**: PWA completa (Service Worker, Manifest, caché offline) y publicación en GitHub Pages.
