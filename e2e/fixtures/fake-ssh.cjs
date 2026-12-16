#!/usr/bin/env node

// Stands in for the OpenSSH client at its process boundary: same argv, same exit codes, the same stderr lines for
// the failures the server reports. Hosts are read from fake-ssh-hosts.json next to this script:
//   { "<target>": { "home": "/remote/home", "env": { "HERDR_SESSION": "..." }, "refuse": "Permission denied ...",
//                   "password": "...", "unknownHostKey": true } }
// A host with a password lets in only a password login that asks SSH_ASKPASS for it, as OpenSSH does without a TTY.
// A host with an unknown host key is refused under strict checking or batch mode, and otherwise its key is put to
// askpass as OpenSSH's yes/no question, asked again until the answer is yes, no or empty.
// A remote path is a path on this machine, so "remote" herdr is any socket the test serves under that home.
// Every run appends its argv, as one JSON line, to fake-ssh-argv.log next to this script.

const fs = require('fs');
const net = require('net');
const path = require('path');
const { spawnSync } = require('child_process');

const HOSTS_FILE = path.join(__dirname, 'fake-ssh-hosts.json');
const PID_LOG = path.join(__dirname, 'fake-ssh-pids.log');
const ARGV_LOG = path.join(__dirname, 'fake-ssh-argv.log');
const OPTIONS_WITH_VALUE = new Set(['-o', '-L', '-p', '-i', '-F']);
const SSH_FAILURE_EXIT_CODE = 255;
const HOST_KEY_QUESTION = 'Are you sure you want to continue connecting (yes/no/[fingerprint])? ';
const HOST_KEY_QUESTION_AGAIN = "Please type 'yes', 'no' or the fingerprint: ";

function parseArgs(argv) {
  const parsed = { forward: undefined, target: undefined, command: [], options: {} };
  let i = 0;
  for (; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') {
      i++;
      break;
    }
    if (!arg.startsWith('-')) break;
    if (OPTIONS_WITH_VALUE.has(arg)) {
      if (arg === '-L') parsed.forward = argv[i + 1];
      if (arg === '-o') {
        // ssh keeps the first value it reads for an option.
        const [key, value] = argv[i + 1].split('=');
        if (!(key in parsed.options)) parsed.options[key] = value;
      }
      i++;
    }
  }
  parsed.target = argv[i];
  parsed.command = argv.slice(i + 1);
  return parsed;
}

/** Whether this login may put a question to askpass: BatchMode off and SSH_ASKPASS forced. */
function mayAskAskpass(options) {
  return Boolean(
    process.env.SSH_ASKPASS &&
    process.env.SSH_ASKPASS_REQUIRE === 'force' &&
    options.BatchMode === 'no',
  );
}

/** What askpass answered `prompt`, or undefined when it may not be asked or failed. */
function askAskpass(options, prompt) {
  if (!mayAskAskpass(options)) return undefined;
  const result = spawnSync(process.env.SSH_ASKPASS, [prompt], { encoding: 'utf8' });
  return result.status === 0 ? result.stdout.replace(/\n$/, '') : undefined;
}

/** OpenSSH's handling of a host key missing from known_hosts: refused outright under strict checking or batch mode,
 *  otherwise asked about until askpass answers yes, no or nothing. */
function verifyUnknownHostKey(options) {
  if (options.StrictHostKeyChecking === 'yes' || !mayAskAskpass(options)) {
    fail('Host key verification failed.');
  }
  let prompt = HOST_KEY_QUESTION;
  for (;;) {
    const answer = (askAskpass(options, prompt) ?? '').trim();
    if (answer === 'yes') return;
    if (answer === '' || answer === 'no') fail('Host key verification failed.');
    prompt = HOST_KEY_QUESTION_AGAIN;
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

const { forward: forwardSpec, target, command, options } = parseArgs(process.argv.slice(2));
fs.appendFileSync(PID_LOG, `${process.pid} ${target}\n`);
fs.appendFileSync(ARGV_LOG, `${JSON.stringify(process.argv.slice(2))}\n`);
const host = readHosts()[target];
if (!host) fail(`ssh: Could not resolve hostname ${target}: Name or service not known`);
if (host.unknownHostKey) verifyUnknownHostKey(options);
if (host.refuse) fail(host.refuse);
if (
  host.password !== undefined &&
  askAskpass(options, `${target}'s password: `) !== host.password
) {
  fail(`${target}: Permission denied (publickey,password).`);
}

if (command.length > 0) {
  // sshd hands the joined command to the remote login shell, so run it rather than echoing the hosts file.
  const result = spawnSync('/bin/sh', ['-c', command.join(' ')], {
    env: { PATH: process.env.PATH, HOME: host.home, ...(host.env ?? {}) },
    encoding: 'utf8',
  });
  if (result.error) fail(`ssh: ${result.error.message}`);
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  process.exit(result.status ?? SSH_FAILURE_EXIT_CODE);
}
if (forwardSpec) forward(forwardSpec);
