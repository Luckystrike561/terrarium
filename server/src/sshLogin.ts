/**
 * How this server runs OpenSSH. Authentication is OpenSSH's own (agent, keys, `~/.ssh/config`) unless a connection
 * logs in with a password: then `ssh` asks an askpass program for it, which prints it from its environment, so the
 * password never appears in an argument list. A host key is checked the way ssh_config says for that host, or, where
 * it says nothing, taken on first connection and remembered in the data directory, a changed one refused.
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import {
  LAYOUT_FILE_DIR,
  SSH_ASKPASS_FALLBACK_DISPLAY,
  SSH_ASKPASS_FILE_MODE,
  SSH_ASKPASS_FILE_NAME,
  SSH_BASE_OPTIONS,
  SSH_COMMAND,
  SSH_COMMAND_TIMEOUT_MS,
  SSH_DEFAULT_USER_KNOWN_HOSTS_FILES,
  SSH_KNOWN_HOSTS_FILE_NAME,
  SSH_LOGIN_CHECK_COMMAND,
  SSH_PASSWORD_ENV,
  SSH_PASSWORD_OPTIONS,
} from './constants.js';

const execFileAsync = promisify(execFile);

/** OpenSSH's UserKnownHostsFile default as `ssh -G` prints it, `~` expanded or not: known_hosts and known_hosts2 in one
 *  `.ssh` directory. */
const DEFAULT_USER_KNOWN_HOSTS_DUMP =
  /^(.+)[/\\]\.ssh[/\\]known_hosts \1[/\\]\.ssh[/\\]known_hosts2$/;

/** Where an SSH connection leads and how it logs in. */
export interface SshLogin {
  /** SSH destination, validated by the caller: destination syntax only, never starting with `-`. */
  readonly target: string;
  /** Answers the password prompt. Absent leaves authentication to OpenSSH. */
  readonly password?: string;
  /** Test seam: the `ssh` executable to run. */
  readonly sshCommand?: string;
}

/** The options that precede the destination, and the environment `ssh` runs in. */
export interface SshInvocation {
  readonly command: string;
  readonly options: readonly string[];
  readonly env: NodeJS.ProcessEnv;
}

/** What a promisified execFile rejects with. */
export interface SshExecError extends Error {
  readonly code?: string | number;
  readonly killed?: boolean;
  readonly stderr?: string;
}

export async function sshInvocation(login: SshLogin): Promise<SshInvocation> {
  const command = login.sshCommand ?? SSH_COMMAND;
  const loginOptions: readonly string[] =
    login.password === undefined
      ? SSH_BASE_OPTIONS
      : [...SSH_PASSWORD_OPTIONS, ...SSH_BASE_OPTIONS];
  const options = [...loginOptions, ...(await hostKeyOptions(command, loginOptions, login.target))];
  if (login.password === undefined) return { command, options, env: process.env };
  return {
    command,
    options,
    env: {
      ...process.env,
      SSH_ASKPASS: writeAskpassProgram(),
      SSH_ASKPASS_REQUIRE: 'force',
      DISPLAY: process.env.DISPLAY ?? SSH_ASKPASS_FALLBACK_DISPLAY,
      [SSH_PASSWORD_ENV]: login.password,
    },
  };
}

/**
 * How `ssh` checks the target's host key. A host whose ssh_config sets StrictHostKeyChecking to anything but `ask`
 * keeps its own checking and known_hosts files. Any other host gets OpenSSH's accept-new, never a question: batch mode
 * cannot answer one, and askpass would answer it with the password. Unless ssh_config moved the user's known_hosts,
 * the key is remembered in the data directory, read before OpenSSH's default files.
 */
async function hostKeyOptions(
  command: string,
  loginOptions: readonly string[],
  target: string,
): Promise<string[]> {
  const config = await resolveSshConfig(command, loginOptions, target);
  const strictHostKeyChecking = config.get('stricthostkeychecking');
  if (strictHostKeyChecking !== undefined && strictHostKeyChecking !== 'ask') return [];
  const acceptNew = ['-o', 'StrictHostKeyChecking=accept-new'];
  const userKnownHostsFiles = config.get('userknownhostsfile');
  if (
    userKnownHostsFiles !== undefined &&
    !DEFAULT_USER_KNOWN_HOSTS_DUMP.test(userKnownHostsFiles)
  ) {
    return acceptNew;
  }
  const knownHostsPath = path.join(os.homedir(), LAYOUT_FILE_DIR, SSH_KNOWN_HOSTS_FILE_NAME);
  return [
    ...acceptNew,
    '-o',
    `UserKnownHostsFile="${knownHostsPath}" ${SSH_DEFAULT_USER_KNOWN_HOSTS_FILES}`,
  ];
}

/** The options ssh_config gives `ssh` for this target, keyed in lower case as `ssh -G` prints them. Empty when `ssh`
 *  cannot run, which the invocation itself then reports. */
async function resolveSshConfig(
  command: string,
  loginOptions: readonly string[],
  target: string,
): Promise<Map<string, string>> {
  const config = new Map<string, string>();
  let stdout: string;
  try {
    ({ stdout } = await execFileAsync(command, ['-G', ...loginOptions, '--', target], {
      timeout: SSH_COMMAND_TIMEOUT_MS,
      encoding: 'utf8',
    }));
  } catch {
    return config;
  }
  for (const line of stdout.split('\n')) {
    const separator = line.indexOf(' ');
    if (separator > 0) config.set(line.slice(0, separator), line.slice(separator + 1).trim());
  }
  return config;
}

/** Log in and run nothing. Resolves with OpenSSH's error text, or undefined once the login worked. */
export async function checkSshLogin(login: SshLogin): Promise<string | undefined> {
  const ssh = await sshInvocation(login);
  try {
    await execFileAsync(
      ssh.command,
      [...ssh.options, '--', login.target, SSH_LOGIN_CHECK_COMMAND],
      {
        timeout: SSH_COMMAND_TIMEOUT_MS,
        encoding: 'utf8',
        env: ssh.env,
      },
    );
    return undefined;
  } catch (err) {
    return describeSshFailure(err as SshExecError, login.target);
  }
}

/** The last line `ssh` wrote to stderr, or what kept it from running. Never execFile's own message, which carries the
 *  whole command line. */
export function describeSshFailure(err: SshExecError, target: string): string {
  if (typeof err.code === 'string') return describeSpawnError(err.code);
  if (err.killed) return `ssh to ${target} did not answer within ${SSH_COMMAND_TIMEOUT_MS} ms`;
  const lastLine = (err.stderr ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .at(-1);
  return lastLine ?? `ssh to ${target} exited with code ${err.code}`;
}

export function describeSpawnError(code: string | number | undefined): string {
  return code === 'ENOENT'
    ? 'ssh is not installed or not on PATH'
    : `ssh failed to start (${code})`;
}

/** Write the askpass program when it is missing or stale, and return its path. Windows runs a `.cmd`, which hands the
 *  job to this Node binary: cmd's own `echo` would mangle a password holding `%`, `^` or `&`. */
function writeAskpassProgram(): string {
  const isWindows = process.platform === 'win32';
  const programPath = path.join(
    os.homedir(),
    LAYOUT_FILE_DIR,
    isWindows ? `${SSH_ASKPASS_FILE_NAME}.cmd` : SSH_ASKPASS_FILE_NAME,
  );
  const program = isWindows
    ? `@"${process.execPath}" -e "process.stdout.write(process.env.${SSH_PASSWORD_ENV} + '\\n')"\r\n`
    : `#!/bin/sh\nprintf '%s\\n' "$${SSH_PASSWORD_ENV}"\n`;
  const current = fs.existsSync(programPath) ? fs.readFileSync(programPath, 'utf8') : undefined;
  if (current !== program) {
    fs.mkdirSync(path.dirname(programPath), { recursive: true });
    fs.writeFileSync(programPath, program, { mode: SSH_ASKPASS_FILE_MODE });
  }
  fs.chmodSync(programPath, SSH_ASKPASS_FILE_MODE);
  return programPath;
}
