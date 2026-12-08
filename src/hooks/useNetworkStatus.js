import { useEffect, useState } from 'react';

/**
 * Monitorea en tiempo real el estado de conexión del navegador
 * mediante los eventos nativos `online` y `offline`.
 */
export function useNetworkStatus() {
  const [status, setStatus] = useState(() => ({
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    lastChangedAt: null,
  }));

  useEffect(() => {
    const handleOnline = () => {
      setStatus({
        isOnline: true,
        lastChangedAt: new Date().toISOString(),
      });
    };

    const handleOffline = () => {
      setStatus({
        isOnline: false,
        lastChangedAt: new Date().toISOString(),
      });
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return status;
}
