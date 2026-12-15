import { createClient } from '@supabase/supabase-js';

let cachedClient = null;
let cachedSignature = '';

const STORAGE_URL_KEY = 'planillas_newcom_supabase_url';
const STORAGE_ANON_KEY = 'planillas_newcom_supabase_anon_key';

/**
 * Lee la configuración pública de Supabase desde variables de entorno Vite
 * (soporta VITE_SUPABASE_PUBLISHABLE_KEY o VITE_SUPABASE_ANON_KEY)
 * o desde configuración local del navegador (solo URL y clave pública).
 */
export function getSupabaseConfig() {
  const envUrl = String(import.meta.env.VITE_SUPABASE_URL ?? '').trim();
  const envKey = String(
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      import.meta.env.VITE_SUPABASE_ANON_KEY ||
      ''
  ).trim();

  if (envUrl && envKey) {
    return {
      url: envUrl,
      anonKey: envKey,
      source: 'env',
      configured: true,
    };
  }

  if (typeof window !== 'undefined' && window.localStorage) {
    const localUrl = String(window.localStorage.getItem(STORAGE_URL_KEY) ?? '').trim();
    const localKey = String(window.localStorage.getItem(STORAGE_ANON_KEY) ?? '').trim();
    if (localUrl && localKey) {
      return {
        url: localUrl,
        anonKey: localKey,
        source: 'local',
        configured: true,
      };
    }
  }

  return {
    url: '',
    anonKey: '',
    source: 'none',
    configured: false,
  };
}

/**
 * Guarda la URL pública y anon key de Supabase en localStorage cuando no se definieron por entorno.
 */
export function saveLocalSupabaseConfig(url, anonKey) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const cleanUrl = String(url ?? '').trim();
  const cleanKey = String(anonKey ?? '').trim();

  if (!cleanUrl || !cleanKey) {
    window.localStorage.removeItem(STORAGE_URL_KEY);
    window.localStorage.removeItem(STORAGE_ANON_KEY);
  } else {
    window.localStorage.setItem(STORAGE_URL_KEY, cleanUrl);
    window.localStorage.setItem(STORAGE_ANON_KEY, cleanKey);
  }

  cachedClient = null;
  cachedSignature = '';
}

/**
 * Devuelve una instancia memoizada de SupabaseClient o null si no está configurado.
 */
export function getSupabaseClient() {
  const config = getSupabaseConfig();
  if (!config.configured) return null;

  const signature = `${config.url}::${config.anonKey}`;
  if (cachedClient && cachedSignature === signature) {
    return cachedClient;
  }

  cachedClient = createClient(config.url, config.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  });
  cachedSignature = signature;
  return cachedClient;
}
