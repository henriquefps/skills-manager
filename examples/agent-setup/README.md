# agent-setup

Your coding-agent setup, shared by all your computers: global Claude Code rules, your own skills and the skills you
install from other repos. Copy this folder into a new private git repo, clone that repo to `~/agent-setup` on every
computer and run the setup. Each computer then has the same skills and rules. The git history is the changelog of your
setup.

## What is here

| Path | What it is | Where it ends up |
| --- | --- | --- |
| `claude/CLAUDE.md` | Rules for every computer | imported by `~/.claude/CLAUDE.md` |
| `claude/machines/<host>.md` | What is true for one computer only | imported by that computer's `~/.claude/CLAUDE.md` |
| `claude/hooks/session-start.sh` | `SessionStart` hook: keeps this repo current and reports unsynced changes | `~/.claude/hooks/agent-setup.sh` (symlink; a copy on Windows) |
| `skills/<name>/` | Your skills, active on every computer | `~/.agents/skills/<name>` and `~/.claude/skills/<name>` link here |
| `skills-inactive/<name>/` | Your skills kept but switched off | `~/.agents/skills-inactive/<name>` links here |
| `skills.json` | `external`: skills installed from their own repo (`name: owner/repo`); `retired`: names removed from every computer | installed with `npx skills add` |
| `machines.json` | Your computers: SSH target, shell (`sh` or `cmd`), `activate` (inactive skills switched on for that computer only) and `skip` (skills that computer never gets) | read by `setup.mjs` |
| `setup.mjs` | Applies the repo to this computer, or syncs it to the others | |

Each computer's `~/.claude/CLAUDE.md` has two lines:

```
@~/agent-setup/claude/CLAUDE.md
@~/agent-setup/claude/machines/<host>.md
```

## Day to day

- **Edit in place.** The skills in `~/.agents/skills` and `~/.claude/skills` are links into this repo. Editing a
  skill, or a file in `claude/`, changes the repo. A new skill goes in `skills/<name>/`.
- **Sync.** `node ~/agent-setup/setup.mjs sync "what changed"` commits, pulls with rebase, pushes, then runs
  `git pull` and the setup over SSH on every other computer in `machines.json`. It reports each one as up to date,
  offline or failed. The example `claude/CLAUDE.md` tells your agent to run it when you say "sync".
- **Offline computers catch up by themselves.** At the start of every Claude session the hook pulls this repo and
  re-applies it in the background. The next session sees the changes. If the checkout has unsynced changes, the hook
  skips the pull and tells the session instead.
- **On or off per computer.** Move a skill between `skills/` and `skills-inactive/` to switch it for every computer.
  Add it to a computer's `activate` list to switch it on there only, or to `skip` to keep it off there.
- **External skills** install only when missing. Update them from their source (for example with `skm update`).
- **Nothing is deleted.** Whatever the setup replaces (an old skill folder, the previous `CLAUDE.md`) moves to
  `~/.agents/backup-<date>/`.

## Setting up a new computer

1. Install the tools: Git, Node.js 20+, `jq` (the hook uses it) and the GitHub CLI, signed in with `gh auth login`.
   On Windows, Claude Code runs hooks with Git Bash.
2. Add the computer to `machines.json` and write `claude/machines/<host>.md`, from a computer that has the repo.
   Then sync.
3. Clone and apply:

   ```sh
   gh repo clone <your-github-user>/agent-setup ~/agent-setup
   node ~/agent-setup/setup.mjs --host <host>
   ```

   `--host` is needed once. It is remembered in `~/.config/agent-setup/host`.

The setup links your skills, installs the external ones, writes `~/.claude/CLAUDE.md`, installs the hook and
registers it in `~/.claude/settings.json` once. Your other hooks in that file stay as they are. Open a new Claude
session to load the new rules and hook.

## SSH and git credentials

`sync` runs `git pull` over SSH on the other computers. If git on one of them keeps the GitHub login in the OS
keychain (Windows Credential Manager, the macOS keychain), an SSH session can't read it and the pull fails. Give that
computer's SSH key access to this repo only, from a computer with `gh`:

```sh
gh repo deploy-key add <its id_ed25519.pub> -R <your-github-user>/agent-setup --allow-write --title <host>
```

Then use the SSH remote there: `git -C ~/agent-setup remote set-url origin git@github.com:<your-github-user>/agent-setup.git`.

External skills from private repos then install only in a local session. The hook does it at the next Claude session
on that computer.
