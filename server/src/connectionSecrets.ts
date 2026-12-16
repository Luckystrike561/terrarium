import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import {
  CONNECTION_SECRETS_FILE_MODE,
  CONNECTION_SECRETS_FILE_NAME,
  LAYOUT_FILE_DIR,
} from './constants.js';

function secretsFilePath(): string {
  return path.join(os.homedir(), LAYOUT_FILE_DIR, CONNECTION_SECRETS_FILE_NAME);
}

/** Connection passwords by connection id. A missing or malformed file holds none. */
export function readConnectionPasswords(): Map<string, string> {
  const passwords = new Map<string, string>();
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(secretsFilePath(), 'utf8'));
  } catch {
    return passwords;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return passwords;
  for (const [id, password] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof password === 'string') passwords.set(id, password);
  }
  return passwords;
}

/** Replace every stored password. The file is created owner-only before the passwords are written into it. */
export function writeConnectionPasswords(passwords: ReadonlyMap<string, string>): void {
  const filePath = secretsFilePath();
  const tmpPath = `${filePath}.tmp`;
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.rmSync(tmpPath, { force: true });
    fs.writeFileSync(tmpPath, JSON.stringify(Object.fromEntries(passwords), null, 2), {
      encoding: 'utf-8',
      mode: CONNECTION_SECRETS_FILE_MODE,
      flag: 'wx',
    });
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    console.error('[Terrarium] Failed to write connection passwords:', (err as Error).message);
  }
}
