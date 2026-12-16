/**
 * Unit tests for what the Connections form sends: the pure half ConnectionForm submits and tests verbatim. A wrong
 * branch here saves a connection the user did not describe, sends a password a login switched to the agent should
 * drop, or asks again for a password the server already holds.
 *
 * Run with: npm test
 */

import assert from 'node:assert/strict';

import { test } from 'vitest';

import type { ConnectionFormValues } from '../src/components/connectionInput.js';
import { connectionInputFrom } from '../src/components/connectionInput.js';

/** Stands in for a password nobody uses: tests never hold a real one. */
const FAKE_PASSWORD = 'not a real password';

const SSH_HOST: ConnectionFormValues = {
  label: 'Vault',
  kind: 'ssh',
  provider: 'herdr',
  host: 'vault',
  user: 'ops',
  port: '2222',
  auth: 'password',
  password: FAKE_PASSWORD,
  session: '',
  isDefault: false,
};

test('an SSH host with a user, a port and a password becomes one destination and its password', () => {
  assert.deepEqual(connectionInputFrom(SSH_HOST, false), {
    input: {
      label: 'Vault',
      kind: 'ssh',
      provider: 'herdr',
      target: 'ssh://ops@vault:2222',
      session: undefined,
      auth: 'password',
      password: FAKE_PASSWORD,
      isDefault: false,
    },
  });
});

test('the form names the first thing wrong: label, host, port, then a missing password', () => {
  assert.deepEqual(connectionInputFrom({ ...SSH_HOST, label: '  ' }, false), {
    error: 'Give the connection a label',
  });
  assert.deepEqual(connectionInputFrom({ ...SSH_HOST, host: '' }, false), {
    error: 'Enter a host: a name, an address or an SSH config alias',
  });
  assert.deepEqual(connectionInputFrom({ ...SSH_HOST, host: 'box; rm' }, false), {
    error: '"box; rm" is not a host: use letters, digits, ".", "_" and "-", or an address',
  });
  assert.deepEqual(connectionInputFrom({ ...SSH_HOST, port: '70000' }, false), {
    error: 'Ports are whole numbers from 1 to 65535',
  });
  assert.deepEqual(connectionInputFrom({ ...SSH_HOST, password: '' }, false), {
    error: 'Enter the SSH password',
  });
});

test('an edit left without a password keeps the stored one: it sends none and asks for none', () => {
  const read = connectionInputFrom({ ...SSH_HOST, password: '' }, true);

  assert.ok('input' in read);
  assert.equal(read.input.auth, 'password');
  assert.equal(read.input.password, undefined);
});

test('a login switched to the SSH agent sends no password, so the server forgets the stored one', () => {
  const read = connectionInputFrom({ ...SSH_HOST, auth: 'agent' }, true);

  assert.ok('input' in read);
  assert.equal(read.input.auth, 'agent');
  assert.equal(read.input.password, undefined);
});

test('a herdr session on this machine carries no destination, login or other application', () => {
  assert.deepEqual(
    connectionInputFrom(
      { ...SSH_HOST, kind: 'local', provider: 'genericSsh', session: ' night ', isDefault: true },
      false,
    ),
    {
      input: {
        label: 'Vault',
        kind: 'local',
        provider: 'herdr',
        session: 'night',
        isDefault: true,
      },
    },
  );
});

test('only herdr over SSH takes a session name', () => {
  const read = connectionInputFrom(
    { ...SSH_HOST, provider: 'genericSsh', session: 'night', auth: 'agent' },
    false,
  );

  assert.ok('input' in read);
  assert.equal(read.input.session, undefined);
  assert.equal(read.input.target, 'ssh://ops@vault:2222');
});
