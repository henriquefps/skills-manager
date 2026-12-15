# Same skills on every computer

If you use coding agents on more than one computer, your skills drift: you improve a skill on one machine and the
others keep the old copy, or never get it. This guide sets up one private git repo as the home of your own skills
and your global `CLAUDE.md`, so every computer runs the same setup and a change made on any of them reaches the
others with one command. [`examples/agent-setup/`](../examples/agent-setup/) is a ready-to-copy template of that repo.

skm needs no special mode for this. It works on whatever is in `~/.agents/skills`, and a skill whose folder there is
a link into the repo has the status `ok`, like a real folder.

## How it works

- **One private repo, cloned to `~/agent-setup` on every computer.** It holds:
  - your skills in `skills/` (active) and `skills-inactive/`;
  - your global rules in `claude/CLAUDE.md`, plus one file per computer in `claude/machines/<host>.md`;
  - a list of the skills you install from other repos (`skills.json`);
  - your computers (`machines.json`).
- **Links, not copies.** `~/.agents/skills/<name>` and `~/.claude/skills/<name>` are links into the repo (directory
  junctions on Windows). Editing a skill, by hand or through an agent, edits the repo.
- **Shared rules plus per-computer rules, on one branch.** Each computer's `~/.claude/CLAUDE.md` is two imports:

  ```
  @~/agent-setup/claude/CLAUDE.md
  @~/agent-setup/claude/machines/<host>.md
  ```

  A rule that holds everywhere goes in the shared file; what is true for one machine only (its role, what must not
  run there) goes in its own file. Avoid one branch per computer: every shared change would then have to be merged
  into each branch, and the branch you forget is the drift you wanted to end.
- **Skills from other repos are not copied.** Third-party skills, and your own skills that ship inside a project
  repo, stay in their source. `skills.json` lists them, the setup installs the missing ones with `npx skills add`, and
  `skm outdated` / `skm update` keep them current.
- **Sync is git.** `node ~/agent-setup/setup.mjs sync "what changed"` commits, pushes, and then runs `git pull` and
  the setup over SSH on every other computer that is online. Tell your agent to run it when you say "sync", in the
  shared `CLAUDE.md`.
- **Offline computers catch up by themselves.** A `SessionStart` hook pulls the repo in the background at the start
  of every agent session (the session after that sees the changes). When the checkout has unsynced changes, it skips
  the pull and tells the session instead.
- **Per-computer choices.** In `machines.json`, `activate` switches an inactive skill on for one computer and `skip`
  keeps a skill off one computer entirely. Moving a skill between `skills/` and `skills-inactive/` switches it for
  all of them.
- **Nothing is deleted.** What the setup replaces (an old skill folder, the previous `CLAUDE.md`) goes to
  `~/.agents/backup-<date>/`.
- **No background service.** Nothing runs between sessions: the hook does the pull and SSH does the rest.

Why not copy skills over SSH, or run a file-sync service? Git gives you history and an easy undo when an agent's edit
goes wrong. It also flags it when two computers changed the same skill, lets any computer be the one where you edit,
and lets a computer that was offline catch up by pulling.

## Moving an existing setup in

1. Create a private repo from the template and clone it to `~/agent-setup` on the computer you use most.
2. For each skill you wrote, copy the newest version you have, from whichever computer has it, into `skills/` or
   `skills-inactive/`. `skm list --json` on each computer shows what it has, and `skm diff` helps compare copies.
3. List the skills you installed from other repos in `skills.json`. Their repo and path are in
   `~/.agents/.skill-lock.json`.
4. Split your current global `CLAUDE.md` files into the shared part and one file per computer.
5. Fill in `machines.json` and run `node ~/agent-setup/setup.mjs --host <name>` on each computer. The old folders
   go to the backup folder, so you can compare before deleting anything.

## Pitfalls

- **Git logins in the OS keychain don't work over SSH.** On Windows (Credential Manager) and macOS (login keychain),
  the GitHub login that `gh auth login` stores can't be read from an SSH session. That breaks `sync` for that
  computer, even though git works in its own terminal. Give that computer's SSH key access to this one repo with a
  deploy key, and use the SSH remote there:

  ```sh
  gh repo deploy-key add <its id_ed25519.pub> -R <you>/agent-setup --allow-write --title <host>
  git -C ~/agent-setup remote set-url origin git@github.com:<you>/agent-setup.git
  ```

  External skills from your own private repos still install only from a local session. The hook installs them at
  that computer's next agent session.
- **Windows.** Links are directory junctions, which need no admin rights. The setup uses Node, so it runs the same way
  everywhere; on Windows the agent hook runs in Git Bash.
- **`npx skills add` copies by default.** The setup passes `--symlink` so the skill lands in `~/.agents/skills`. A
  folder that ended up only in `~/.claude/skills` is moved there and linked, as `skm normalize` would do.
- **Turning a skill on or off with skm on one computer is local.** The next setup run puts it back as the repo says.
  To make it stick, change `machines.json` or move the folder in the repo.
