import type { ReactNode } from 'react';
import { copy } from '../../shared/copy';
import { useBootstrap } from '../api/useBootstrap';
import { SignalMark } from './SignalMark';

export function LoadBoundary({ children }: { children: ReactNode }) {
  const { state, retry } = useBootstrap();
  if (state === 'ready') return children;
  return (
    <main className="screen status-screen">
      <SignalMark />
      <h1>{copy.titleMain}</h1>
      <p role={state === 'error' ? 'alert' : 'status'}>
        {state === 'loading'
          ? copy.loading
          : navigator.onLine
            ? copy.loadError
            : copy.offline}
      </p>
      {state === 'error' && (
        <button className="primary" onClick={retry}>
          {copy.retry}
        </button>
      )}
    </main>
  );
}
