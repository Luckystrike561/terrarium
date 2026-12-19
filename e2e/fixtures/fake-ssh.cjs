#!/usr/bin/env node

// Stands in for the OpenSSH client at its process boundary: same argv, same exit codes, the same stderr lines for
// the failures the server reports. Hosts are read from fake-ssh-hosts.json next to this script:
//   { "<target>": { "home": "/remote/home", "env": { "HERDR_SESSION": "..." }, "refuse": "Permission denied ...",
//                   "password": "...", "hostKey": "ssh-ed25519 AAAA...", "failRuns": 1,
//                   "config": { "StrictHostKeyChecking": "no", "UserKnownHostsFile": "/dev/null" } } }
// An option comes from the command line first, then from the host's "config" (its ssh_config block), then from
// OpenSSH's defaults, and `-G` prints the resolved host key options the way `ssh -G` does.
// A host with a password lets in only a password login that asks SSH_ASKPASS for it, as OpenSSH does without a TTY.
// A host with a hostKey is checked against the UserKnownHostsFile files: a known key passes and a changed one is
// refused (OpenSSH with checking off would carry on with forwarding and passwords off, which no spec needs). A new
// one is added to the first file under accept-new or off, refused under strict checking or batch mode, and otherwise
// put to askpass as OpenSSH's yes/no question, asked again until the answer is yes, no or empty. A host without a
// hostKey stands for one the user's known_hosts already holds.
// A host with failRuns drops that many connections before the first that works, as a host that is still booting
// does: each is counted in fake-ssh-failed-runs.log next to this script.
// A remote path is a path on this machine, so "remote" herdr is any socket the test serves under that home, and a
// remote command runs here under the host's home and env, reading this process's stdin and writing its output as it
// comes, as sshd hands them through.
// Every run appends its argv, as one JSON line, to fake-ssh-argv.log next to this script.

const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const HOSTS_FILE = path.join(__dirname, 'fake-ssh-hosts.json');
const PID_LOG = path.join(__dirname, 'fake-ssh-pids.log');
const ARGV_LOG = path.join(__dirname, 'fake-ssh-argv.log');
const FAILED_RUNS_LOG = path.join(__dirname, 'fake-ssh-failed-runs.log');
const OPTIONS_WITH_VALUE = new Set(['-o', '-L', '-p', '-i', '-F']);
const SSH_FAILURE_EXIT_CODE = 255;
const HOST_KEY_QUESTION = 'Are you sure you want to continue connecting (yes/no/[fingerprint])? ';
const HOST_KEY_QUESTION_AGAIN = "Please type 'yes', 'no' or the fingerprint: ";
const DEFAULT_SETTINGS = {
  BatchMode: 'no',
  StrictHostKeyChecking: 'ask',
  UserKnownHostsFile: '~/.ssh/known_hosts ~/.ssh/known_hosts2',
};
/** `ssh -G` prints a yes/no option as true/false. */
const DUMPED_VALUES = { yes: 'true', no: 'false' };

function parseArgs(argv) {
  const parsed = {
    forward: undefined,
    target: undefined,
    command: [],
    options: {},
    isConfigDump: false,
  };
  let i = 0;
  for (; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') {
      i++;
      break;
    }
    if (!arg.startsWith('-')) break;
    if (arg === '-G') parsed.isConfigDump = true;
    if (OPTIONS_WITH_VALUE.has(arg)) {
      if (arg === '-L') parsed.forward = argv[i + 1];
      if (arg === '-o') {
        const option = argv[i + 1];
        const separator = option.indexOf('=');
        const key = option.slice(0, separator);
        // ssh keeps the first value it reads for an option.
        if (!(key in parsed.options)) parsed.options[key] = option.slice(separator + 1);
      }
      i++;
    }
  }
  parsed.target = argv[i];
  parsed.command = argv.slice(i + 1);
  return parsed;
}

/** The options this run uses: the command line's, then the host's ssh_config block's, then OpenSSH's defaults. */
function resolveSettings(options, host) {
  return { ...DEFAULT_SETTINGS, ...(host?.config ?? {}), ...options };
}

/** What `ssh -G` prints for the options this stand-in knows. */
function dumpSettings(settings) {
  const dumped = (value) => DUMPED_VALUES[value] ?? value;
  return [
    `batchmode ${dumped(settings.BatchMode)}`,
    `stricthostkeychecking ${dumped(settings.StrictHostKeyChecking)}`,
    `userknownhostsfile ${knownHostsFiles(settings.UserKnownHostsFile).join(' ')}`,
  ].join('\n');
}

/** The files a UserKnownHostsFile value names, quotes removed and `~` expanded as OpenSSH does. */
function knownHostsFiles(value) {
  return (value.match(/"[^"]*"|\S+/g) ?? [])
    .map((token) => token.replace(/^"(.*)"$/, '$1'))
    .map((file) => (file.startsWith('~/') ? path.join(os.homedir(), file.slice(2)) : file));
}

/** The name OpenSSH files a target's host key under: its host, bracketed with the port unless that is 22. */
function knownHostsName(target) {
  const uri = /^ssh:\/\/(?:[^@]*@)?([^:]+)(?::(\d+))?$/.exec(target);
  if (!uri) return target.slice(target.lastIndexOf('@') + 1);
  const [, host, port] = uri;
  return port && port !== '22' ? `[${host}]:${port}` : host;
}

/** The keys a known_hosts file holds for `name`. */
function knownHostKeys(file, name) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return [];
  }
  return text
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter(([names]) => names?.split(',').includes(name))
    .map(([, ...key]) => key.join(' '));
}

/** Whether this login may put a question to askpass: BatchMode off and SSH_ASKPASS forced. */
function mayAskAskpass(settings) {
  return Boolean(
    process.env.SSH_ASKPASS &&
    process.env.SSH_ASKPASS_REQUIRE === 'force' &&
    settings.BatchMode === 'no',
  );
}

/** What askpass answered `prompt`, or undefined when it may not be asked or failed. */
function askAskpass(settings, prompt) {
  if (!mayAskAskpass(settings)) return undefined;
  const result = spawnSync(process.env.SSH_ASKPASS, [prompt], { encoding: 'utf8' });
  return result.status === 0 ? result.stdout.replace(/\n$/, '') : undefined;
}

/** OpenSSH's check of the host key against the known_hosts files this run reads. */
function verifyHostKey(target, hostKey, settings) {
  const files = knownHostsFiles(settings.UserKnownHostsFile);
  const name = knownHostsName(target);
  const knownKeys = files.flatMap((file) => knownHostKeys(file, name));
  if (knownKeys.includes(hostKey)) return;
  if (knownKeys.length > 0) {
    process.stderr.write('@    WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!     @\n');
    process.stderr.write(
      `Host key for ${name} has changed and you have requested strict checking.\n`,
    );
    fail('Host key verification failed.');
  }
  const checking = settings.StrictHostKeyChecking;
  if (checking === 'yes' || (checking === 'ask' && !mayAskAskpass(settings))) {
    fail('Host key verification failed.');
  }
  if (checking === 'ask') confirmHostKey(settings);
  rememberHostKey(files[0], name, hostKey);
}

/** OpenSSH's yes/no question about a new host key, asked until askpass answers yes, no or nothing. */
function confirmHostKey(settings) {
  let prompt = HOST_KEY_QUESTION;
  for (;;) {
    const answer = (askAskpass(settings, prompt) ?? '').trim();
    if (answer === 'yes') return;
    if (answer === '' || answer === 'no') fail('Host key verification failed.');
    prompt = HOST_KEY_QUESTION_AGAIN;
  }
}

/** Add the key to the first known_hosts file. As in OpenSSH, failing to write it only warns. */
function rememberHostKey(file, name, hostKey) {
  try {
    fs.appendFileSync(file, `${name} ${hostKey}\n`);
    process.stderr.write(`Warning: Permanently added '${name}' to the list of known hosts.\n`);
  } catch {
    process.stderr.write(`Failed to add the host to the list of known hosts (${file}).\n`);
  }
}

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(SSH_FAILURE_EXIT_CODE);
}

function readHosts() {
  try {
    return JSON.parse(fs.readFileSync(HOSTS_FILE, 'utf8'));
  } catch {
    return {};
  }
}

/** Whether `target` still drops this connection: it fails its first `failRuns` connections. */
function dropsConnection(target, failRuns) {
  if (!failRuns) return false;
  const failed = fs.existsSync(FAILED_RUNS_LOG)
    ? fs
        .readFileSync(FAILED_RUNS_LOG, 'utf8')
        .split('\n')
        .filter((line) => line === target).length
    : 0;
  if (failed >= failRuns) return false;
  fs.appendFileSync(FAILED_RUNS_LOG, `${target}\n`);
  return true;
}

function forward(spec) {
  const separator = spec.indexOf(':');
  const localPath = spec.slice(0, separator);
  const remotePath = spec.slice(separator + 1);
  let channel = 1;
  const server = net.createServer((local) => {
    channel++;
    const thisChannel = channel;
    const remote = net.connect(remotePath);
    remote.on('error', () => {
      process.stderr.write(`channel ${thisChannel}: open failed: connect failed: open failed\n`);
      local.destroy();
    });
    local.on('error', () => remote.destroy());
    local.pipe(remote);
    remote.pipe(local);
    local.on('close', () => remote.destroy());
    remote.on('close', () => local.destroy());
  });
  const shutDown = () => {
    server.close();
    fs.rmSync(localPath, { force: true });
    process.exit(0);
  };
  process.on('SIGTERM', shutDown);
  process.on('SIGINT', shutDown);
  fs.rmSync(localPath, { force: true });
  server.listen(localPath);
}

const {
  forward: forwardSpec,
  target,
  command,
  options,
  isConfigDump,
} = parseArgs(process.argv.slice(2));
fs.appendFileSync(PID_LOG, `${process.pid} ${target}\n`);
fs.appendFileSync(ARGV_LOG, `${JSON.stringify(process.argv.slice(2))}\n`);
const host = readHosts()[target];
const settings = resolveSettings(options, host);
if (isConfigDump) {
  process.stdout.write(`${dumpSettings(settings)}\n`);
  process.exit(0);
}
if (!host) fail(`ssh: Could not resolve hostname ${target}: Name or service not known`);
if (dropsConnection(target, host.failRuns)) {
  fail(`kex_exchange_identification: read: Connection reset by peer`);
}
if (host.hostKey) verifyHostKey(target, host.hostKey, settings);
if (host.refuse) fail(host.refuse);
if (
  host.password !== undefined &&
  askAskpass(settings, `${target}'s password: `) !== host.password
) {
  fail(`${target}: Permission denied (publickey,password).`);
}

if (command.length > 0) {
  // sshd hands the joined command to the remote login shell, so run it rather than echoing the hosts file.
  const result = spawnSync('/bin/sh', ['-c', command.join(' ')], {
    env: { PATH: process.env.PATH, HOME: host.home, ...(host.env ?? {}) },
    stdio: 'inherit',
  });
  if (result.error) fail(`ssh: ${result.error.message}`);
  process.exit(result.status ?? SSH_FAILURE_EXIT_CODE);
}
if (forwardSpec) forward(forwardSpec);
