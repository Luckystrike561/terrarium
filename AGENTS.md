# House rules for coding agents

Every coding agent working in this repository follows these rules.

1. Write every deliverable (commits, pull requests, docs, changelog) in English.
2. One issue, one pull request. Never push to `master` and never merge your own pull request. Open it as a draft and let the operator or the orchestrator merge it.
3. Never commit a secret or a key. Refer to a Secret by its name only.
4. Never use a wildcard delete (`rm *`, or `rm -rf` on a path you did not name explicitly) and never run `docker system prune` or any other prune. Clean your own scratch by explicit path. Keep the token `rm` out of redirects and filenames whenever you can.
5. When you finish: remove your scratch directories, stop every background process you started, leave the worktree committed and clean, and stop. Do not keep a session alive waiting for something. The orchestrator closes the pane.
6. When your pull request conflicts, run `git merge --no-ff origin/master`. Never rewrite history to resolve it.
7. Never weaken a check or raise a budget to make a gate pass. Fix the cause, or report it.
