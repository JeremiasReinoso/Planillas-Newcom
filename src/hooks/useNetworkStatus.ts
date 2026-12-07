import { useEffect, useState } from 'react';

export interface NetworkStatus {
  isOnline: boolean;
  lastChangedAt: string | null;
}

/**
 * Monitorea en tiempo real el estado de conexión del navegador
 * mediante los eventos nativos `online` y `offline`.
 */
export function useNetworkStatus(): NetworkStatus {
  const [status, setStatus] = useState<NetworkStatus>(() => ({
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
