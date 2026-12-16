import type { ConnectionDraft, ConnectionFields } from '../src/connectionSettings.js';

/** What a client's add or edit of an SSH connection carries: a herdr one logging in through OpenSSH unless told. */
export function sshDraft(
  label: string,
  target: string,
  overrides: Partial<ConnectionFields> = {},
  password?: string,
): ConnectionDraft {
  return {
    fields: {
      label,
      kind: 'ssh',
      provider: 'herdr',
      target,
      auth: 'agent',
      isDefault: false,
      ...overrides,
    },
    password,
  };
}

export function localDraft(
  label: string,
  overrides: Partial<ConnectionFields> = {},
): ConnectionDraft {
  return { fields: { label, kind: 'local', provider: 'herdr', isDefault: false, ...overrides } };
}
