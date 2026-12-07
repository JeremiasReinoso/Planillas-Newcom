# Planillas Newcom

Sistema profesional **Local-First** y **PWA** para la administración de torneos de Newcom, gestión de listas de buena fe y generación automática de planillas oficiales en PDF listas para imprimir.

## Características principales

- **Operación Local-First**: funciona con y sin conexión a Internet mediante `IndexedDB` (`Dexie.js`) y sincronización multidispositivo con `Supabase` (PostgreSQL + Auth + RLS).
- **Importación flexible de Excel**: carga de listas de buena fe con `SheetJS Community Edition`, detección de encabezados, vista previa y validación de duplicados.
- **Planilla oficial intacta**: superposición exacta de datos sobre la plantilla oficial A4 con `pdf-lib`, sin alterar cuadros, columnas ni espacios de firma.
- **Tecnologías gratuitas**: React, Vite, TypeScript, CSS moderno, Dexie.js, SheetJS CE, pdf-lib y Supabase Free Tier.

## Requisitos previos

- Node.js 20+ (probado con v24)
- npm 10+

## Instalación y desarrollo

```bash
npm install
npm run dev
```

## Verificación de compilación

```bash
npm run typecheck
npm run build
```

## Estructura del proyecto

```text
Planillas-Newcom/
├── public/
│   ├── icons/
│   ├── plantillas/       # Aquí se alojará planilla-oficial.pdf (Etapa 5)
│   └── manifest.json
├── src/
│   ├── components/       # Layout y componentes reutilizables de interfaz
│   ├── pages/            # Dashboard, Torneos, Equipos, ListasBuenaFe, Partidos, Planillas
│   ├── database/         # Esquema Dexie.js / IndexedDB (Etapa 2)
│   ├── services/         # Lógica de negocio y respaldos JSON
│   ├── imports/          # Analizador e importador Excel (Etapa 3)
│   ├── pdf/              # Coordenadas y generador pdf-lib (Etapa 5)
│   ├── synchronization/  # Cola local y sync con Supabase (Etapa 6)
│   ├── hooks/            # Hooks React (ej. estado de red)
│   ├── types/            # Tipos de dominio TypeScript
│   ├── utils/            # Utilidades compartidas
│   └── styles/           # Tokens y CSS global
├── docs/                 # Documentación técnica y referencia de planilla
└── supabase/             # Migraciones SQL y políticas RLS (Etapa 6)
```

## Estado del desarrollo

- [x] **Etapa 1**: Proyecto React + Vite + TypeScript, estructura modular, dashboard profesional y repositorio Git.
- [ ] **Etapa 2**: Base local IndexedDB, torneos, categorías, ramas y equipos.
- [ ] **Etapa 3**: Importador flexible de listas de buena fe desde Excel.
- [ ] **Etapa 4**: Administración manual de partidos.
- [ ] **Etapa 5**: Generador PDF sobre plantilla oficial.
- [ ] **Etapa 6**: Supabase Auth, RLS, sincronización multidispositivo y respaldo JSON.
- [ ] **Etapa 7**: Configuración PWA completa, pruebas offline y publicación.
