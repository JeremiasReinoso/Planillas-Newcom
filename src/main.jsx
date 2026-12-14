import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { reconciliarVinculosEquiposListas } from './database/db';
import './styles/tokens.css';
import './styles/global.css';

reconciliarVinculosEquiposListas().catch(() => {});

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('No se encontró el elemento raíz #root en index.html.');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>
);
