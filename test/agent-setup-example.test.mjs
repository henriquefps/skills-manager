import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { mkSkill, tmp, write } from './fixture.mjs';

const EXAMPLE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'examples', 'agent-setup');

function setup() {
  const root = tmp();
  const repo = path.join(root, 'agent-setup');
  const home = path.join(root, 'home');
  fs.cpSync(EXAMPLE, repo, { recursive: true });
  fs.mkdirSync(home);
  mkSkill(path.join(repo, 'skills-inactive'), 'idle');
  mkSkill(path.join(repo, 'skills-inactive'), 'boost');
  mkSkill(path.join(repo, 'skills'), 'skipme');
  write(path.join(repo, 'skills.json'), JSON.stringify({ external: {}, retired: ['old'] }));
  write(
    path.join(repo, 'machines.json'),
    JSON.stringify({ a: { ssh: 'x@a', shell: 'sh', activate: ['boost'] }, b: { ssh: 'x@b', shell: 'sh', skip: ['skipme'] } }),
  );
  const run = (...a) => spawnSync(process.execPath, [path.join(repo, 'setup.mjs'), ...a], { encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home } });
  return { repo, home, run };
}

const real = (p) => fs.realpathSync(p);
const exists = (p) => fs.lstatSync(p, { throwIfNoEntry: false }) !== undefined;

test('first run without --host fails with a clear message', () => {
  const { run, home } = setup();
  const r = run();
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /pass --host/);
  assert.ok(!exists(path.join(home, '.claude')));
});

test('links active, inactive, activate and skip skills', () => {
  const { repo, home, run } = setup();
  const r = run('--host', 'a');
  assert.equal(r.status, 0, r.stderr);
  const [A, AI, C] = ['.agents/skills', '.agents/skills-inactive', '.claude/skills'].map((d) => path.join(home, d));
  assert.equal(real(path.join(A, 'example-skill')), real(path.join(repo, 'skills/example-skill')));
  assert.equal(real(path.join(C, 'example-skill')), real(path.join(repo, 'skills/example-skill')));
  assert.equal(real(path.join(AI, 'idle')), real(path.join(repo, 'skills-inactive/idle')));
  assert.ok(!exists(path.join(A, 'idle')) && !exists(path.join(C, 'idle')));
  assert.equal(real(path.join(A, 'boost')), real(path.join(repo, 'skills-inactive/boost')));
  assert.equal(real(path.join(C, 'boost')), real(path.join(repo, 'skills-inactive/boost')));
  assert.equal(fs.readFileSync(path.join(home, '.config/agent-setup/host'), 'utf8').trim(), 'a');

  // The host is remembered; machine b skips one skill and does not activate boost.
  assert.equal(run('--host', 'b').status, 0);
  assert.ok(!exists(path.join(A, 'skipme')) && !exists(path.join(C, 'skipme')));
  assert.ok(!exists(path.join(A, 'boost')) && !exists(path.join(C, 'boost')));
  assert.equal(real(path.join(AI, 'boost')), real(path.join(repo, 'skills-inactive/boost')));
});

test('a real folder in the way and retired skills are moved to the backup', () => {
  const { home, run } = setup();
  write(path.join(home, '.claude/skills/example-skill/SKILL.md'), 'mine');
  write(path.join(home, '.agents/skills/old/SKILL.md'), 'old');
  assert.equal(run('--host', 'a').status, 0);
  const backups = fs.readdirSync(path.join(home, '.agents')).filter((d) => d.startsWith('backup-'));
  assert.equal(backups.length, 1);
  const b = path.join(home, '.agents', backups[0]);
  assert.equal(fs.readFileSync(path.join(b, '.claude/skills/example-skill/SKILL.md'), 'utf8'), 'mine');
  assert.ok(exists(path.join(b, '.agents/skills/old/SKILL.md')));
  assert.ok(!exists(path.join(home, '.agents/skills/old')));
  assert.ok(fs.statSync(path.join(home, '.claude/skills/example-skill/SKILL.md')).isFile());
});

test('CLAUDE.md gets two imports and the old one is backed up', () => {
  const { home, run } = setup();
  write(path.join(home, '.claude/CLAUDE.md'), 'old rules\n');
  assert.equal(run('--host', 'a').status, 0);
  assert.equal(
    fs.readFileSync(path.join(home, '.claude/CLAUDE.md'), 'utf8'),
    '@~/agent-setup/claude/CLAUDE.md\n@~/agent-setup/claude/machines/a.md\n',
  );
  const backups = fs.readdirSync(path.join(home, '.agents')).filter((d) => d.startsWith('backup-'));
  assert.equal(fs.readFileSync(path.join(home, '.agents', backups[0], '.claude/CLAUDE.md'), 'utf8'), 'old rules\n');
});

test('the hook is installed and registered once; a second run changes nothing', () => {
  const { repo, home, run } = setup();
  const file = path.join(home, '.claude/settings.json');
  write(file, JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'other.sh' }] }] }, theme: 'dark' }));
  assert.equal(run('--host', 'a').status, 0);
  const settings = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(settings.theme, 'dark');
  assert.equal(settings.hooks.SessionStart.length, 2);
  assert.match(JSON.stringify(settings.hooks.SessionStart[0]), /other\.sh/);
  assert.equal(real(path.join(home, '.claude/hooks/agent-setup.sh')), real(path.join(repo, 'claude/hooks/session-start.sh')));

  const second = run();
  assert.equal(second.status, 0);
  assert.equal(second.stdout.trim(), 'agent-setup: applying to a\nagent-setup: done');
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).hooks.SessionStart.length, 2);
});
