import { useEffect, useState } from 'react';
import type { BootstrapResponse } from '../../shared/types/api';

type LoadState = 'loading' | 'ready' | 'error';
export function useBootstrap() {
  const [state, setState] = useState<LoadState>('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    async function load() {
      try {
        const response = await fetch('/api/bootstrap', {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('bootstrap unavailable');
        const data: unknown = await response.json();
        if (
          !data ||
          typeof data !== 'object' ||
          (data as BootstrapResponse).mode !== 'movement-prototype'
        ) {
          throw new Error('unsupported bootstrap');
        }
        if (active) setState('ready');
      } catch {
        if (active) setState('error');
      } finally {
        window.clearTimeout(timeout);
      }
    }
    void load();
    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [attempt]);
  return {
    state,
    retry: () => {
      setState('loading');
      setAttempt((value) => value + 1);
    },
  };
}
