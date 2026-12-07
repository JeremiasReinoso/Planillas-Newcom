# Arquitectura de Planillas Newcom

## Modelo Local-First

1. **Almacenamiento primario en dispositivo (`IndexedDB` + `Dexie.js`)**: cada computadora o tablet opera de forma autónoma sin requerir conexión permanente para consultar equipos, listas de buena fe, registrar partidos o generar PDFs.
2. **Sincronización remota (`Supabase PostgreSQL` + `Auth` + `RLS`)**: cuando existe conexión, una cola de cambios pendientes envía modificaciones locales y descarga cambios remotos con detección de conflictos por versión/marca temporal.
3. **Importación Excel (`SheetJS Community Edition`)**: análisis flexible por hoja y mapeo explícito de columnas con vista previa previa a guardar.
4. **Generación de planillas (`pdf-lib`)**: superposición precisa de texto sobre la plantilla oficial PDF en tamaño A4, conservando íntegramente su diseño original. Ver referencia estructural en `docs/planilla-referencia.csv`.

## Plan de etapas

- **Etapa 1**: Base React + Vite + TypeScript, estructura modular, dashboard y Git.
- **Etapa 2**: Esquema Dexie.js, torneos, categorías, ramas y equipos.
- **Etapa 3**: Importador flexible de listas de buena fe desde Excel.
- **Etapa 4**: Selección manual de partidos y vinculación de listas.
- **Etapa 5**: Análisis de plantilla oficial PDF, mapeo de coordenadas y exportación A4.
- **Etapa 6**: Esquema Supabase, RLS, Auth, cola de sincronización y respaldo JSON.
- **Etapa 7**: PWA completa (Service Worker, caché offline) y despliegue estático.
