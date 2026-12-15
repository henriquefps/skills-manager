#!/bin/sh
# SessionStart hook (installed as ~/.claude/hooks/agent-setup.sh by setup.mjs).
#
# Keeps ~/agent-setup current: pulls and re-applies it in the background, so this
# computer picks up what the others pushed (the next session sees it). If the
# checkout has unsynced changes, it tells the session how to sync them.
#
# Prints nothing when there is nothing to say. Anything unexpected: exit 0.
# This hook must never block a session from starting.

cat >/dev/null 2>&1

setup="$HOME/agent-setup"
[ -d "$setup/.git" ] || exit 0

dirty=$(git -C "$setup" status --porcelain 2>/dev/null | wc -l | tr -d ' ')
if [ "${dirty:-0}" -gt 0 ]; then
  jq -n --arg m "~/agent-setup (skills and global CLAUDE.md shared by all computers) has $dirty unsynced change(s). When the task that changed them is done, offer to sync them: node ~/agent-setup/setup.mjs sync \"<message>\"." \
    '{hookSpecificOutput: {hookEventName: "SessionStart", additionalContext: $m}}' 2>/dev/null
else
  (git -C "$setup" pull --ff-only -q && node "$setup/setup.mjs" --quiet) </dev/null >/dev/null 2>&1 &
fi
exit 0
