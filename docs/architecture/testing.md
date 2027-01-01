# Testing

Four tiers, each with its own framework. The commands are in `CLAUDE.md` and `CONTRIBUTING.md`.

## Server unit and integration (Vitest)

`server/__tests__/` covers the shared runtime, persistence, providers, the HTTP and WebSocket server, the CLI and the e2e scenario runner. Representative suites:

| File                                  | Coverage                                                                                                                                                                                    |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `agentStateStore.test.ts`             | Mutations, EventEmitter events, snapshot                                                                                                                                                    |
| `agentEventHandler.test.ts`           | Event application: pending/live sessions, sessionRef joins, providerId, coarse and presentation events                                                                                      |
| `agentRuntime.restorePalette.test.ts` | Restore through the module: persisted id/palette, leads first, gone sessions dropped, dispose keeps the persisted list                                                                      |
| `claudeHookHandler.test.ts`           | Claude hook routing on the module's private state: buffering, pending adoption, `/clear`, team gating                                                                                       |
| `claudeRunningModule.test.ts`         | The running Claude module against a fake host: adoption, presentation events, teammates, restore, dismiss                                                                                   |
| `claudeBackgroundLifecycle.test.ts`   | Named background teammates through the runtime: LEAD badge, removal on completion, restart restore                                                                                          |
| `claudeFileWatcherDismissal.test.ts`  | `DismissalTracker` integration                                                                                                                                                              |
| `inlineTeammates.test.ts`             | Inline-teammate helpers                                                                                                                                                                     |
| `claude.test.ts`                      | `normalizeHookEvent` per Claude event, module shape                                                                                                                                         |
| `claudeHookInstaller.test.ts`         | Atomic install and uninstall, unparseable-file and non-array abort, throwing writes, mode preservation, backup, hook identity, event-scope migration                                        |
| `consentFlow.test.ts`                 | In-app consent over the wire: who is asked, what each answer writes, Back-and-revise semantics, answer serialization                                                                        |
| `claude-hook.test.ts`                 | Spawned hook script integration (needs `dist/hooks/claude-hook.js`, so build first)                                                                                                         |
| `providerModules.test.ts`             | The three module configurations end to end                                                                                                                                                  |
| `server.test.ts`                      | HTTP lifecycle, auth, `/ws`, broadcast                                                                                                                                                      |
| `httpServerWs.test.ts`                | The `/ws` gate: same-origin connection, `?token=` privilege                                                                                                                                 |
| `httpServerClients.test.ts`           | Office client routes: `/pixi/`, `/godot/`, the `TERRARIUM_CLIENT` root, precompressed export, 404s, no start without an export, the page `TERRARIUM_GODOT_SCENE` launches into the 3D scene |
| `mockClaudeRunner.test.ts`            | E2E scenario runner sanity                                                                                                                                                                  |
| `godotWheelBurst.test.ts`             | `godot:check`'s verdict on a wheel burst: pass, failure or a warning that it was too slow to measure                                                                                        |

`server/__tests__/fakeHerdr.ts` is a fake herdr socket server shared by the herdr suites. `fakeHermes.ts` writes a Hermes database the way Hermes does, for the local and the SSH Hermes suites, and `fakeRemoteAgent.ts` is an agent module reading `hermesDesktop` connections whose links a test drives. `hermesSsh.test.ts` runs the real remote reader through the stand-in `ssh` below, against a real database in the fake remote home.

## Webview unit (Vitest, Node runner)

`webview-ui/test/` covers office state, layout serialization, seating, the iso sort, the fitted view, the backdrop, the Intro tour reducer, assets and Vite/browser wiring. Logic under test is kept DOM-free (for example `introTourState.ts`, `seatPlacement.ts`, `matrixEffectState.ts`, `officeCanvasCursor.ts`) so it runs in Node.

E2E is preferred over webview unit tests for user-facing behaviour. Contributors change webview internals constantly, and unit tests on internals would make them update those tests on top of feature work. E2E pins user-facing behaviour, which is stable across internal refactors.

## End-to-end (Playwright)

`e2e/` contains Playwright tests against a standalone Fastify server, Chromium only. The generated [e2e inventory](../../e2e/README.md) is the source of truth for current specs, scenarios and `@area:` coverage. Before writing a new spec, read `e2e/README.md` → "Mocking model & rules": it is normative for the process-boundary principle, the append-only transcript rule, assert-on-visible-outcomes, and the one standalone-server exception.

- **Mock claude.** Tests never invoke the real `claude`. A bash script (`e2e/fixtures/mock-claude`, with `mock-claude.cmd` for Windows) is copied into an isolated `bin/` and prepended to `PATH`. The scenario runner (`e2e/fixtures/mock-claude-runner.cjs`) plays `claudeScenario(...).at(ms).appendJsonl(record).emitHook(event).holdOpenFor(ms).build()` as timed JSONL writes and hook events.
- **Fake SSH.** `e2e/fixtures/fake-ssh.cjs` stands in for the OpenSSH client for the connections specs and the server's SSH suites, and `e2e/helpers/herdr.ts` fakes a herdr server and `e2e/helpers/hermes.ts` a Hermes database. A remote command runs on this machine under the host's home and env, reading the stand-in's stdin and writing as it goes, so the Hermes reader runs for real behind it. Its hosts can demand a password through askpass, carry an ssh_config block that `ssh -G` prints, drop their first `failRuns` connections as a booting host does, and present a host key, checked as OpenSSH checks it against the known_hosts files the run names: accepted and remembered under `accept-new`, refused when it changed, or asked about through askpass. Every run appends its argv to `fake-ssh-argv.log`, so a spec can prove a password never reached a command line.
- **Isolation.** Each test gets its own `tmpHome`, workspace directory and mock-log file.
- **Allure labels.** The `_allureLabels` auto-fixture reads `@area:<tag>` from `testInfo.tags` and applies the matching Allure epic.
- **Inventory.** `e2e/README.md` carries a generated section between `<!-- BEGIN:E2E-INVENTORY -->` and `<!-- END:E2E-INVENTORY -->`. `npm run e2e:inventory` regenerates it.

**In CI.** `.github/workflows/e2e-tests.yml` installs the Chromium of the lockfile's Playwright version and runs every test. It splits the suite over three jobs (`--shard`) of one worker each: several workers on one of GitHub's machines starve the browser until timing assertions fail, and two jobs took more than 15 minutes on its slower ones. `e2e/retry-summary-reporter.ts`, active when `GITHUB_STEP_SUMMARY` is set, lists on the run's summary page each test that needed a retry, or says there were none. A test that passes on its retry keeps the check green. When a test fails, the run has a downloadable `e2e-report-…` artifact: the Playwright HTML report with the failed tests' videos in it. Unzip it and open it with `npx playwright show-report <directory>`.

**Reproducing slow-runner failures.** Run `npm run e2e -- --workers=1 --grep "<test>"`. For Linux fidelity, run inside `mcr.microsoft.com/playwright:v1.58.2-noble` Docker with `--cpus=2 --memory=4g` to simulate a throttled machine.

**Allure HTML report.** Viewing it via `file://` fails, because browsers block `fetch()` from local files. Use `npm run test:report:open`.

## Godot client (GDScript, pinned editor)

`godot/tests/` holds GDScript suites, one `*_test.gd` per suite, whose `test_*` methods each return the failures they found. `npm run godot:test` (`scripts/godot/test.mjs`) runs `run_tests.gd` headless with the pinned, hash-checked Godot editor on a fresh copy of the project, and fails on a failed test, on no test at all, or on any Godot error printed along the way. `.gdignore` keeps the suites out of the web export. `.github/workflows/godot.yml` runs them on every pull request and every push to `master`.

| File                         | Coverage                                                                                                                                                                                                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `office3d_placement_test.gd` | Where the 3D office puts the CTO and every agent on synthetic rosters of 0, 1, 8, 24 and 40 agents in the generated modules: the CTO's desk, the CTO's office, the break room, desks of the agent's own machine only, rooms opened and closed with the roster, routes          |
| `office3d_modular_test.gd`   | The modular office: rooms per machine (1 agent, 7 agents in two rooms, 3 machines, 25 agents in five rooms), idle agents of every machine in the break room, a machine change, the cell order round the hub, no overlap, plaques, colours, the camera at zoom 1 and its scroll |

## Generated-file drift

`.github/workflows/unit-tests.yml` builds the project and runs `npm test` (the webview, server and package contract tests) on every pull request and every push to `master`. `.github/workflows/e2e-tests.yml` builds the project and runs the whole end-to-end suite on the same events. No workflow runs the AsyncAPI and e2e inventory drift checks. Besides the Docker image and website workflows, `.github/workflows/assets.yml` runs `npm run assets:validate` and `server/__tests__/officeManifest.test.ts` on every push and pull request, so a sprite sheet that disagrees with the office manifest fails in CI, and it reruns `npm run assets:generate` and fails if that changes anything under `webview-ui/public/assets`, so art or a manifest left stale by a generator or constant change fails too. The rest runs locally, and the husky `pre-push` hook enforces the drift guarantees: it runs `npm run check-types`, regenerates `core/src/messages.ts`, the generated art with `assets/office-manifest.json`, and the e2e inventory, and fails on any diff in them.
