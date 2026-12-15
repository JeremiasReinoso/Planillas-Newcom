import { useEffect, useState } from 'react';
import {
  Cloud,
  Download,
  Upload,
  RefreshCw,
  LogIn,
  LogOut,
  UserPlus,
  AlertTriangle,
  Database,
} from 'lucide-react';
import { useAppSummary } from '@/hooks/useAppSummary';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { descargarRespaldoJson, importarRespaldoJson } from '@/services/backupService';
import {
  getSupabaseConfig,
  saveLocalSupabaseConfig,
} from '@/synchronization/supabaseClient';
import {
  cerrarSesion,
  iniciarSesionEmail,
  obtenerEstadoSincronizacion,
  obtenerSesionActual,
  registrarUsuarioEmail,
  resolverConflicto,
  sincronizarAhora,
} from '@/synchronization/syncService';
import { SYNC_STATUS_LABELS } from '@/utils/constants';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AlertBanner } from '@/components/ui/AlertBanner';

export function SincronizacionPage() {
  const { isOnline } = useNetworkStatus();
  const summary = useAppSummary();

  const [configState, setConfigState] = useState(() => getSupabaseConfig());
  const [urlInput, setUrlInput] = useState(configState.url);
  const [anonKeyInput, setAnonKeyInput] = useState(configState.anonKey);

  const [session, setSession] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [conflictos, setConflictos] = useState([]);
  const [modoImportacion, setModoImportacion] = useState('combinar');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const refrescarEstado = async () => {
    const cfg = getSupabaseConfig();
    setConfigState(cfg);
    try {
      const [syncInfo, currentSession] = await Promise.all([
        obtenerEstadoSincronizacion(),
        obtenerSesionActual(),
      ]);
      setConflictos(syncInfo.conflictos ?? []);
      setSession(currentSession);
    } catch {
      setSession(null);
    }
  };

  useEffect(() => {
    refrescarEstado();
  }, []);

  const handleSaveSupabaseConfig = async (event) => {
    event.preventDefault();
    saveLocalSupabaseConfig(urlInput, anonKeyInput);
    await refrescarEstado();
    setFeedback({
      tone: 'success',
      message: 'Configuración pública de Supabase actualizada en este navegador.',
    });
  };

  const handleAuth = async (mode) => {
    setBusy(true);
    setFeedback(null);
    try {
      if (mode === 'login') {
        await iniciarSesionEmail(email, password);
        setFeedback({ tone: 'success', message: 'Sesión iniciada correctamente.' });
      } else {
        await registrarUsuarioEmail(email, password);
        setFeedback({
          tone: 'info',
          message: 'Registro enviado. Verifique su correo si Supabase requiere confirmación.',
        });
      }
      await refrescarEstado();
    } catch (err) {
      setFeedback({ tone: 'danger', message: err?.message || 'Error de autenticación.' });
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    await cerrarSesion();
    await refrescarEstado();
    setFeedback({ tone: 'info', message: 'Sesión cerrada. El sistema continúa operando localmente.' });
  };

  const handleSyncNow = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await sincronizarAhora();
      await refrescarEstado();
      if (res.errores.length > 0) {
        setFeedback({
          tone: 'warning',
          message: `Sincronización parcial: ${res.enviados} enviados, ${res.recibidos} recibidos. Errores: ${res.errores[0]}`,
        });
      } else {
        setFeedback({
          tone: 'success',
          message: `Sincronización completa: ${res.enviados} enviado(s), ${res.recibidos} recibido(s), ${res.conflictos.length} conflicto(s).`,
        });
      }
    } catch (err) {
      setFeedback({ tone: 'danger', message: err?.message || 'No se pudo sincronizar.' });
    } finally {
      setBusy(false);
    }
  };

  const handleResolveConflict = async (conflictoId, decision) => {
    setBusy(true);
    setFeedback(null);
    try {
      await resolverConflicto(conflictoId, decision);
      await refrescarEstado();
      setFeedback({
        tone: 'success',
        message: `Conflicto resuelto conservando la versión ${decision === 'local' ? 'local' : 'remota'}.`,
      });
    } catch (err) {
      setFeedback({ tone: 'danger', message: err?.message || 'No se pudo resolver el conflicto.' });
    } finally {
      setBusy(false);
    }
  };

  const handleExportJson = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await descargarRespaldoJson();
      setFeedback({
        tone: 'success',
        message: 'Respaldo JSON descargado con todos los torneos, equipos, listas y partidos.',
      });
    } catch (err) {
      setFeedback({ tone: 'danger', message: err?.message || 'No se pudo exportar el respaldo.' });
    } finally {
      setBusy(false);
    }
  };

  const handleImportJson = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (
      modoImportacion === 'reemplazar' &&
      !window.confirm('El modo "Reemplazar" borrará los datos locales actuales antes de restaurar. ¿Continuar?')
    ) {
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const text = await file.text();
      const resumen = await importarRespaldoJson(text, { modo: modoImportacion });
      setFeedback({
        tone: 'success',
        message: `Respaldo importado: ${resumen.torneos} torneo(s), ${resumen.equipos} equipo(s), ${resumen.listasBuenaFe} lista(s) y ${resumen.partidos} partido(s).`,
      });
    } catch (err) {
      setFeedback({ tone: 'danger', message: err?.message || 'No se pudo importar el respaldo.' });
    } finally {
      setBusy(false);
      event.target.value = '';
    }
  };

  return (
    <div className="page-stack">
      <AlertBanner
        tone={feedback?.tone}
        message={feedback?.message}
        onClose={() => setFeedback(null)}
      />

      <div className="two-col-grid--equal">
        <section className="panel" aria-label="Respaldos JSON Local-First">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Respaldo e intercambio JSON</h2>
              <p className="panel-subtitle">
                Exporte o restaure torneos completos entre dispositivos incluso sin Internet
              </p>
            </div>
            <Database size={18} color="var(--color-text-muted)" aria-hidden="true" />
          </div>
          <div className="panel-body page-stack">
            <div className="form-field">
              <label htmlFor="modo-importacion" className="form-label">
                Modo al importar archivo JSON
              </label>
              <select
                id="modo-importacion"
                className="form-select"
                value={modoImportacion}
                onChange={(e) => setModoImportacion(e.target.value)}
              >
                <option value="combinar">Combinar y actualizar por syncId (conserva existentes)</option>
                <option value="reemplazar">Reemplazar toda la base local</option>
              </select>
            </div>

            <div className="form-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleExportJson}
                disabled={busy}
              >
                <Download size={16} />
                <span>Exportar respaldo JSON</span>
              </button>

              <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                <Upload size={16} />
                <span>Importar respaldo JSON</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportJson}
                  style={{ display: 'none' }}
                />
              </label>
            </div>
          </div>
        </section>

        <section className="panel" aria-label="Estado de sincronización con Supabase">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Estado de sincronización remota</h2>
              <p className="panel-subtitle">Cola local IndexedDB + Supabase PostgreSQL con RLS</p>
            </div>
            <Cloud size={18} color="var(--color-text-muted)" aria-hidden="true" />
          </div>
          <div className="panel-body page-stack">
            <table className="system-status-table">
              <tbody>
                <tr>
                  <th>Conectividad</th>
                  <td>
                    <StatusBadge
                      tone={isOnline ? 'success' : 'neutral'}
                      label={isOnline ? 'En línea' : 'Sin conexión'}
                    />
                  </td>
                </tr>
                <tr>
                  <th>Estado sync</th>
                  <td>
                    <StatusBadge
                      tone={
                        summary.estadoSincronizacion === 'conflicto'
                          ? 'warning'
                          : summary.estadoSincronizacion === 'sincronizado'
                            ? 'success'
                            : 'info'
                      }
                      label={
                        SYNC_STATUS_LABELS[summary.estadoSincronizacion] ??
                        summary.estadoSincronizacion
                      }
                    />
                  </td>
                </tr>
                <tr>
                  <th>Cambios en cola local</th>
                  <td className="tabular-nums">{summary.pendientesSincronizacion}</td>
                </tr>
                <tr>
                  <th>Última sincronización</th>
                  <td>
                    {summary.lastSyncAt
                      ? new Date(summary.lastSyncAt).toLocaleString('es-AR')
                      : 'Nunca'}
                  </td>
                </tr>
              </tbody>
            </table>

            <div className="form-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleSyncNow}
                disabled={busy || !configState.configured || !session || !isOnline}
              >
                <RefreshCw size={16} />
                <span>Sincronizar ahora</span>
              </button>
            </div>
          </div>
        </section>
      </div>

      {conflictos.length > 0 ? (
        <section className="panel" aria-label="Resolución de conflictos">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">Conflictos de sincronización ({conflictos.length})</h3>
              <p className="panel-subtitle">
                Elija explícitamente qué versión conservar para evitar sobrescrituras silenciosas
              </p>
            </div>
            <AlertTriangle size={18} color="var(--color-amber)" aria-hidden="true" />
          </div>
          <div className="panel-body table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Entidad</th>
                  <th>Versión local</th>
                  <th>Versión remota</th>
                  <th>Decisión</th>
                </tr>
              </thead>
              <tbody>
                {conflictos.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <strong>{c.entidad}</strong>
                      <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>
                        {c.syncId}
                      </div>
                    </td>
                    <td>{c.localPayload?.updatedAt || '—'}</td>
                    <td>{c.remotePayload?.updated_at || '—'}</td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleResolveConflict(c.id, 'local')}
                          disabled={busy}
                        >
                          Conservar local
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => handleResolveConflict(c.id, 'remoto')}
                          disabled={busy}
                        >
                          Usar remoto
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <div className="two-col-grid--equal">
        <section className="panel" aria-label="Configuración pública de Supabase">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">Conexión Supabase (pública)</h3>
              <p className="panel-subtitle">
                Solo URL del proyecto y Publishable / Anon Key pública (protegida con políticas RLS en supabase/schema.sql)
              </p>
            </div>
          </div>
          <div className="panel-body">
            {configState.source === 'env' ? (
              <AlertBanner
                tone="info"
                message="La URL y la clave pública están configuradas mediante variables de entorno Vite (.env.local / .env)."
              />
            ) : (
              <form onSubmit={handleSaveSupabaseConfig} className="page-stack">
                <div className="form-field">
                  <label htmlFor="sb-url" className="form-label">
                    Supabase Project URL
                  </label>
                  <input
                    id="sb-url"
                    type="url"
                    className="form-input"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://xxxxx.supabase.co"
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="sb-anon" className="form-label">
                    Supabase Publishable / Anon Key (nunca ingresar secret ni service_role)
                  </label>
                  <input
                    id="sb-anon"
                    type="text"
                    className="form-input"
                    value={anonKeyInput}
                    onChange={(e) => setAnonKeyInput(e.target.value)}
                    placeholder="sb_publishable_... o eyJhbGciOi..."
                  />
                </div>
                <div className="form-actions">
                  <button type="submit" className="btn btn-secondary">
                    Guardar configuración local
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>

        <section className="panel" aria-label="Autenticación de usuario">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">Cuenta de sincronización (Supabase Auth)</h3>
              <p className="panel-subtitle">
                Cada usuario solo accede a sus propios torneos mediante Row Level Security
              </p>
            </div>
          </div>
          <div className="panel-body">
            {!configState.configured ? (
              <div className="empty-state">
                Configure primero la URL y la Anon Key pública de Supabase para habilitar el inicio de sesión.
              </div>
            ) : session ? (
              <div className="page-stack">
                <AlertBanner
                  tone="success"
                  message={`Sesión activa como ${session.user?.email ?? 'usuario autenticado'}.`}
                />
                <div className="form-actions">
                  <button type="button" className="btn btn-secondary" onClick={handleLogout}>
                    <LogOut size={16} />
                    <span>Cerrar sesión</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="page-stack">
                <div className="form-field">
                  <label htmlFor="auth-email" className="form-label">
                    Correo electrónico
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    className="form-input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="mesa@club.org"
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="auth-pass" className="form-label">
                    Contraseña
                  </label>
                  <input
                    id="auth-pass"
                    type="password"
                    className="form-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                <div className="form-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => handleAuth('login')}
                    disabled={busy || !email || !password}
                  >
                    <LogIn size={16} />
                    <span>Iniciar sesión</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => handleAuth('signup')}
                    disabled={busy || !email || !password}
                  >
                    <UserPlus size={16} />
                    <span>Crear cuenta</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
