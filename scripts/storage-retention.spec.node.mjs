import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  mkdtempSync,
  writeFileSync,
  mkdirSync,
  utimesSync,
  existsSync,
  rmSync,
  symlinkSync,
  realpathSync,
  openSync,
  closeSync,
  copyFileSync,
  chmodSync,
  lstatSync,
  lutimesSync,
  readdirSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import {
  planRetention,
  applyPlan,
  runRetention,
  activitySnapshot,
} from './storage-retention.mjs'

const DAY = 86_400_000
const now = Date.now()
const idle = { available: true, open: [], working: [] }
const policy = (changes = {}) => ({
  version: 1,
  rules: [
    {
      path: '.qa',
      mode: 'children',
      maxAgeDays: 14,
      maxGiB: 2,
      keepNewest: 3,
      quietHours: 24,
      ...changes,
    },
  ],
})
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'storage-retention-'))
  execFileSync('git', ['init', '-q', root])
  writeFileSync(join(root, '.gitignore'), '.qa/\n.turbo/\n')
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}
function run(root, name, age, { file = 'screenshot.png', bytes = 8 } = {}) {
  const path = join(root, '.qa', name)
  mkdirSync(path, { recursive: true })
  writeFileSync(join(path, file), Buffer.alloc(bytes))
  const time = new Date(now - age * DAY)
  utimesSync(join(path, file), time, time)
  utimesSync(path, time, time)
  return path
}
const options = { now, activity: idle }
const selected = (plan) =>
  plan.plans.flatMap((p) => p.entries).filter((e) => e.reason)

test('preview is read-only; expiration removes old evidence but preserves recent output', (t) => {
  const root = fixture(t),
    old = run(root, 'old', 20),
    recent = run(root, 'new', 1)
  const preview = runRetention(root, policy(), options)
  assert.equal(selected(preview).length, 1)
  assert.ok(existsSync(old))
  const result = runRetention(root, policy(), { ...options, apply: true })
  assert.equal(result.removedBytes, 8)
  assert.ok(!existsSync(old))
  assert.ok(existsSync(recent))
})
test('descendant modification protects an old directory', (t) => {
  const root = fixture(t),
    path = run(root, 'old', 20)
  utimesSync(join(path, 'screenshot.png'), new Date(now), new Date(now))
  assert.equal(selected(planRetention(root, policy(), options)).length, 0)
})
test('size eviction keeps the newest three, while expiration still applies to them', (t) => {
  const root = fixture(t)
  for (let i = 0; i < 5; i++) run(root, `run-${i}`, i + 2, { bytes: 100 })
  let plan = planRetention(root, policy({ maxGiB: 300 / 1024 ** 3 }), options)
  assert.equal(selected(plan).length, 2)
  assert.ok(selected(plan).every((e) => e.reason === 'budget'))
  plan = planRetention(root, policy({ maxAgeDays: 1 }), options)
  assert.equal(selected(plan).length, 5)
})
test('raw assets, pins, nested repositories and symlinks survive', (t) => {
  const root = fixture(t)
  run(root, 'blender', 20, { file: 'source.blend' })
  run(root, 'backup', 20, { file: 'source.blend1' })
  run(root, 'pinned', 20, { file: '.keep' })
  run(root, 'worktree', 20, { file: '.git' })
  const link = join(root, '.qa', 'linked')
  symlinkSync(root, link, 'dir')
  assert.equal(selected(planRetention(root, policy(), options)).length, 0)
})
test('a pin at the output root preserves all its runs', (t) => {
  const root = fixture(t)
  run(root, 'old', 20)
  writeFileSync(join(root, '.qa', '.keep'), '')
  assert.equal(selected(planRetention(root, policy(), options)).length, 0)
})
test('tracked output is never deleted, even if an ignore rule matches', (t) => {
  const root = fixture(t),
    path = run(root, 'tracked', 20)
  execFileSync('git', ['-C', root, 'add', '-f', '.qa/tracked/screenshot.png'])
  runRetention(root, policy(), { ...options, apply: true })
  assert.ok(existsSync(path))
})
test('missing process inspection fails closed, including unsupported platforms', (t) => {
  const root = fixture(t),
    path = run(root, 'old', 20)
  const result = runRetention(root, policy(), {
    now,
    apply: true,
    activity: { available: false, reason: 'unsupported platform' },
  })
  assert.equal(result.removedBytes, 0)
  assert.ok(existsSync(path))
})
test('open files and candidate process working directories are protected', (t) => {
  const root = fixture(t),
    first = run(root, 'open', 20),
    second = run(root, 'cwd', 20)
  const activity = {
    available: true,
    open: [join(first, 'screenshot.png')],
    working: [second],
  }
  assert.equal(
    selected(planRetention(root, policy(), { now, activity })).length,
    0,
  )
})
test('fresh activity and edits appearing after the preview are checked again', (t) => {
  const root = fixture(t),
    path = run(root, 'old', 20)
  let plan = planRetention(root, policy(), options)
  assert.equal(
    applyPlan(plan, { ...idle, open: [join(path, 'screenshot.png')] }),
    0,
  )
  plan = planRetention(root, policy(), options)
  writeFileSync(join(path, 'changed.txt'), 'new evidence')
  assert.equal(applyPlan(plan, idle), 0)
  assert.ok(existsSync(path))
})
test('path escapes and symlink ancestors are rejected', (t) => {
  const root = fixture(t)
  assert.throws(
    () => planRetention(root, policy({ path: '../elsewhere' }), options),
    /Unsafe/u,
  )
  symlinkSync(tmpdir(), join(root, '.qa'), 'dir')
  assert.throws(() => planRetention(root, policy(), options), /Symlink/u)
})
test('Turbo archives and metadata are evicted as one group; live worktrees protect the cache', (t) => {
  const root = fixture(t),
    directory = join(root, '.turbo', 'cache')
  mkdirSync(directory, { recursive: true })
  for (const suffix of ['tar.zst', 'json']) {
    const path = join(directory, `1234567890abcdef.${suffix}`)
    writeFileSync(path, 'cache')
    utimesSync(path, new Date(now - 10 * DAY), new Date(now - 10 * DAY))
  }
  const rules = policy({ path: '.turbo/cache', mode: 'turbo', maxAgeDays: 7 })
  const plan = planRetention(root, rules, options)
  assert.equal(selected(plan).length, 1)
  assert.equal(selected(plan)[0].paths.length, 2)
  assert.equal(
    selected(
      planRetention(root, rules, {
        now,
        activity: {
          ...idle,
          working: [join(root, '.claude', 'worktrees', 'active')],
        },
      }),
    ).length,
    0,
  )
})
test('another cleaner\'s lock is respected', (t) => {
  const root = fixture(t),
    path = run(root, 'old', 20)
  mkdirSync(join(root, '.git', 'storage-retention.lock'))
  const result = runRetention(root, policy(), { ...options, apply: true })
  assert.ok(result.skipped)
  assert.ok(existsSync(path))
})
test('new pins and newly tracked files after planning are preserved', (t) => {
  const root = fixture(t),
    path = run(root, 'old', 20)
  let plan = planRetention(root, policy(), options)
  writeFileSync(join(root, '.qa', '.keep'), '')
  assert.equal(applyPlan(plan, idle), 0)
  rmSync(join(root, '.qa', '.keep'))
  plan = planRetention(root, policy(), options)
  execFileSync('git', ['-C', root, 'add', '-f', '.qa/old/screenshot.png'])
  assert.equal(applyPlan(plan, idle), 0)
  assert.ok(existsSync(path))
})
test('a linked worktree locates the shared Turbo cache without deleting its checkout', (t) => {
  const root = fixture(t)
  execFileSync('git', ['-C', root, 'add', '.gitignore'])
  execFileSync('git', [
    '-C',
    root,
    '-c',
    'user.name=Fixture',
    '-c',
    'user.email=fixture@example.invalid',
    '-c',
    'commit.gpgsign=false',
    'commit',
    '-qm',
    'fixture',
  ])
  const worktree = join(root, 'worktree')
  execFileSync('git', [
    '-C',
    root,
    'worktree',
    'add',
    '-q',
    '-b',
    'fixture-branch',
    worktree,
  ])
  const cache = join(root, '.turbo', 'cache')
  mkdirSync(cache, { recursive: true })
  const archive = join(cache, '1234567890abcdef.tar.zst')
  writeFileSync(archive, 'cache')
  utimesSync(archive, new Date(now - 10 * DAY), new Date(now - 10 * DAY))
  const rules = policy({
    path: '.turbo/cache',
    mode: 'turbo',
    common: true,
    maxAgeDays: 7,
  })
  const plan = planRetention(worktree, rules, options)
  assert.equal(selected(plan)[0].paths[0], realpathSync(archive))
  assert.equal(applyPlan(plan, idle), 5)
  assert.ok(existsSync(join(worktree, '.git')))
  assert.ok(existsSync(join(worktree, '.gitignore')))
})
test('real open-file inspection sees an old screenshot held open by a process', (t) => {
  const root = fixture(t),
    path = run(root, 'open-file', 20)
  const fd = openSync(join(path, 'screenshot.png'), 'r')
  try {
    const activity = activitySnapshot()
    if (!activity.available) {
      t.skip(activity.reason)
      return
    }
    assert.equal(
      selected(planRetention(root, policy(), { now, activity })).length,
      0,
    )
  } finally {
    closeSync(fd)
  }
})
test('automatic maintenance errors do not change the subsequent command\'s exit status', (t) => {
  const root = fixture(t),
    directory = join(root, 'scripts')
  mkdirSync(directory)
  const script = join(directory, 'storage-retention.mjs')
  copyFileSync(new URL('./storage-retention.mjs', import.meta.url), script)
  writeFileSync(join(directory, 'storage-retention.json'), 'invalid policy')
  assert.equal(
    spawnSync(process.execPath, [script, '--apply'], { encoding: 'utf8' })
      .status,
    1,
  )
  assert.equal(
    spawnSync(process.execPath, [script, '--apply', '--auto'], {
      encoding: 'utf8',
    }).status,
    0,
  )
  if (process.platform !== 'win32') {
    const command = spawnSync(
      '/bin/sh',
      [
        '-c',
        '"$1" "$2" --apply --auto && "$1" -e "process.exit(37)"',
        '_',
        process.execPath,
        script,
      ],
      { encoding: 'utf8' },
    )
    assert.equal(command.status, 37)
  }
})
test('read-only migration backups preserve the entire old run without chmod', (t) => {
  const root = fixture(t)
  const path = run(root, 'old', 20)
  const backup = join(path, 'migration-backup')
  mkdirSync(backup)
  writeFileSync(join(backup, 'database.sqlite'), 'fixture')
  const time = new Date(now - 20 * DAY)
  utimesSync(join(backup, 'database.sqlite'), time, time)
  utimesSync(backup, time, time)
  utimesSync(path, time, time)
  chmodSync(backup, 0o555)
  try {
    const plan = planRetention(root, policy(), options)
    assert.equal(selected(plan).length, 0)
    assert.equal(plan.plans[0].entries[0].blocked, 'read-only-directory')
    assert.equal(applyPlan(plan, idle), 0)
    assert.ok(existsSync(join(path, 'screenshot.png')))
    assert.ok(existsSync(join(backup, 'database.sqlite')))
  } finally {
    chmodSync(backup, 0o755)
  }
})
test('one deletion error preserves its remainder and does not discard other results', (t) => {
  const root = fixture(t),
    busy = run(root, 'busy', 20),
    old = run(root, 'removable', 21)
  const plan = planRetention(root, policy(), options)
  const removed = applyPlan(plan, idle, (path, options) => {
    if (path.endsWith('busy'))
      throw Object.assign(new Error('fixture busy'), { code: 'ENOTEMPTY' })
    rmSync(path, options)
  })
  assert.equal(removed, 8)
  assert.ok(existsSync(busy))
  assert.ok(!existsSync(old))
  const entry = plan.plans[0].entries.find((e) => e.paths[0].endsWith('busy'))
  assert.equal(entry.error.code, 'ENOTEMPTY')
  assert.equal(entry.reason, '')
})

// A run as verification-runtime.mjs leaves it: evidence, a manifest and a copy of the checkout
// with its own repository, env file, design asset and dependency links.
function runtimeRun(root, name, days, { manifest } = {}) {
  const path = join(realpathSync(root), '.qa', name)
  const copy = join(path, 'runtime')
  mkdirSync(join(path, 'evidence'), { recursive: true })
  writeFileSync(join(path, 'evidence', 'screenshot.png'), Buffer.alloc(8))
  mkdirSync(join(copy, 'node_modules', '.bun', 'pkg'), { recursive: true })
  writeFileSync(join(copy, 'node_modules', '.bun', 'pkg', 'index.js'), 'x')
  symlinkSync('.bun/pkg', join(copy, 'node_modules', 'pkg'), 'dir')
  mkdirSync(join(copy, 'design'))
  writeFileSync(join(copy, 'design', 'logo.ai'), 'x')
  writeFileSync(join(copy, '.env.local'), 'x')
  execFileSync('git', ['init', '-q', copy])
  writeFileSync(
    join(path, 'runtime.json'),
    JSON.stringify(manifest ?? { version: 1, runtime: copy, gitRoot: copy }),
  )
  setAge(path, days)
  return path
}
function setAge(path, days) {
  const time = new Date(now - days * DAY)
  const stat = lstatSync(path)
  if (stat.isDirectory() && !stat.isSymbolicLink())
    for (const child of readdirSync(path)) setAge(join(path, child), days)
  lutimesSync(path, time, time)
}
const generated = () => policy({ generatedCopies: true })

test('an expired verification runtime is removed with its repository, env file and dependency links', (t) => {
  const root = fixture(t)
  const old = runtimeRun(root, 'old', 20)
  const recent = runtimeRun(root, 'recent', 0)
  const plan = planRetention(root, generated(), options)
  assert.deepEqual(
    selected(plan).map((e) => e.paths[0]),
    [old],
  )
  assert.ok(applyPlan(plan, idle) > 0)
  assert.ok(!existsSync(old))
  assert.ok(existsSync(join(recent, 'runtime', '.git')))
})
test('a runtime is generated only under a rule that says so and a manifest that names it', (t) => {
  const root = fixture(t)
  runtimeRun(root, 'old', 20)
  runtimeRun(root, 'moved', 20, {
    manifest: { version: 1, runtime: '/elsewhere', gitRoot: '/elsewhere' },
  })
  runtimeRun(root, 'unknown-version', 20, { manifest: { version: 2 } })
  assert.equal(selected(planRetention(root, policy(), options)).length, 0)
  const plan = planRetention(root, generated(), options)
  assert.deepEqual(
    selected(plan).map((e) => e.paths[0].split('/').at(-1)),
    ['old'],
  )
  assert.throws(() =>
    planRetention(root, policy({ generatedCopies: 'yes' }), options),
  )
})
test('links leaving the copy, links outside it and pins inside it still protect the run', (t) => {
  const root = fixture(t)
  const outside = join(root, 'source')
  mkdirSync(outside)
  writeFileSync(join(outside, 'kept.txt'), 'x')
  const escaping = runtimeRun(root, 'escaping', 20)
  symlinkSync(outside, join(escaping, 'runtime', 'node_modules', 'source'))
  const evidence = runtimeRun(root, 'evidence-link', 20)
  symlinkSync('runtime', join(evidence, 'evidence', 'copy'))
  const pinned = runtimeRun(root, 'pinned', 20)
  writeFileSync(join(pinned, 'runtime', '.keep'), '')
  for (const path of [escaping, evidence, pinned]) setAge(path, 20)
  const plan = planRetention(root, generated(), options)
  assert.equal(selected(plan).length, 0)
  const blocked = Object.fromEntries(
    plan.plans[0].entries.map((e) => [e.paths[0].split('/').at(-1), e.blocked]),
  )
  assert.deepEqual(blocked, {
    escaping: 'symlink',
    'evidence-link': 'symlink',
    pinned: 'pinned-or-source',
  })
  assert.equal(applyPlan(plan, idle), 0)
  assert.ok(existsSync(join(outside, 'kept.txt')))
})
test('a pin or an outward link added to a runtime after planning keeps it', (t) => {
  const root = fixture(t)
  const pinned = runtimeRun(root, 'pinned-later', 20)
  const linked = runtimeRun(root, 'linked-later', 20)
  const plan = planRetention(root, generated(), options)
  assert.equal(selected(plan).length, 2)
  writeFileSync(join(pinned, 'runtime', '.keep'), '')
  symlinkSync(root, join(linked, 'runtime', 'escape'))
  assert.equal(applyPlan(plan, idle), 0)
  assert.ok(existsSync(pinned))
  assert.ok(existsSync(linked))
})
test('over budget, a runtime gives up its copy and keeps its evidence until it expires', (t) => {
  const root = fixture(t)
  const runs = [5, 4, 3, 2].map((days) => runtimeRun(root, `run-${days}`, days))
  const plan = planRetention(
    root,
    policy({ generatedCopies: true, maxGiB: 0 }),
    options,
  )
  assert.deepEqual(
    selected(plan).map((e) => [e.reason, e.paths[0]]),
    [['budget', join(runs[0], 'runtime')]],
  )
  assert.ok(applyPlan(plan, idle) > 0)
  assert.ok(!existsSync(join(runs[0], 'runtime')))
  assert.ok(existsSync(join(runs[0], 'evidence', 'screenshot.png')))
  assert.ok(existsSync(join(runs[0], 'runtime.json')))
  assert.equal(plan.plans[0].entries.at(-1).keptBytes > 0, true)
  // What is left is plain evidence: the next pass can expire it like any other run.
  const later = planRetention(root, policy({ generatedCopies: true }), {
    ...options,
    now: now + 20 * DAY,
  })
  assert.ok(selected(later).some((e) => e.paths[0] === runs[0]))
})
test('a lock whose owner has exited is taken over; a live or unidentified owner is respected', (t) => {
  const root = fixture(t)
  const path = run(root, 'old', 20)
  const lock = join(root, '.git', 'storage-retention.lock')
  const apply = () => runRetention(root, policy(), { ...options, apply: true })
  mkdirSync(lock)
  writeFileSync(join(lock, 'pid'), String(process.pid))
  assert.ok(apply().skipped)
  writeFileSync(join(lock, 'pid'), 'not-a-pid')
  assert.ok(apply().skipped)
  assert.ok(existsSync(path))
  const gone = spawnSync(process.execPath, ['-e', '']).pid
  writeFileSync(join(lock, 'pid'), String(gone))
  const result = apply()
  assert.equal(result.skipped, undefined)
  assert.ok(!existsSync(path))
  assert.ok(!existsSync(lock))
})
