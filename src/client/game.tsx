import './styles/global.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { DailyGame } from './expanded/DailyGame';
import { LoadBoundary } from './components/LoadBoundary';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LoadBoundary>
      <DailyGame />
    </LoadBoundary>
  </StrictMode>
);
