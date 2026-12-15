import './index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { ConnectionsHudPage } from './components/ConnectionsHud.js';

const root = document.createElement('div');
document.body.append(root);

// Godot's web canvas prevents the default of every key it receives, Tab included, so the keyboard could never leave
// the office for the HUD. Tab from the canvas moves to the HUD's first control instead, before the canvas sees it.
window.addEventListener(
  'keydown',
  (event) => {
    if (event.key !== 'Tab' || !(event.target instanceof HTMLCanvasElement)) return;
    const control = root.querySelector('button');
    if (!control) return;
    event.preventDefault();
    event.stopPropagation();
    control.focus();
  },
  { capture: true },
);

createRoot(root).render(
  <StrictMode>
    <ConnectionsHudPage />
  </StrictMode>,
);
