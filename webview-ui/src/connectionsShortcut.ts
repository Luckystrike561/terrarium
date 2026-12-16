import { CONNECTIONS_SHORTCUT } from './constants.js';

/** Whether a key press is the shortcut that opens and closes the Connections menu over the Godot client. Read on both
 *  sides of the frame: key presses inside it never reach the page that opened it. */
export function isConnectionsShortcut(event: KeyboardEvent): boolean {
  return (
    event.code === CONNECTIONS_SHORTCUT.code &&
    event.altKey === CONNECTIONS_SHORTCUT.altKey &&
    event.shiftKey === CONNECTIONS_SHORTCUT.shiftKey &&
    !event.ctrlKey &&
    !event.metaKey
  );
}
