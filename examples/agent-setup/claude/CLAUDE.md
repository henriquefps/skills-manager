# Global preferences

- Answer in short, plain sentences. Say what you skipped and any risk at the end.
- Never put credentials in a repo. Use your secret manager or environment variables.
- **My setup lives in `~/agent-setup`** (a private git repo, cloned on every computer): these global rules
  (`claude/CLAUDE.md`, plus `claude/machines/<host>.md` per computer) and my skills (`skills/` and
  `skills-inactive/`; the folders in `~/.agents/skills` and `~/.claude/skills` are links into it). Change rules and
  skills there, never in one computer's copy. When I say "sync", run
  `node ~/agent-setup/setup.mjs sync "<what changed>"`: it commits, pushes and updates every other computer that is
  online. Offline ones catch up at their next Claude session.
