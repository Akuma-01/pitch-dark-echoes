import './styles/global.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { InlineApp } from './inline/InlineApp';
import { LoadBoundary } from './components/LoadBoundary';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LoadBoundary>
      <InlineApp />
    </LoadBoundary>
  </StrictMode>
);
