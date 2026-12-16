import './index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { ConnectionsPage } from './ConnectionsPage.js';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConnectionsPage />
  </StrictMode>,
);
