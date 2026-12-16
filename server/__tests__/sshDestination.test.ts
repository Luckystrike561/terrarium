import { describe, expect, it } from 'vitest';

import { joinSshDestination, splitSshDestination } from '../../core/src/sshDestination.js';
import { parseConnectionDraft } from '../src/connectionSettings.js';

describe('SSH destination parts', () => {
  it.each([
    [{ host: 'buildbox', user: '', port: '' }, 'buildbox'],
    [{ host: 'buildbox', user: 'luc', port: '' }, 'luc@buildbox'],
    [{ host: 'buildbox', user: 'luc', port: '2222' }, 'ssh://luc@buildbox:2222'],
    [{ host: 'buildbox', user: '', port: '2222' }, 'ssh://buildbox:2222'],
    [{ host: 'fe80::1', user: '', port: '' }, 'fe80::1'],
    [{ host: '::1', user: 'luc', port: '22' }, 'ssh://luc@[::1]:22'],
    [{ host: 'pi', user: 'luc@bastion', port: '' }, 'luc@bastion@pi'],
  ])('joins %o into %s, which the server accepts and splits back', (parts, target) => {
    expect(joinSshDestination(parts)).toEqual({ target });
    expect(splitSshDestination(target)).toEqual(parts);
    expect(
      parseConnectionDraft({ label: 'x', kind: 'ssh', provider: 'genericSsh', target }),
    ).not.toHaveProperty('error');
  });

  it('trims what was typed around each part', () => {
    expect(joinSshDestination({ host: ' pi ', user: ' luc ', port: ' 22 ' })).toEqual({
      target: 'ssh://luc@pi:22',
    });
  });

  it('names the part at fault', () => {
    expect(joinSshDestination({ host: '', user: 'luc', port: '' })).toEqual({
      error: 'Enter a host: a name, an address or an SSH config alias',
    });
    expect(joinSshDestination({ host: '-oProxyCommand=sh', user: '', port: '' })).toEqual({
      error:
        '"-oProxyCommand=sh" is not a host: use letters, digits, ".", "_" and "-", or an address',
    });
    expect(joinSshDestination({ host: 'pi', user: '$(id)', port: '' })).toEqual({
      error:
        '"$(id)" is not a user: use letters, digits, ".", "_", "-" and "@", starting with a letter, digit or "_"',
    });
    for (const port of ['0', '65536', '22a', '-1', '1.5']) {
      expect(joinSshDestination({ host: 'pi', user: '', port })).toEqual({
        error: 'Ports are whole numbers from 1 to 65535',
      });
    }
    expect(joinSshDestination({ host: 'pi', user: 'luc@bastion', port: '22' })).toEqual({
      error: 'A user holding "@" cannot take a port here: set the port in ~/.ssh/config',
    });
  });
});
