# Planillas Newcom

Sistema web profesional **Local-First** y **PWA** desarrollado exclusivamente en **JavaScript ES6+**, **JSX**, **React**, **Vite** y **CSS3** para la administración de torneos de Newcom, gestión de listas de buena fe y generación automática de planillas oficiales en PDF listas para imprimir.

## Características principales

- **JavaScript puro (sin TypeScript)**: todo el proyecto utiliza archivos `.js`, `.jsx`, `.css` y `.json`.
- **Operación Local-First**: funciona con y sin conexión a Internet mediante `IndexedDB` (`Dexie.js`) y sincronización multidispositivo con `Supabase` (PostgreSQL + Auth + RLS).
- **Importación flexible de Excel**: carga de listas de buena fe con `SheetJS Community Edition`, selección de hoja, mapeo de columnas, vista previa y validación de duplicados.
- **Planilla oficial intacta**: superposición exacta de datos sobre la plantilla oficial A4 con `pdf-lib`, conservando formato, dimensiones, casilleros y posiciones originales.
- **Compatible con GitHub Pages**: configurado con `base: '/Planillas-Newcom/'` en Vite, enrutamiento con `HashRouter` y despliegue automático con GitHub Actions.

## Requisitos previos

- Node.js 20+
- npm 10+

## Instalación y desarrollo

```bash
npm install
npm run dev
```

Con `base: '/Planillas-Newcom/'`, el servidor de desarrollo local sirve la aplicación en:

`http://localhost:5173/Planillas-Newcom/`

## Compilación y vista previa local

```bash
npm run build
npm run preview
```

## Publicación en GitHub Pages

El repositorio incluye el flujo automático [deploy.yml](.github/workflows/deploy.yml) para publicar la carpeta `dist/` en cada push a la rama `main`:

1. Subir los cambios a la rama `main` en GitHub.
2. En el repositorio de GitHub, ir a **Settings > Pages**.
3. En **Build and deployment > Source**, seleccionar **GitHub Actions**.
4. La aplicación quedará publicada en `https://USUARIO.github.io/Planillas-Newcom/`.

## Estructura del proyecto

```text
Planillas-Newcom/
├── .github/
│   └── workflows/
│       └── deploy.yml    # Publicación automática en GitHub Pages
├── public/
│   ├── icons/
│   ├── plantillas/       # Plantilla oficial PDF (Etapa 6)
│   └── manifest.json
├── src/
│   ├── components/       # Layout y componentes reutilizables (.jsx)
│   ├── pages/            # Dashboard, Torneos, Equipos (equipos, jugadores y listas), Partidos, Planillas, Sincronizacion (.jsx)
│   ├── database/         # Esquema Dexie.js / IndexedDB (Etapa 2)
│   ├── services/         # Lógica de negocio y respaldos JSON
│   ├── imports/          # Analizador e importador Excel (Etapa 3)
│   ├── pdf/              # Coordenadas y generador pdf-lib (Etapa 6)
│   ├── synchronization/  # Cola local y sync con Supabase (Etapa 7)
│   ├── hooks/            # Hooks React (.js)
│   ├── utils/            # Constantes y utilidades (.js)
│   ├── styles/           # Tokens y CSS3 global (.css)
│   ├── App.jsx
│   └── main.jsx
├── docs/                 # Documentación técnica y referencia de planilla
├── supabase/             # Esquema SQL y políticas RLS (Etapa 7)
├── index.html
├── package.json
├── vite.config.js
└── README.md
```

## Etapas de desarrollo

- [x] **Etapa 1**: React + Vite + JavaScript, estructura de carpetas, diseño del dashboard, Git y GitHub Actions/Pages.
- [x] **Etapa 2**: IndexedDB (`Dexie.js`) y administración de torneos.
- [x] **Etapa 3**: Importación de listas de buena fe desde Excel.
- [x] **Etapa 4**: Administración de equipos y jugadores.
- [x] **Etapa 5**: Selección manual de partidos.
- [x] **Etapa 6**: Generador de planillas PDF sobre plantilla oficial.
- [x] **Etapa 7**: Supabase Auth, RLS, sincronización multidispositivo y respaldos JSON.
- [x] **Etapa 8**: PWA completa, funcionamiento offline y verificación final en GitHub Pages.
