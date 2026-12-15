#!/usr/bin/env node
// Apply this repo to the computer it runs on, or push it to the others. See README.md.
//
//   node setup.mjs [--host <name>] [--quiet]   apply: skill links, external skills, CLAUDE.md, hook
//   node setup.mjs sync ["message"]            commit + push here, then pull + apply on every other machine
//
// Idempotent. Nothing is deleted: whatever is in the way goes to ~/.agents/backup-<date>/.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.dirname(fileURLToPath(import.meta.url));
const HOME = os.homedir();
const WIN = process.platform === 'win32';
const args = process.argv.slice(2);
const quiet = args.includes('--quiet');
const log = (...m) => quiet || console.log(...m);
const today = new Date().toISOString().slice(0, 10);
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(REPO, f), 'utf8'));
const machines = readJson('machines.json');
const { external, retired } = readJson('skills.json');
const git = (...a) => execFileSync('git', ['-C', REPO, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

const A = path.join(HOME, '.agents', 'skills');
const AI = path.join(HOME, '.agents', 'skills-inactive');
const C = path.join(HOME, '.claude', 'skills');
const CI = path.join(HOME, '.claude', 'skills-inactive');

// ---- which machine is this ------------------------------------------------

function hostName() {
  const file = path.join(HOME, '.config', 'agent-setup', 'host');
  const i = args.indexOf('--host');
  if (i >= 0) {
    const name = args[i + 1];
    if (!machines[name]) throw new Error(`unknown host "${name}": add it to machines.json first`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${name}\n`);
    return name;
  }
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  throw new Error(`first run on this computer: pass --host <name> (${Object.keys(machines).join(', ')})`);
}

// ---- file helpers -------------------------------------------------------------

const lstat = (p) => fs.lstatSync(p, { throwIfNoEntry: false });
const real = (p) => {
  try {
    return fs.realpathSync(p);
  } catch {
    return null;
  }
};

/** Move `p` into ~/.agents/backup-<date>/, keeping its path relative to home. */
function backup(p) {
  const base = path.join(HOME, '.agents', `backup-${today}`, path.relative(HOME, p));
  let dest = base;
  for (let n = 2; lstat(dest); n++) dest = `${base}-${n}`;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.renameSync(p, dest);
  log(`  backed up ${p} -> ${dest}`);
}

/** Remove a link (symlink or junction) without touching its target. */
function unlink(p) {
  try {
    fs.unlinkSync(p);
  } catch {
    fs.rmdirSync(p); // Windows directory junctions
  }
}

/** Nothing at `p`: links are removed, real files and folders are backed up. */
function ensureAbsent(p) {
  const st = lstat(p);
  if (!st) return;
  if (st.isSymbolicLink()) {
    unlink(p);
    log(`  unlinked ${p}`);
  } else backup(p);
}

/** `link` is a directory link to `target` (relative symlink; absolute junction on Windows). */
function ensureLink(link, target) {
  const st = lstat(link);
  if (st?.isSymbolicLink() && real(link) && real(link) === real(target)) return;
  if (st) ensureAbsent(link);
  fs.mkdirSync(path.dirname(link), { recursive: true });
  if (WIN) fs.symlinkSync(path.resolve(target), link, 'junction');
  else fs.symlinkSync(path.relative(real(path.dirname(link)), real(target) ?? target), link);
  log(`  linked ${link}`);
}

/** `dest` has the same content as `src`: a file symlink, or a copy on Windows. Something else in the way is backed up. */
function ensureFile(dest, src, { mode } = {}) {
  const st = lstat(dest);
  if (!WIN && st?.isSymbolicLink() && real(dest) === real(src)) return;
  if (WIN && st?.isFile() && fs.readFileSync(dest).equals(fs.readFileSync(src))) return;
  if (st) ensureAbsent(dest);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (WIN) fs.copyFileSync(src, dest);
  else fs.symlinkSync(src, dest);
  if (mode) fs.chmodSync(src, mode);
  log(`  installed ${dest}`);
}

// ---- apply --------------------------------------------------------------------

function apply() {
  const host = hostName();
  const machine = machines[host];
  if (!machine) throw new Error(`host "${host}" is not in machines.json`);
  log(`agent-setup: applying to ${host}`);
  const skip = new Set(machine.skip ?? []);

  // 1. Your skills: links into this repo, active or inactive per machine.
  for (const [dir, activeHere] of [['skills', true], ['skills-inactive', false]]) {
    for (const name of fs.readdirSync(path.join(REPO, dir))) {
      if (name.startsWith('.') || skip.has(name)) continue;
      const src = path.join(REPO, dir, name);
      if (activeHere || machine.activate?.includes(name)) {
        ensureLink(path.join(A, name), src);
        ensureAbsent(path.join(AI, name));
        ensureLink(path.join(C, name), WIN ? src : path.join(A, name));
        ensureAbsent(path.join(CI, name));
      } else {
        ensureLink(path.join(AI, name), src);
        for (const p of [path.join(A, name), path.join(C, name), path.join(CI, name)]) ensureAbsent(p);
      }
    }
  }

  // 2. Skills that left the setup, or that this machine skips.
  for (const name of [...retired, ...skip]) for (const root of [A, AI, C, CI]) ensureAbsent(path.join(root, name));

  // 3. Skills installed from their own repos: only when missing (updates come from `skm update`).
  for (const [name, source] of Object.entries(external)) {
    if (skip.has(name)) continue;
    const [a, c] = [path.join(A, name), path.join(C, name)];
    if (!lstat(a) && !lstat(path.join(AI, name))) {
      if (!lstat(c)?.isDirectory()) {
        log(`  installing ${name} from ${source}`);
        const r = spawnSync('npx', ['-y', 'skills', 'add', source, '--skill', name, '-g', '-a', 'claude-code', '-y', '--full-depth', '--symlink'], {
          stdio: quiet ? 'ignore' : 'inherit',
          shell: WIN,
        });
        if (r.status !== 0) console.error(`agent-setup: could not install ${name} from ${source}`);
      }
      // A real folder only in ~/.claude/skills moves to the agents store, like skm normalize does.
      if (!lstat(a) && lstat(c)?.isDirectory() && !lstat(c).isSymbolicLink()) {
        fs.mkdirSync(A, { recursive: true });
        fs.renameSync(c, a);
        log(`  moved ${c} -> ${a}`);
      }
    }
    if (lstat(a)) ensureLink(c, a);
  }

  // 4. Global CLAUDE.md: the shared rules plus this machine's.
  const claudeMd = path.join(HOME, '.claude', 'CLAUDE.md');
  const want = `@~/agent-setup/claude/CLAUDE.md\n@~/agent-setup/claude/machines/${host}.md\n`;
  const have = fs.existsSync(claudeMd) ? fs.readFileSync(claudeMd, 'utf8') : null;
  if (have !== want) {
    if (have !== null) backup(claudeMd);
    fs.writeFileSync(claudeMd, want);
    log(`  wrote ${claudeMd}`);
  }

  // 5. SessionStart hook: keeps this repo current on every session.
  ensureFile(path.join(HOME, '.claude', 'hooks', 'agent-setup.sh'), path.join(REPO, 'claude', 'hooks', 'session-start.sh'), { mode: 0o755 });
  // Register it once on a new computer. Other hooks live in the same file: append, never replace.
  const settingsFile = path.join(HOME, '.claude', 'settings.json');
  const settings = fs.existsSync(settingsFile) ? JSON.parse(fs.readFileSync(settingsFile, 'utf8')) : {};
  const starts = (settings.hooks ??= {}).SessionStart ??= [];
  if (!JSON.stringify(starts).includes('agent-setup.sh')) {
    if (fs.existsSync(settingsFile)) fs.copyFileSync(settingsFile, `${settingsFile}.bak-${today}`);
    starts.push({
      hooks: [{ type: 'command', command: '"$HOME/.claude/hooks/agent-setup.sh" 2>/dev/null || true', timeout: 10 }],
    });
    fs.writeFileSync(settingsFile, `${JSON.stringify(settings, null, 2)}\n`);
    log(`  registered the SessionStart hook in ${settingsFile}`);
  }

  log('agent-setup: done');
}

// ---- sync ---------------------------------------------------------------------

function sync() {
  const host = hostName();
  git('add', '-A');
  const changed = git('diff', '--cached', '--name-only');
  if (changed) {
    const tops = [...new Set(changed.split('\n').map((f) => f.split('/').slice(0, f.startsWith('skills') ? 2 : 1).join('/')))];
    const message = args[1] && !args[1].startsWith('--') ? args[1] : `Update ${tops.join(', ')} (from ${host})`;
    git('commit', '-q', '-m', message);
    log(`committed: ${message}`);
  }
  git('pull', '--rebase', '-q');
  git('push', '-q');
  log('pushed');
  apply();

  for (const [name, m] of Object.entries(machines)) {
    if (name === host) continue;
    const cmd =
      m.shell === 'cmd'
        ? 'cd /d %USERPROFILE%\\agent-setup && git pull --ff-only -q && node setup.mjs --quiet'
        : 'export PATH=/opt/homebrew/bin:/usr/local/bin:$PATH; cd ~/agent-setup && git pull --ff-only -q && node setup.mjs --quiet';
    const r = spawnSync('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', m.ssh, cmd], { encoding: 'utf8', timeout: 180000 });
    const err = `${r.stderr ?? ''}`.trim().split('\n').pop();
    if (r.status === 0) log(`${name}: up to date`);
    else if (r.status === 255) log(`${name}: offline (it catches up at its next Claude session)`);
    else log(`${name}: failed: ${err || r.error?.message}`);
  }
}

try {
  if (args[0] === 'sync') sync();
  else apply();
} catch (err) {
  console.error(`agent-setup: ${String(err.stderr || err.message).trim()}`);
  process.exit(1);
}
