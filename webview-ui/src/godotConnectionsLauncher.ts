/**
 * Inlined by the server into the Godot export's page. Opens the Pixi client's Connections page over the office in a
 * frame of its own, so both clients share one menu: the office keeps its canvas, its loop and its keys while the menu
 * brings its own styles and socket. Only a tokened page gets a button, since only a tokened socket may see or change
 * connections, and nothing loads until it is pressed, so the office's first frame waits on nothing.
 */

import { isConnectionsShortcut } from './connectionsShortcut.js';
import {
  CONNECTIONS_CLOSED_MESSAGE,
  CONNECTIONS_FRAME_Z_INDEX,
  CONNECTIONS_LAUNCHER_BACKGROUND,
  CONNECTIONS_LAUNCHER_BORDER_COLOR,
  CONNECTIONS_LAUNCHER_TEXT_COLOR,
  CONNECTIONS_LAUNCHER_Z_INDEX,
  CONNECTIONS_SHORTCUT_LABEL,
} from './constants.js';

/** Direction B, as the menu it opens: matte charcoal, cream text, a teal edge, a subtle radius and the system font the
 *  browser gives a button, never the pixel one. */
const BUTTON_STYLE: Partial<CSSStyleDeclaration> = {
  position: 'fixed',
  left: '12px',
  bottom: '12px',
  zIndex: String(CONNECTIONS_LAUNCHER_Z_INDEX),
  padding: '7px 14px',
  fontSize: '14px',
  fontWeight: '600',
  color: CONNECTIONS_LAUNCHER_TEXT_COLOR,
  background: CONNECTIONS_LAUNCHER_BACKGROUND,
  border: `1px solid ${CONNECTIONS_LAUNCHER_BORDER_COLOR}`,
  borderRadius: '6px',
  cursor: 'pointer',
};

const FRAME_STYLE: Partial<CSSStyleDeclaration> = {
  position: 'fixed',
  inset: '0',
  width: '100%',
  height: '100%',
  zIndex: String(CONNECTIONS_FRAME_Z_INDEX),
  border: '0',
  background: 'transparent',
};

function startConnectionsLauncher(): void {
  const pageUrl = document.querySelector<HTMLScriptElement>('script[data-connections-page]')
    ?.dataset.connectionsPage;
  const token = new URLSearchParams(window.location.search).get('token');
  if (!pageUrl || !token) return;

  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Connections';
  button.title = `Connections (${CONNECTIONS_SHORTCUT_LABEL})`;
  button.setAttribute('aria-keyshortcuts', CONNECTIONS_SHORTCUT_LABEL);
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-expanded', 'false');
  Object.assign(button.style, BUTTON_STYLE);
  document.body.append(button);

  let frame: HTMLIFrameElement | null = null;
  let focusBeforeOpen: HTMLElement | null = null;

  const open = (): void => {
    if (frame) return;
    focusBeforeOpen = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const opened = document.createElement('iframe');
    opened.title = 'Connections';
    opened.src = `${pageUrl}?token=${encodeURIComponent(token)}`;
    Object.assign(opened.style, FRAME_STYLE);
    opened.addEventListener('load', () => opened.focus());
    document.body.append(opened);
    frame = opened;
    button.setAttribute('aria-expanded', 'true');
  };

  const close = (): void => {
    if (!frame) return;
    frame.remove();
    frame = null;
    button.setAttribute('aria-expanded', 'false');
    (focusBeforeOpen ?? button).focus();
  };

  button.addEventListener('click', open);
  window.addEventListener('keydown', (event) => {
    if (!isConnectionsShortcut(event)) return;
    event.preventDefault();
    if (frame) close();
    else open();
  });
  window.addEventListener('message', (event: MessageEvent<unknown>) => {
    if (event.origin !== window.location.origin || event.source !== frame?.contentWindow) return;
    const data = event.data as { type?: unknown } | null;
    if (data?.type === CONNECTIONS_CLOSED_MESSAGE) close();
  });
}

startConnectionsLauncher();
