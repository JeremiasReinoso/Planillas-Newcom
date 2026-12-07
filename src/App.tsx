import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { DashboardPage } from '@/pages/Dashboard/DashboardPage';
import { TorneosPage } from '@/pages/Torneos/TorneosPage';
import { EquiposPage } from '@/pages/Equipos/EquiposPage';
import { ListasBuenaFePage } from '@/pages/ListasBuenaFe/ListasBuenaFePage';
import { PartidosPage } from '@/pages/Partidos/PartidosPage';
import { PlanillasPage } from '@/pages/Planillas/PlanillasPage';

interface RouteMeta {
  title: string;
  subtitle: string;
}

const ROUTE_META: Record<string, RouteMeta> = {
  '/': {
    title: 'Panel principal',
    subtitle: 'Resumen operativo del torneo activo y estado del sistema',
  },
  '/torneos': {
    title: 'Torneos',
    subtitle: 'Gestión de temporadas, sedes y torneo activo',
  },
  '/equipos': {
    title: 'Equipos',
    subtitle: 'Registro por categoría (+40, +50, +60, +68) y rama',
  },
  '/listas-buena-fe': {
    title: 'Listas de buena fe',
    subtitle: 'Importación flexible desde Excel y validación de planteles',
  },
  '/partidos': {
    title: 'Partidos',
    subtitle: 'Selección manual de encuentros para confección de planillas',
  },
  '/planillas': {
    title: 'Planillas oficiales PDF',
    subtitle: 'Vista previa y exportación A4 sobre plantilla oficial',
  },
};

function AppRoutes() {
  const location = useLocation();
  const meta = ROUTE_META[location.pathname] ?? ROUTE_META['/'];

  return (
    <AppShell title={meta.title} subtitle={meta.subtitle}>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/torneos" element={<TorneosPage />} />
        <Route path="/equipos" element={<EquiposPage />} />
        <Route path="/listas-buena-fe" element={<ListasBuenaFePage />} />
        <Route path="/partidos" element={<PartidosPage />} />
        <Route path="/planillas" element={<PlanillasPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

export function App() {
  return (
    <HashRouter>
      <AppRoutes />
    </HashRouter>
  );
}

export default App;
