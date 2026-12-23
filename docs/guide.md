# Terrarium user guide

Everything the [README](../README.md) leaves out: a quick start for each provider, Docker, options, connections and troubleshooting.

## Install

Node.js 22.13 or later. Nothing from this fork is published to npm (`npx terrarium` installs an unrelated package), so run it from source or [Docker](#docker).

```bash
git clone https://github.com/Luckystrike561/terrarium.git
cd terrarium
npm install
npm run build
node dist/cli.js --provider <ids>
```

The server picks a free port and prints `http://127.0.0.1:<port>/?token=…`. Open it in a browser. `--provider` takes module ids, comma-separated, and is saved in `~/.terrarium/config.json` for later runs. Without it, the first run uses `claude`.

With [devbox](https://www.jetify.com/devbox), `devbox run install` builds everything and `devbox run start` runs herdr and omp on `127.0.0.1:8790`.

## Quick start per provider

Each agent module reads its CLI's own session store. Nothing in the agent needs configuring: start the CLI, start Terrarium with its id, and its sessions appear. The store column is the default location. Every CLI's own override variable (`CODEX_HOME`, `XDG_DATA_HOME`, …) is honored.

| Provider            | Run                     | Reads                                                                            |
| ------------------- | ----------------------- | -------------------------------------------------------------------------------- |
| herdr (multiplexer) | `--provider herdr,omp`  | `~/.config/herdr/herdr.sock`, plus [connections](#connections)                   |
| Claude Code         | `--provider claude`     | hooks in `~/.claude/settings.json` once approved, `~/.claude/projects` otherwise |
| omp                 | `--provider omp`        | `~/.omp/agent/sessions`                                                          |
| Antigravity CLI     | `--provider agy`        | `~/.gemini/antigravity-cli`                                                      |
| Cline               | `--provider cline`      | `~/.cline/data/sessions`                                                         |
| Codex               | `--provider codex`      | `~/.codex/sessions`                                                              |
| GitHub Copilot CLI  | `--provider copilot`    | `~/.copilot/session-state`                                                       |
| Cursor              | `--provider cursor`     | `~/.cursor/projects`                                                             |
| Devin               | `--provider devin`      | `~/.local/share/devin/cli/sessions.db`                                           |
| Droid               | `--provider droid`      | `~/.factory/sessions`                                                            |
| Gemini CLI          | `--provider gemini`     | `~/.gemini/tmp`                                                                  |
| Grok CLI            | `--provider grok`       | `~/.grok/sessions`                                                               |
| Hermes Agent        | `--provider hermes`     | `~/.hermes/state.db`, plus [Hermes desktop connections](#hermes-over-ssh)        |
| Kilo Code           | `--provider kilo`       | `~/.local/share/kilo/kilo.db`                                                    |
| Kimi Code           | `--provider kimi`       | `~/.kimi-code/sessions`                                                          |
| Kiro CLI            | `--provider kiro`       | `~/.kiro/sessions`                                                               |
| Letta Code          | `--provider letta`      | `~/.letta/lc-local-backend/conversations`                                        |
| Maki                | `--provider maki`       | `~/.local/state/maki/sessions`                                                   |
| MastraCode          | `--provider mastracode` | `~/.local/share/mastracode/mastra.db`                                            |
| OpenCode            | `--provider opencode`   | `~/.local/share/opencode/opencode.db`                                            |
| Pi                  | `--provider pi`         | `~/.pi/agent/sessions`                                                           |
| Qoder CLI           | `--provider qodercli`   | `~/.qoder/projects`                                                              |
| Qwen Code           | `--provider qwen`       | `~/.qwen/projects`                                                               |

What each module shows (tool activity, approvals, clean exit) is in the [supported agents table](https://luckystrike561.github.io/terrarium/#agents).

**Claude Code.** On first start the office asks before installing hooks into `~/.claude/settings.json`. Decline and the module falls back to reading transcripts. `node dist/cli.js --uninstall-hooks` removes only Terrarium's entries and keeps hooks off. To reinstall them, delete `hooksEnabled.claude.hooks` from `~/.terrarium/config.json` and restart.

**Claude quotas.** Reading Claude Code's status line, the only place it reports a Pro or Max plan's 5-hour and weekly limits, is a SEPARATE grant from the hooks above: declining or enabling one leaves the other exactly as it was. A status line you already have keeps running and prints exactly what it printed: Terrarium's runs it unchanged and, alongside it, forwards only the limits. The office shows each limit as a jar of coffee beans on the break-room coffee machine, one bean per tenth left. Hover a jar for the exact usage, the time to reset and how fresh the reading is. To reinstall the status line specifically, delete `hooksEnabled.claude.statusLine` from `~/.terrarium/config.json` and restart.

**herdr.** Every agent in a herdr pane shows its status, name and task. Add the id of each CLI you run in panes to get tool activity: with `herdr,omp`, an omp session in a pane is one character, with omp's activity and herdr's name and approvals. Panes whose CLI has no running module show status only, which is always the case for Amp.

## Docker

The image `ghcr.io/luckystrike561/terrarium` (`linux/amd64`, `linux/arm64`) runs herdr and omp on port 8790. `latest` follows `master`, and each release `vX.Y.Z` is also tagged `X.Y.Z`. `docker build -t terrarium .` builds it from a checkout.

```bash
docker run -d --name terrarium \
  -p 127.0.0.1:8790:8790 \
  -v "$HOME/.config/herdr:/home/node/.config/herdr:ro" \
  -v "$HOME/.omp/agent/sessions:$HOME/.omp/agent/sessions:ro" \
  -v terrarium-data:/home/node/.terrarium \
  ghcr.io/luckystrike561/terrarium:latest
docker logs terrarium
```

The log prints `http://127.0.0.1:8790/?token=…`. Open it on the host.

- **`~/.config/herdr`**: herdr's socket. Mount the directory, not the socket, so the connection survives a herdr restart.
- **`~/.omp/agent/sessions`, at the same absolute path**: herdr reports each omp session by its host path, and the omp module reads it there. Without it, omp agents show status but no tool activity.
- **`terrarium-data`**: `~/.terrarium/` survives `docker rm` and upgrades, and with it the SSH host keys Terrarium remembered (see [Host keys](#host-keys)).

**Other providers.** Mount the store from the [table above](#quick-start-per-provider) under `/home/node`, and pass the full argument list after the image name, since it replaces the default:

```bash
docker run -d --name terrarium \
  -p 127.0.0.1:8790:8790 \
  -v "$HOME/.codex/sessions:/home/node/.codex/sessions:ro" \
  -v "$HOME/.local/share/opencode:/home/node/.local/share/opencode" \
  -v terrarium-data:/home/node/.terrarium \
  ghcr.io/luckystrike561/terrarium:latest \
  --provider codex,opencode --host 0.0.0.0 --port 8790
```

Mount SQLite stores (devin, hermes, kilo, mastracode, opencode) read-write: SQLite creates its WAL index beside the database even for readers. A Hermes in another container or on another machine needs no mount at all: reach it with a [Hermes desktop connection](#hermes-over-ssh). Claude Code does not work in a container, because its hooks would point at container paths.

Keep the host port equal to the container port: the printed URL carries the container's port. `-p 8790:8790` without `127.0.0.1` publishes the office on every interface. The image runs as UID 1000 and herdr's socket is owner-only: if `id -u` differs, add `--user "$(id -u):$(id -g)"` and keep state in a directory you own (`-v "$HOME/.local/share/terrarium:/home/node/.terrarium"`).

**The token ends up in the container log.** Anyone who can run `docker logs` can read the URL.

## Options

```bash
node dist/cli.js --provider herdr,omp  # module ids, saved for later runs
node dist/cli.js --port 3100           # fixed port instead of a free one
node dist/cli.js --host 127.0.0.1      # bind address (default 127.0.0.1)
node dist/cli.js --uninstall-hooks     # remove Claude hooks and exit
node dist/cli.js --help
```

Binding to `0.0.0.0` exposes the office and its WebSocket to your network. Do it only on a trusted network.

### Choosing the client

Two clients draw the office while the Godot client replaces the Pixi one. The `TERRARIUM_CLIENT` environment variable picks the one the root route `/` serves:

- **unset or `pixi`**: the Pixi client, exactly as before.
- **`godot`**: the Godot client. It needs `dist/godot/`, which `npm run godot:export` builds on Linux (x86_64 or arm64). Without it the server refuses to start and says why.

Any other value is refused at startup. Whatever the variable says, each client stays on its own route of the same server, showing the same office: `/pixi/` and, once exported, `/godot/`. Both can be open at the same time. The Pixi client takes the printed `?token=…` on `/pixi/` as it does on `/`.

```bash
TERRARIUM_CLIENT=godot node dist/cli.js --provider herdr,omp
```

**Rolling back** is restarting the server without `TERRARIUM_CLIENT`, or with `TERRARIUM_CLIENT=pixi`. Nothing is rebuilt or copied, because both clients are already in `dist/`. Until the restart, the Pixi client stays at `/pixi/`.

The Godot client runs only in a secure context: open it on `127.0.0.1` or `localhost`, or over HTTPS. A browser on another machine reaching the server over plain HTTP stops at a secure-context error, so use `/pixi/` there. The Docker image ships the Godot export, so `-e TERRARIUM_CLIENT=godot` serves it at `/` there too.

The Godot export also holds a 3D office: one floor of rooms built from the office manifest, and your agents in it. At its centre stands the CTO's office, where the CTO always sits at its desk, with a door in each of its four walls, and beside it the break room every machine shares. Round them each machine gets a room of its own, five desks and a small kitchen corner, with a plaque on its back wall naming the machine in the machine's colour: this machine always, and every host a connection reaches. The rooms share their walls, a doorway open wherever two meet, so the office is one floor plan with no gap and no door onto nothing. A machine with more than five agents opens another room beside its first (`omarchy 2`, `omarchy 3`…), joined to it by a doorway. Every agent comes in through a room's doorway, walks through the doorways to where it belongs and plays what it does: typing at a desk of its own machine's rooms while it works, reading while it reads, walking to the CTO's office and raising a hand when it needs your approval, and waiting in the break room when it is done or waits for you, with a work icon over its head, a hover label and the quota jars on the break room's coffee machine. The office never shrinks under zoom 1: when it grows past the window, drag it to scroll. `TERRARIUM_GODOT_SCENE=office3d` makes the Godot client open in it, on `/godot/` and on `/` when `TERRARIUM_CLIENT=godot`. Unset or `office`, it opens in the 2D office as before, and any other value is refused at startup, so `TERRARIUM_CLIENT=godot` alone serves the Godot port of the pixel office, not the 3D one. The 3D office does not draw `~/.terrarium/layout.json`: its rooms are always the same. See [the 3D scene](architecture/godot-3d.md).

```bash
TERRARIUM_GODOT_SCENE=office3d node dist/cli.js --provider herdr,omp
```

### The token in the URL

Anyone who can reach the server can watch the office. Changing hook installation and adding, editing or removing connections is allowed only for a browser that opened the URL with its `?token=`. Treat that URL as a secret: it works from anywhere the server is reachable, and it lands in browser history and the server's request log.

The server mints a new random token on every start, so a restart or a redeploy breaks a bookmarked URL, and **Connections** then sticks on "Loading connections". Set `TERRARIUM_TOKEN` to pin it: the printed URL stays the same across restarts. It takes at least 32 characters, each a letter, a digit, `-`, `_`, `.` or `~` (`openssl rand -hex 32` makes one). Any other value, empty included, is refused at startup, with a message that names the variable but never the value. In Kubernetes, feed it from a Secret (`env[].valueFrom.secretKeyRef`), and in Docker with `-e TERRARIUM_TOKEN`. Unset, the server behaves as before.

## Connections

With the herdr or hermes module, **Connections** lists every connection the office knows, with its live state, the default first, and lets you add, edit, turn off or remove one. In the Pixi client it is on the bottom plank. In the Godot client, 2D or 3D, a **Connections** button sits at the bottom left of a page opened with the `?token=` URL, and **Alt+Shift+C** opens and closes the same menu over the office. **Escape** closes it and hands the keyboard back to the office. A character from any connection but the default session carries its label (`api @Build box`).

Each connection has a label, what runs there, and where:

- **herdr on this machine**: herdr's socket from `HERDR_SOCKET_PATH`, then `HERDR_SESSION`, then `~/.config/herdr/herdr.sock`, or another session (`~/.config/herdr/sessions/<name>/herdr.sock`) when you name one.
- **herdr over SSH**: herdr on another machine, plus an optional session name. Its agents join the office.
- **Hermes desktop** over SSH: Hermes on another machine, read over SSH by the hermes module (see [Hermes over SSH](#hermes-over-ssh)). Its sessions join the office on that machine's floor. Without the hermes module it is only saved, as below.
- **Claude desktop** or **Generic SSH** over SSH: saved once the SSH login works, and listed as _Not watched_. No module reads those applications over SSH yet, so they bring no agents and no floor.

**Add SSH host** opens the short path: a label, the host (a name, an address or a `~/.ssh/config` alias), an optional user and port, the login, what runs there (**Runs**) and whether it is the default. **SSH agent or key** leaves authentication to OpenSSH. **Password** asks for the SSH password and answers the password prompt for you. **Test login** logs in (and asks herdr for a `ping`, or reads Hermes' sessions once) without saving the connection, and **Add** saves only once that check passes. A failed check shows the last line `ssh` printed (`Host key verification failed.` for a host whose key changed, `Permission denied (publickey,password).` for a wrong password), or what Hermes is missing there. **Add local session** adds another herdr session on this machine. Shell metacharacters are refused. **Default connection** marks one connection as the default: choosing another clears it.

![The Connections menu listing three connections: this machine, a herdr host logged in with a password, and a generic SSH host](media/connections-list.png)

![The form adding an SSH host with a user, a port and a password login, its login tested](media/connections-add.png)

![The form refusing a wrong password with the sentence ssh printed](media/connections-error.png)

A connection is saved only once it was reached: herdr answers a `ping`, Hermes' database is read, any other application's SSH login succeeds. Connections live in `~/.terrarium/config.json` and reconnect on their own. A password lives apart from them, in `~/.terrarium/connection-secrets.json` (mode `0600`), and never goes back to the browser: the menu shows only _Password set_, and leaving the password empty when editing keeps the stored one. Switching the login to the SSH agent, or removing the connection, forgets it.

herdr SSH connections run `ssh -N -L` to forward the remote socket to an owner-only socket under `~/.terrarium/herdr/`. They need `ssh` on `PATH`, herdr on the remote, Unix-socket forwarding allowed by sshd (OpenSSH's default) and a POSIX `sh` there. An agent or key login runs in batch mode, so it must already work through your agent, keys and `~/.ssh/config`. A password login hands the password to `ssh` through `SSH_ASKPASS` (a small program at `~/.terrarium/ssh-askpass`), never on the command line. Remote herdr agents show status only: their transcripts are on the other machine.

### Hermes over SSH

A **Hermes desktop** connection reads Hermes where it runs, so nothing is mounted and the two need not share a machine, a volume or a Kubernetes node. It needs the hermes module (`--provider hermes`, beside any others) and, on the remote side, what the Hermes image already ships: `node` with `node:sqlite` (Node 22.13 or later) on the `PATH` of a non-interactive SSH login.

- One `ssh` per connection runs `node --no-warnings --input-type=module` there and hands it a small program on its standard input, so the remote command line never changes and never carries a secret. The program opens `$HERMES_HOME/state.db`, or `~/.hermes/state.db` when `HERMES_HOME` is unset, read-only and query-only, and prints one line of JSON per poll: the new messages every second and the sessions active in the last 30 minutes every 3 seconds, as the local module reads them. Nothing is copied and nothing is written there.
- The sessions move their characters exactly as local Hermes sessions do (tool activity, turn ends, clean exits), on that machine's floor.
- `HERMES_HOME` must be set for the SSH login itself (in the remote user's environment or a file its non-interactive shell reads) when Hermes keeps its home elsewhere. A container's own environment does not reach an SSH session.
- The menu shows the connection as _Connected_, or why it cannot read: the last line `ssh` printed, `node not found on <host>`, `no Hermes database at <path> on <host>`, or the SQLite error. It tries again after 5 seconds, then twice as long after each failure in a row, up to a minute. A link that sends nothing for 20 seconds is dropped and set up again. A broken connection holds up no other connection.

### Host keys

No terminal is needed to accept a host key, and nothing asks. As with OpenSSH's `StrictHostKeyChecking accept-new`, the first connection to a host (a **Test login** included) accepts its key and remembers it in `~/.terrarium/known_hosts`, and every later connection must present the same key. That first connection trusts the key it is shown, as answering `yes` to `ssh` does, password logins included. A changed key is refused with `Host key verification failed.`, so neither a password nor a forward ever reaches that host. Keys already in your `~/.ssh/known_hosts` still count: a host whose key differs from the one there is refused the same way. The file sits in the data directory, so in Docker or Kubernetes it lives on Terrarium's volume and a restart that wipes `~/.ssh` forgets no host.

When a key changed for a reason you trust (the host was reinstalled), compare its new fingerprint with the host's, then forget the old key with `ssh-keygen -R <host> -f ~/.terrarium/known_hosts` (`-R '[<host>]:<port>'` for a port other than 22, and through `docker exec` in a container) and connect again.

A host whose `~/.ssh/config` block sets `StrictHostKeyChecking` (to `yes`, `no` or `accept-new`) keeps that setting and its own `UserKnownHostsFile`: Terrarium adds no host key option to it. A block that sets only `UserKnownHostsFile` keeps that file, where a new key is then remembered.

### Floors

The office is a building with one floor per machine, stacked bottom to top and all on screen at once. The first floor is the machine Terrarium runs on, named after its host name: every local agent, whatever reports it (Claude, omp, herdr, …), works there. In Docker that is the container, so give it a name with `--hostname`. Each other host reached through a connection gets the next floor, named after the first connection to it.

- Two connections to one host share its floor. The host is the SSH target's host part: `pi`, `luc@pi` and `ssh://pi:2222` are one machine, while a `~/.ssh/config` alias and the address it stands for are two.
- A floor appears when its host's first connection is added, and goes with its last one, characters included. A floor whose connections are all turned off stays, empty.
- Each floor is a whole office, furnished with the bundled default layout (`layout.json` furnishes only the first floor): its own desks, lounge, CTO office and CTO queue. An agent never takes a seat or a queue spot on another machine's floor, even when its own is full.
- A building too tall for the window scrolls rather than shrinking sprites below 1x.

## Customizing the office

There is no in-app layout editor. If `~/.terrarium/layout.json` exists, the server loads it instead of the default for the first floor (other floors keep the default), including carpets, pets and named areas. Map workspace folders to areas under `standalone.areaMappings` in `~/.terrarium/config.json` (`{ "folder-name": ["Area label"] }`). Click a character, then a free seat on its floor, to move it.

The bundled art is generated: `npx tsx scripts/iso-art/generate.ts` rewrites the sprites and `npx tsx scripts/iso-art/layout.ts` the default layout.

## Upgrading from pixel-agents

The first start moves `~/.pixel-agents/` to `~/.terrarium/` and repoints the Claude hooks. Environment variables are now `TERRARIUM_*`. Docker users mount the old volume at `/home/node/.terrarium`.

## Troubleshooting

- **Empty office with `--provider herdr`.** Check herdr is running and its socket exists. **Connections**, opened with the token URL, shows each server's error, and so does the server log.
- **A herdr pane shows status but never a tool.** Add its CLI's id to `--provider`. Panes join a module's session through the id herdr reports, or, for CLIs herdr reports none for (Gemini CLI, Cline, Maki, Kiro 2), through the one live session in the pane's directory.
- **A Claude session is missing.** With hooks, the server logs `Hooks installed` at startup. Without them, `~/.claude/projects/` is scanned every few seconds, so a new session can take a moment.
- **No coffee-bean jars.** They appear after a Claude Pro or Max session's first reply, and only once the status line's own consent is granted, separately from the hooks consent above. API-key sessions report no limits. Check that `statusLine.command` in `~/.claude/settings.json` ends with `--status-line` (followed by your own status line, encoded).
- **An agent never appears.** Its CLI may keep sessions elsewhere: check the store in the [table](#quick-start-per-provider) and the CLI's override variable.
- **A Hermes desktop connection says `node not found`.** A non-interactive SSH login gets a short `PATH`. Put `node` on it there (a link in `/usr/local/bin`, or the remote user's environment), then turn the connection off and on.
