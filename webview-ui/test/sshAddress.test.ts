/**
 * The Connections menu edits an SSH target as host, user and port, and the
 * server stores and checks the target string they make. Editing a saved
 * connection must refill the same fields, and the fields must catch what
 * would otherwise reach the server as a confusing target error.
 *
 * Run with: npm test
 */

import assert from 'node:assert/strict';

import { test } from 'vitest';

import { sshAddressError, sshAddressOf, sshTargetOf } from '../src/components/sshAddress.js';

test('fields make the target ssh reads, the URI form only when a port is named', () => {
  assert.equal(sshTargetOf({ host: 'buildbox', user: '', port: '' }), 'buildbox');
  assert.equal(sshTargetOf({ host: 'buildbox', user: 'luc', port: '' }), 'luc@buildbox');
  assert.equal(
    sshTargetOf({ host: 'buildbox', user: 'luc', port: '2222' }),
    'ssh://luc@buildbox:2222',
  );
  assert.equal(sshTargetOf({ host: '::1', user: '', port: '22' }), 'ssh://[::1]:22');
  assert.equal(sshTargetOf({ host: 'fe80::1', user: 'luc', port: '' }), 'luc@fe80::1');
});

test('every target the fields make reads back into the same fields', () => {
  for (const address of [
    { host: 'buildbox', user: '', port: '' },
    { host: 'buildbox', user: 'luc', port: '' },
    { host: 'buildbox', user: 'luc', port: '2222' },
    { host: 'buildbox', user: '', port: '2222' },
    { host: '::1', user: 'luc', port: '22' },
    { host: '::1', user: '', port: '' },
    { host: 'bastion.example.com', user: 'luc@inner', port: '' },
  ]) {
    assert.deepEqual(sshAddressOf(sshTargetOf(address)), address);
  }
  assert.deepEqual(sshAddressOf('ssh://[::1]'), { host: '::1', user: '', port: '' });
  assert.deepEqual(sshAddressOf(''), { host: '', user: '', port: '' });
});

test('a missing host or a port ssh cannot connect to is caught before the server sees it', () => {
  assert.equal(sshAddressError({ host: 'buildbox', user: '', port: '' }), undefined);
  assert.equal(sshAddressError({ host: 'buildbox', user: '', port: '65535' }), undefined);
  assert.equal(
    sshAddressError({ host: '', user: 'luc', port: '22' }),
    'Enter the SSH host or an SSH config alias.',
  );
  for (const port of ['0', '65536', '22a', '-1', '2.5']) {
    assert.equal(
      sshAddressError({ host: 'buildbox', user: '', port }),
      'SSH ports run from 1 to 65535.',
    );
  }
});
