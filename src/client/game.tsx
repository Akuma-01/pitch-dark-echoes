import './styles/global.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { GameScreen } from './expanded/GameScreen';
import { LoadBoundary } from './components/LoadBoundary';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LoadBoundary>
      <GameScreen />
    </LoadBoundary>
  </StrictMode>
);
