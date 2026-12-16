/**
 * herdr has no network listener, so a herdr on another machine is reached the way herdr reaches it itself: over
 * OpenSSH. One `ssh -N -L <local socket>:<remote herdr socket>` per connection forwards the remote socket to a local
 * one, and the ordinary HerdrBridge talks to that. Every request the bridge makes is a new channel over the one SSH
 * connection, so herdr's one-shot request semantics carry over unchanged.
 *
 * Authentication is the shared SSH login's: OpenSSH's own (agent, keys, `~/.ssh/config`), or the connection's stored
 * password answered through askpass.
 */

import { type ChildProcess, execFile, spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { promisify } from 'node:util';

import type {
  ModuleHandle,
  MultiplexerLinkState,
  MultiplexerWatcher,
} from '../../../../core/src/provider.js';
import { SSH_COMMAND_TIMEOUT_MS } from '../../constants.js';
import {
  describeSpawnError,
  describeSshFailure,
  type SshExecError,
  type SshInvocation,
  sshInvocation,
  type SshLogin,
} from '../../sshLogin.js';
import {
  HERDR_RPC_TIMEOUT_MS,
  SSH_FORWARD_DIR_MODE,
  SSH_FORWARD_READY_POLL_MS,
  SSH_FORWARD_READY_TIMEOUT_MS,
  SSH_RESTART_DELAY_MS,
  SSH_STDERR_LINES_KEPT,
} from './constants.js';
import { HerdrBridge, herdrRequest } from './herdrBridge.js';
import { herdrSocketPath } from './herdrSocket.js';

/** Prints what herdr's socket resolution needs from the remote side. Wrapped in `sh -c` because the remote login shell
 *  may not be POSIX (fish), and kept free of single quotes so every shell passes it through verbatim. */
const REMOTE_SOCKET_ENV_COMMAND = String.raw`sh -c 'printf "%s\n" "$HOME" "$HERDR_SOCKET_PATH" "$HERDR_SESSION"'`;

const execFileAsync = promisify(execFile);

export interface SshTransportOptions extends SshLogin {
  readonly session?: string;
  /** Where the local end of the forward is bound. Its directory is created owner-only. */
  readonly localSocketPath: string;
}

/** Ask the remote side, through `ssh`, where its herdr socket is, resolved the way herdr resolves it there. */
export async function resolveRemoteSocketPath(
  options: SshTransportOptions,
  ssh: SshInvocation,
): Promise<{ socketPath: string } | { error: string }> {
  let stdout: string;
  try {
    ({ stdout } = await execFileAsync(
      ssh.command,
      [...ssh.options, '--', options.target, REMOTE_SOCKET_ENV_COMMAND],
      { timeout: SSH_COMMAND_TIMEOUT_MS, encoding: 'utf8', env: ssh.env },
    ));
  } catch (err) {
    return { error: describeSshFailure(err as SshExecError, options.target) };
  }
  const [home = '', socketOverride, sessionOverride] = stdout.split('\n');
  if (!home) return { error: `${options.target} reported no home directory` };
  return {
    socketPath: herdrSocketPath({
      session: options.session,
      home,
      env: { HERDR_SOCKET_PATH: socketOverride, HERDR_SESSION: sessionOverride },
      paths: path.posix,
    }),
  };
}

/** One running `ssh -L`. Closing it kills `ssh`. */
export class SshForward {
  private child: ChildProcess | null = null;
  private stderrLines: string[] = [];
  private closed = false;
  private exitListener: ((message: string) => void) | null = null;
  /** Set once this forward removed whatever sat at the socket path, so close() only unlinks a socket it prepared. */
  private ownsLocalSocket = false;

  constructor(private readonly options: SshTransportOptions) {}

  /** Create the socket's directory and clear the path for it. Resolves with why the path is unusable, or undefined. */
  private prepareLocalSocket(): string | undefined {
    const { localSocketPath } = this.options;
    try {
      fs.mkdirSync(path.dirname(localSocketPath), { recursive: true, mode: SSH_FORWARD_DIR_MODE });
      // The readiness check is the socket file appearing, so a stale one must not answer for it.
      fs.rmSync(localSocketPath, { force: true });
    } catch (err) {
      return `cannot prepare ${localSocketPath}: ${(err as Error).message}`;
    }
    this.ownsLocalSocket = true;
    return undefined;
  }

  /** Resolve the remote socket and bind the local end. Resolves with the error text, or undefined once the local
   *  socket accepts connections. */
  async open(): Promise<string | undefined> {
    const ssh = await sshInvocation(this.options);
    const resolved = await resolveRemoteSocketPath(this.options, ssh);
    if ('error' in resolved) return resolved.error;
    if (this.closed) return 'the forward was closed while it was being set up';
    const prepareError = this.prepareLocalSocket();
    if (prepareError) return prepareError;
    const { localSocketPath } = this.options;

    const child = spawn(
      ssh.command,
      [
        ...ssh.options,
        '-N',
        // The option covers the user's own LocalForward/RemoteForward for this host too, so one busy port there would
        // end every attempt. Our own bind failing still fails open(): the socket never appears before the deadline.
        // Set, not omitted: ssh keeps the first value it sees, so omitting it lets ssh_config turn it back on.
        '-o',
        'ExitOnForwardFailure=no',
        '-o',
        'StreamLocalBindUnlink=yes',
        '-L',
        `${localSocketPath}:${resolved.socketPath}`,
        '--',
        this.options.target,
      ],
      { stdio: ['ignore', 'ignore', 'pipe'], env: ssh.env },
    );
    this.child = child;
    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk: string) => this.recordStderr(chunk));

    return await new Promise<string | undefined>((resolve) => {
      let settled = false;
      const settle = (error: string | undefined): void => {
        if (settled) return;
        settled = true;
        clearInterval(poll);
        clearTimeout(deadline);
        resolve(error);
      };
      const poll = setInterval(() => {
        if (fs.existsSync(localSocketPath)) settle(undefined);
      }, SSH_FORWARD_READY_POLL_MS);
      const deadline = setTimeout(() => {
        this.close();
        settle(
          this.recentError() ??
            `ssh to ${this.options.target} did not open the forward within ${SSH_FORWARD_READY_TIMEOUT_MS} ms`,
        );
      }, SSH_FORWARD_READY_TIMEOUT_MS);
      child.on('error', (err: NodeJS.ErrnoException) => {
        this.recordStderr(describeSpawnError(err.code));
      });
      child.on('close', (code) => {
        this.child = null;
        const message =
          this.recentError() ?? `ssh to ${this.options.target} exited with code ${code}`;
        settle(message);
        if (!this.closed) this.exitListener?.(message);
      });
    });
  }

  /** Called once if `ssh` exits on its own after open() succeeded. */
  onExit(listener: (message: string) => void): void {
    this.exitListener = listener;
  }

  /** The last line `ssh` wrote to stderr since the last clearErrors(), if any. */
  recentError(): string | undefined {
    return this.stderrLines.at(-1);
  }

  clearErrors(): void {
    this.stderrLines = [];
  }

  close(): void {
    this.closed = true;
    this.child?.kill();
    this.child = null;
    if (this.ownsLocalSocket) {
      this.ownsLocalSocket = false;
      fs.rmSync(this.options.localSocketPath, { force: true });
    }
  }

  private recordStderr(chunk: string): void {
    for (const line of chunk.split('\n')) {
      const text = line.trim();
      if (!text) continue;
      this.stderrLines.push(text);
    }
    this.stderrLines = this.stderrLines.slice(-SSH_STDERR_LINES_KEPT);
  }
}

/** One `ping` round-trip through a fresh forward, closed afterwards. Resolves with the error text, or undefined. */
export async function probeOverSsh(options: SshTransportOptions): Promise<string | undefined> {
  const forward = new SshForward(options);
  try {
    const error = await forward.open();
    if (error) return error;
    const reply = await herdrRequest(options.localSocketPath, 'ping', HERDR_RPC_TIMEOUT_MS);
    if (!('error' in reply)) return undefined;
    return explainOverSsh(reply.error, options.target, forward.recentError());
  } finally {
    forward.close();
  }
}

/**
 * A herdr on another machine, watched until stop(): the forward is set up, the bridge runs over it, and when `ssh`
 * exits both are torn down and set up again after a delay. The bridge's own reconnect loop covers herdr restarting
 * behind a live forward.
 */
export class HerdrSshLink implements ModuleHandle {
  private forward: SshForward | null = null;
  private bridge: HerdrBridge | null = null;
  private restartTimer: NodeJS.Timeout | null = null;
  private hasConnected = false;
  private stopped = false;

  constructor(
    private readonly options: SshTransportOptions,
    private readonly watcher: MultiplexerWatcher,
  ) {}

  start(): void {
    this.watcher.onState('connecting');
    void this.setUp();
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.restartTimer ?? undefined);
    this.tearDown();
  }

  private async setUp(): Promise<void> {
    const forward = new SshForward(this.options);
    this.forward = forward;
    const error = await forward.open();
    if (this.stopped) {
      forward.close();
      return;
    }
    if (error) {
      this.fail(error);
      return;
    }
    forward.onExit((message) => this.fail(message));
    this.bridge = new HerdrBridge({
      socketPath: this.options.localSocketPath,
      watcher: {
        onSnapshot: (agents) => this.watcher.onSnapshot(agents),
        log: (message) => this.watcher.log(message),
        onState: (state, message) => this.onBridgeState(forward, state, message),
      },
    });
    this.bridge.start();
  }

  private onBridgeState(
    forward: SshForward,
    state: MultiplexerLinkState,
    message: string | undefined,
  ): void {
    // This link reported its own `connecting` already, and a bridge restarted after a lost forward must keep reading
    // as reconnecting.
    if (state === 'connecting') return;
    if (state === 'connected') {
      this.hasConnected = true;
      forward.clearErrors();
      this.watcher.onState('connected');
      return;
    }
    this.watcher.onState(
      state,
      explainOverSsh(message ?? 'herdr did not answer', this.options.target, forward.recentError()),
    );
  }

  private fail(message: string): void {
    this.tearDown();
    if (this.stopped) return;
    this.watcher.onState(this.hasConnected ? 'reconnecting' : 'error', message);
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      void this.setUp();
    }, SSH_RESTART_DELAY_MS);
  }

  private tearDown(): void {
    this.bridge?.stop();
    this.bridge = null;
    this.forward?.close();
    this.forward = null;
  }
}

/** A herdr error seen through a forward. The local end is our own forward, so when `ssh` said why the channel failed,
 *  that is the cause, and the socket-level symptom (a reset, an early close) is noise. */
function explainOverSsh(error: string, target: string, sshError: string | undefined): string {
  return sshError ? `herdr did not answer on ${target}: ${sshError}` : `${error} on ${target}`;
}
