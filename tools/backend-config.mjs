#!/usr/bin/env node
// Maps the tour-data-api SSM handover values to this app's EXPO_PUBLIC_* names.
//
//   node tools/backend-config.mjs sync-eas --environment development|preview|production [--dry-run] [--read-ssm]
//       Make the EAS environment match the backend values. Only changed variables are written.
//         development <- dev backend   (local only, never from CI)
//         preview     <- test backend  (CI on develop)
//         production  <- prod backend, plus EXPO_PUBLIC_REVIEW_* from the test backend (CI on main)
//   node tools/backend-config.mjs google-services --environment development|preview|production
//                                  [--file <path>] [--dry-run]
//       Upload a google-services.json as the EAS file variable GOOGLE_SERVICES_JSON
//       (type file, visibility sensitive). --file is any file name, with or without a path;
//       default ./google-services.json in the current directory. The file must be valid JSON
//       with the Android package of the target (development com.tourmgmt.app.dev, preview
//       .test, production com.tourmgmt.app). Same branch rules as sync-eas (preview only from
//       develop, production only from main); never from CI.
//   node tools/backend-config.mjs web-env --env dev|test|prod [--read-ssm]
//       Print KEY=VALUE lines for tools/web.sh (append to $GITHUB_ENV in CI).
//   node tools/backend-config.mjs dotenv --env dev|test [--output .env.local] [--read-ssm]
//       Write the backend values into a marked block of .env.local for local `expo start`.
//       Local only; prod is refused. Other lines in the file are kept.
//
// Inputs (environment variables):
//   DEV_PARAMS, TEST_PARAMS, PROD_PARAMS
//                            JSON [[name, value], ...] from
//                            `aws ssm get-parameters-by-path --query 'Parameters[].[Name,Value]'`.
//                            With --read-ssm (local only) they are read from SSM instead, using
//                            AWS_PROFILE when set and CONFIG_AWS_REGION (default ap-south-1).
//   REVIEW_USERNAME          Store reviewer login (app-owned, production only)
//   EAS_CLI                  Optional eas command, e.g. "eas" after `npm i -g eas-cli@latest`.
//                            Default: npx --yes eas-cli@latest
//
// Safety rules:
//   - development is written only from a developer machine (refused in CI); preview may be
//     written only from develop, production only from main (dry runs excepted).
//   - A variable linked to several EAS environments is first unlinked from the target
//     environment (its value in the other environments is kept), then recreated for the
//     target only. Writing a shared variable would change every environment it is linked to.
//   - Variables this script does not manage (EXPO_PUBLIC_SETUP_HMAC_KEY, ...) are never touched.
//     GOOGLE_SERVICES_JSON is written only by the google-services command.

import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// ---- Backend contract (handover: /tour-data-api/<env>/mgmt/*) --------------------------------

const SSM_PREFIX = {
  dev: '/tour-data-api/dev/mgmt/',
  test: '/tour-data-api/test/mgmt/',
  prod: '/tour-data-api/prod/mgmt/',
};
const PARAMS_VAR = { dev: 'DEV_PARAMS', test: 'TEST_PARAMS', prod: 'PROD_PARAMS' };

/** [EAS name, SSM leaf]; all required. */
const PRIMARY = [
  ['EXPO_PUBLIC_AWS_REGION', 'region'],
  ['EXPO_PUBLIC_AWS_USER_POOL_ID', 'cognito-user-pool-id'],
  ['EXPO_PUBLIC_AWS_USER_POOL_WEB_CLIENT_ID', 'cognito-app-client-id'],
  ['EXPO_PUBLIC_TOUR_DATA_API_BASE_URL', 'api-endpoint'],
];

/** [EAS name, SSM leaf]; set when present in SSM, removed from EAS when absent. */
const OPTIONAL = [
  ['EXPO_PUBLIC_AWS_IDENTITY_POOL_ID', 'identity-pool-id'],
  // Absent until the backend deploys payments; the app then hides the Payments module.
  ['EXPO_PUBLIC_PAYMENTS_API_BASE_URL', 'payments-api-endpoint'],
];

const REVIEW_PREFIX = 'EXPO_PUBLIC_REVIEW_';
const toReviewName = (name) => REVIEW_PREFIX + name.slice('EXPO_PUBLIC_'.length);

/** EAS environment -> backend source, reviewer source and write guard. */
const EAS_TARGETS = {
  development: { backend: 'dev', review: null, branch: null, ci: false }, // local only, any branch
  preview: { backend: 'test', review: null, branch: 'develop', ci: true },
  production: { backend: 'prod', review: 'test', branch: 'main', ci: true },
};

/** Android package each EAS environment's google-services.json must belong to (see app.config.ts). */
const ANDROID_PACKAGE = {
  development: 'com.tourmgmt.app.dev',
  preview: 'com.tourmgmt.app.test',
  production: 'com.tourmgmt.app',
};
const GOOGLE_SERVICES_VAR = 'GOOGLE_SERVICES_JSON';

const IN_CI = process.env.GITHUB_ACTIONS === 'true';

// ---- Helpers --------------------------------------------------------------------------------

function fail(message) {
  console.error(`::error::${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const opts = { command, dryRun: false, readSsm: false, output: '.env.local', file: 'google-services.json' };
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--read-ssm') opts.readSsm = true;
    else if (arg === '--environment' || arg === '--env') opts.target = rest[(i += 1)];
    else if (arg === '--output') opts.output = rest[(i += 1)];
    else if (arg === '--file') opts.file = rest[(i += 1)] ?? '';
    else fail(`Unknown argument: ${arg}`);
  }
  return opts;
}

function cleanValue(name, raw) {
  const value = String(raw ?? '').trim();
  if (/[\r\n]/.test(value)) fail(`${name} contains a line break`);
  return value;
}

/** With --read-ssm: fetch one backend's handover from SSM into its *_PARAMS variable. */
function readSsm(backendEnv) {
  const envVar = PARAMS_VAR[backendEnv];
  const path = SSM_PREFIX[backendEnv].replace(/\/$/, '');
  const region = process.env.CONFIG_AWS_REGION || 'ap-south-1';
  const args = [
    'ssm', 'get-parameters-by-path', '--path', path,
    '--query', 'Parameters[].[Name,Value]', '--output', 'json', '--region', region,
  ];
  if (process.env.AWS_PROFILE) args.push('--profile', process.env.AWS_PROFILE);
  const res = spawnSync('aws', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (res.error) fail(`Could not run the AWS CLI: ${res.error.message}`);
  if (res.status !== 0) fail(`Reading ${path} from SSM failed:\n${(res.stderr ?? '').trim()}`);
  process.env[envVar] = res.stdout.trim() || '[]';
  console.error(`Read backend values from ${path}`);
}

/** Read one account's SSM values into { leaf: value }. */
function readParams(envVar, backendEnv) {
  const raw = process.env[envVar];
  if (!raw) fail(`${envVar} is empty; the ${backendEnv} SSM read did not provide values`);
  let rows;
  try {
    rows = JSON.parse(raw);
  } catch {
    fail(`${envVar} is not valid JSON`);
  }
  if (!Array.isArray(rows)) fail(`${envVar} must be a JSON array of [name, value]`);
  const prefix = SSM_PREFIX[backendEnv];
  const values = {};
  for (const row of rows) {
    if (!Array.isArray(row) || typeof row[0] !== 'string') fail(`${envVar} has a malformed row`);
    if (!row[0].startsWith(prefix)) continue;
    const leaf = row[0].slice(prefix.length);
    values[leaf] = cleanValue(row[0], row[1]);
  }
  return values;
}

const fetched = new Set();

/** Map one backend environment's values to EXPO_PUBLIC_* names; null means "must be absent". */
function backendValues(backendEnv) {
  if (opts.readSsm && !fetched.has(backendEnv)) {
    readSsm(backendEnv);
    fetched.add(backendEnv);
  }
  const params = readParams(PARAMS_VAR[backendEnv], backendEnv);
  const missing = PRIMARY.filter(([, leaf]) => !params[leaf]).map(([, leaf]) => SSM_PREFIX[backendEnv] + leaf);
  if (missing.length) fail(`Missing or empty SSM parameters: ${missing.join(', ')}`);
  const out = new Map();
  for (const [name, leaf] of PRIMARY) out.set(name, params[leaf]);
  for (const [name, leaf] of OPTIONAL) out.set(name, params[leaf] || null);
  return out;
}

/**
 * Desired state of every variable this script manages in the given EAS environment.
 * `existing` is the environment's current variables: without a reviewer source, every
 * EXPO_PUBLIC_REVIEW_* variable there, known or not, is removed.
 */
function desiredFor(target, existing) {
  const { backend, review } = EAS_TARGETS[target];
  const desired = backendValues(backend);
  if (!review) {
    for (const name of existing.keys()) if (name.startsWith(REVIEW_PREFIX)) desired.set(name, null);
    return desired;
  }
  // Store-reviewer routing: the reviewer signs in against the review backend.
  for (const [name, value] of backendValues(review)) desired.set(toReviewName(name), value);
  const reviewer = cleanValue('REVIEW_USERNAME', process.env.REVIEW_USERNAME);
  if (!reviewer) fail(`REVIEW_USERNAME is required for the ${target} EAS environment`);
  desired.set(`${REVIEW_PREFIX}USERNAME`, reviewer);
  return desired;
}

// ---- eas-cli --------------------------------------------------------------------------------

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const easCommand = (process.env.EAS_CLI || 'npx --yes eas-cli@latest').split(/\s+/).filter(Boolean);

function eas(args) {
  const [bin, ...pre] = easCommand;
  const res = spawnSync(bin, [...pre, ...args], {
    encoding: 'utf8',
    cwd: REPO_ROOT, // eas-cli must run inside the project, whatever directory --file was given from
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
  });
  if (res.error) fail(`Could not run eas-cli: ${res.error.message}`);
  if (res.status !== 0) {
    const detail = `${res.stderr ?? ''}\n${res.stdout ?? ''}`.trim().split('\n').slice(-15).join('\n');
    fail(`eas ${args[0]} failed:\n${detail}`);
  }
  return res.stdout;
}

const LABEL_LINE = /^(ID|Name|Value|Scope|Visibility|Environments|type)\s{2,}(.*)$/;

/** Parse `eas env:list <env> --format long`. Fails loudly if the output format changes. */
function listVariables(target) {
  const out = eas(['env:list', target, '--format', 'long', '--include-sensitive', '--scope', 'project'])
    .replace(/\x1b\[[0-9;]*m/g, '')
    .replace(/\r/g, '');
  if (!out.includes(`Environment: ${target}`)) fail('Unexpected eas env:list output (no environment header)');
  if (out.includes('No variables found for this environment.')) return [];
  if (!out.includes('Variables for this project:')) fail('Unexpected eas env:list output (no variables header)');

  const vars = [];
  for (const block of out.split(/\n\s*———\s*\n/)) {
    const fields = {};
    for (const line of block.split('\n')) {
      const m = LABEL_LINE.exec(line);
      if (m && !(m[1] in fields)) fields[m[1]] = m[2].trim();
    }
    if (!fields.Name) continue;
    for (const key of ['ID', 'Scope', 'Visibility', 'Environments', 'type']) {
      if (!fields[key]) fail(`Unexpected eas env:list output: ${fields.Name} has no ${key}`);
    }
    vars.push({
      id: fields.ID,
      name: fields.Name,
      value: fields.Value ?? '',
      scope: fields.Scope,
      visibility: fields.Visibility,
      type: fields.type,
      environments: fields.Environments.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean),
    });
  }
  if (!vars.length) fail('Unexpected eas env:list output (no variables parsed)');
  const project = vars.filter((v) => v.scope === 'PROJECT');
  const seen = new Set();
  for (const v of project) {
    if (seen.has(v.name)) fail(`Duplicate variable ${v.name} in ${target}; resolve it in the EAS dashboard`);
    seen.add(v.name);
  }
  return project;
}

// ---- google-services ------------------------------------------------------------------------

/** Check the file is a google-services.json for this environment's Android package. */
function validateGoogleServices(target, file) {
  const path = resolve(file);
  if (!existsSync(path) || !statSync(path).isFile()) fail(`${file} does not exist or is not a file`);
  let json;
  try {
    json = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    fail(`${file} is not valid JSON`);
  }
  const packages = (Array.isArray(json?.client) ? json.client : [])
    .map((c) => c?.client_info?.android_client_info?.package_name)
    .filter(Boolean);
  if (!json?.project_info || !packages.length) fail(`${file} is not a google-services.json (no project_info or Android client)`);
  const expected = ANDROID_PACKAGE[target];
  if (!packages.includes(expected)) {
    fail(`${file} is for ${packages.join(', ')}, but the ${target} environment needs ${expected}`);
  }
  return path;
}

function syncGoogleServices(target, file, dryRun) {
  checkWriteGuard(target, dryRun);
  if (IN_CI) fail('google-services uploads a local file; run it from a developer machine, never from CI');
  if (!file) fail('--file needs a path');
  const path = validateGoogleServices(target, file);

  const cur = listVariables(target).find((v) => v.name === GOOGLE_SERVICES_VAR);
  const shared = cur ? cur.environments.filter((e) => e !== target) : [];
  const action = !cur ? 'create' : shared.length ? 'split' : 'update';
  const note = shared.length ? ` (keeps its value in ${shared.join(', ')})` : '';
  console.log(`${dryRun ? '[dry-run] ' : ''}${action.padEnd(9)} ${GOOGLE_SERVICES_VAR} <- ${path}${note}`);
  if (dryRun) return;

  if (shared.length) unlink(GOOGLE_SERVICES_VAR, target, shared);
  eas([
    'env:set', '--environment', target, '--name', GOOGLE_SERVICES_VAR, `--value=${path}`,
    '--type', 'file', '--visibility', 'sensitive', '--scope', 'project', '--non-interactive',
  ]);
  const after = listVariables(target).find((v) => v.name === GOOGLE_SERVICES_VAR);
  if (!after || after.type !== 'file' || after.visibility !== 'SENSITIVE' || after.environments.length !== 1) {
    fail(`${GOOGLE_SERVICES_VAR} in ${target} is not a sensitive file variable for ${target} only after the upload`);
  }
  console.log(`EAS ${target}: ${GOOGLE_SERVICES_VAR} uploaded (file, sensitive)`);
}

// ---- sync-eas -------------------------------------------------------------------------------

function currentBranchRef() {
  if (IN_CI) return process.env.GITHUB_REF ?? '';
  const res = spawnSync('git', ['symbolic-ref', '-q', 'HEAD'], { encoding: 'utf8', cwd: REPO_ROOT });
  return res.status === 0 ? res.stdout.trim() : '';
}

/** Branch and CI rules for writing a target EAS environment; shared by every command that writes one. */
function checkWriteGuard(target, dryRun) {
  if (!Object.hasOwn(EAS_TARGETS, target)) fail('--environment must be development, preview or production');
  const guard = EAS_TARGETS[target];
  if (!guard.ci) {
    if (IN_CI) fail(`EAS environment ${target} is synced manually from a developer machine, never from CI`);
  } else {
    const required = `refs/heads/${guard.branch}`;
    const ref = currentBranchRef();
    if (ref !== required) {
      if (!dryRun) fail(`EAS environment ${target} may only be written from ${required} (current: ${ref || 'detached'})`);
      console.log(`Dry run on ${ref || 'detached HEAD'}; writes to ${target} are only allowed from ${required}`);
    }
  }
}

function syncEas(target, dryRun) {
  checkWriteGuard(target, dryRun);

  const existing = new Map(listVariables(target).map((v) => [v.name, v]));
  const desired = desiredFor(target, existing);

  const plan = [];
  for (const [name, value] of desired) {
    const cur = existing.get(name);
    const shared = cur ? cur.environments.filter((e) => e !== target) : [];
    if (cur && cur.type !== 'string') fail(`${name} in ${target} is a ${cur.type} variable; expected a string`);
    if (value === null) {
      if (!cur) continue;
      plan.push({ name, action: shared.length ? 'unlink' : 'delete', shared });
    } else if (!cur) {
      plan.push({ name, action: 'create', value });
    } else if (shared.length) {
      plan.push({ name, action: 'split', value, shared });
    } else if (cur.value !== value || cur.visibility !== 'PUBLIC') {
      plan.push({ name, action: 'update', value });
    } else {
      plan.push({ name, action: 'unchanged' });
    }
  }

  const changes = plan.filter((p) => p.action !== 'unchanged');
  for (const p of plan) {
    const note = p.shared?.length ? ` (keeps its value in ${p.shared.join(', ')})` : '';
    console.log(`${dryRun ? '[dry-run] ' : ''}${p.action.padEnd(9)} ${p.name}${note}`);
  }

  if (!dryRun) {
    for (const p of changes) {
      if (p.action === 'unlink' || p.action === 'split') unlink(p.name, target, p.shared);
      if (p.action === 'delete') {
        eas(['env:delete', '--variable-name', p.name, '--variable-environment', target, '--scope', 'project', '--non-interactive']);
      }
      if (p.action === 'create' || p.action === 'update' || p.action === 'split') {
        eas([
          'env:set', '--environment', target, '--name', p.name, `--value=${p.value}`,
          '--type', 'string', '--visibility', 'plaintext', '--scope', 'project', '--non-interactive',
        ]);
      }
    }
    verify(target, desired);
  }

  const summary = `${changes.length} change(s), ${plan.length - changes.length} unchanged`;
  console.log(`${dryRun ? 'Dry run: ' : ''}EAS ${target}: ${summary}`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const rows = plan.map((p) => `| \`${p.name}\` | ${p.action} |`).join('\n');
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### EAS environment \`${target}\`\n\n${summary}\n\n| Variable | Action |\n|---|---|\n${rows}\n\n`);
  }
}

/** Remove `target` from a shared variable's environments; its value elsewhere is untouched. */
function unlink(name, target, others) {
  // env:update is deprecated but is the only non-interactive way to change a variable's environments.
  eas([
    'env:update', '--variable-name', name, '--variable-environment', target,
    ...others.flatMap((e) => ['--environment', e]), '--scope', 'project', '--non-interactive',
  ]);
  if (listVariables(target).some((v) => v.name === name)) {
    fail(`${name} is still linked to ${target} after unlinking; stopping before any value is written`);
  }
}

function verify(target, desired) {
  const after = new Map(listVariables(target).map((v) => [v.name, v]));
  const problems = [];
  for (const [name, value] of desired) {
    const cur = after.get(name);
    if (value === null) {
      if (cur) problems.push(`${name} should be absent`);
    } else if (!cur || cur.value !== value) {
      problems.push(`${name} does not have the expected value`);
    } else if (cur.environments.length !== 1) {
      problems.push(`${name} is linked to ${cur.environments.join(', ')}`);
    }
  }
  if (problems.length) fail(`EAS ${target} verification failed: ${problems.join('; ')}`);
}

// ---- web-env --------------------------------------------------------------------------------

function webEnv(target) {
  if (!['dev', 'test', 'prod'].includes(target)) fail('--env must be dev, test or prod');
  const lines = [];
  for (const [name, value] of backendValues(target)) if (value !== null) lines.push(`${name}=${value}`);
  process.stdout.write(`${lines.join('\n')}\n`);
}

// ---- dotenv ---------------------------------------------------------------------------------

const BLOCK_START = '# >>> backend-config';
const BLOCK_END = '# <<< backend-config <<<';

/** Write the backend values for local Expo into a marked block of `output` (default .env.local). */
function dotenv(target, output) {
  if (IN_CI) fail('dotenv is for local development only, not CI');
  if (target === 'prod') fail('dotenv refuses prod; local Expo runs against dev or test only');
  if (target !== 'dev' && target !== 'test') fail('--env must be dev or test');
  if (!output) fail('--output needs a file name');

  const values = backendValues(target);
  const managed = new Set([...PRIMARY, ...OPTIONAL].map(([name]) => name));
  const date = new Date().toISOString().slice(0, 10);
  const block = [
    `${BLOCK_START} (generated from ${SSM_PREFIX[target].replace(/\/$/, '')} on ${date}; do not edit) >>>`,
    ...[...values].filter(([, v]) => v !== null).map(([name, v]) => `${name}=${v}`),
    BLOCK_END,
  ];

  const lines = existsSync(output) ? readFileSync(output, 'utf8').replace(/\r/g, '').split('\n') : [];
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  const start = lines.findIndex((l) => l.startsWith(BLOCK_START));
  const end = start < 0 ? -1 : lines.findIndex((l, i) => i > start && l.trim() === BLOCK_END);
  if (start >= 0 && end < 0) fail(`${output} has a backend-config block without its end marker; fix it by hand`);
  if (start < 0 && lines.some((l) => l.trim() === BLOCK_END)) fail(`${output} has a stray backend-config end marker`);

  const outside = start < 0 ? lines : [...lines.slice(0, start), ...lines.slice(end + 1)];
  const clashes = outside
    .map((l) => /^\s*(?:export\s+)?([A-Za-z0-9_]+)\s*=/.exec(l)?.[1])
    .filter((name) => name && managed.has(name));
  if (clashes.length) {
    fail(`${output} sets ${[...new Set(clashes)].join(', ')} outside the backend-config block; remove those lines first`);
  }

  let result;
  if (start >= 0) result = [...lines.slice(0, start), ...block, ...lines.slice(end + 1)];
  else result = lines.length ? [...lines, '', ...block] : block;
  writeFileSync(output, `${result.join('\n')}\n`);

  console.log(`Wrote ${target} backend values to ${output}`);
  console.log(
    `Reminder: ${output} overrides .env. Remove these backend keys from .env if they are there, ` +
      'then restart Expo with --clear (npx expo start --clear).',
  );
}

// ---- main -----------------------------------------------------------------------------------

const USAGE = `Usage:
  backend-config.mjs sync-eas --environment development|preview|production [--dry-run] [--read-ssm]
  backend-config.mjs google-services --environment development|preview|production [--file <path>] [--dry-run]
  backend-config.mjs web-env --env dev|test|prod [--read-ssm]
  backend-config.mjs dotenv --env dev|test [--output .env.local] [--read-ssm]
  backend-config.mjs help

The header comment of tools/backend-config.mjs describes each command in detail.`;

const [firstArg] = process.argv.slice(2);
if (['help', '--help', '-h'].includes(firstArg)) {
  console.log(USAGE);
  process.exit(0);
}

const opts = parseArgs(process.argv.slice(2));
if (opts.readSsm && IN_CI) fail('--read-ssm is for local use only; CI passes *_PARAMS from its own SSM read');
if (opts.command === 'sync-eas') syncEas(opts.target, opts.dryRun);
else if (opts.command === 'google-services') syncGoogleServices(opts.target, opts.file, opts.dryRun);
else if (opts.command === 'web-env') webEnv(opts.target);
else if (opts.command === 'dotenv') dotenv(opts.target, opts.output);
else fail(USAGE);
