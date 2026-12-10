import {spawnSync} from 'node:child_process';

const accountId = '1eb53640ab8e7265f9ece780dd029995';
const workerName = 'moonwell-grimoire';
const token = process.env.CLOUDFLARE_API_TOKEN;
if (!token || process.env.CLOUDFLARE_ACCOUNT_ID !== accountId) {
  throw new Error('The Moonwell deployment credential and matching account are required.');
}

const commit = process.env.GITHUB_SHA;
const runId = process.env.GITHUB_RUN_ID;
const attempt = process.env.GITHUB_RUN_ATTEMPT;
if (!/^[a-f0-9]{40}$/.test(commit || '') || !/^\d+$/.test(runId || '') || !/^\d+$/.test(attempt || '')) {
  throw new Error('A verified GitHub commit and run identity are required.');
}
const message = `GitHub ${commit} run ${runId}.${attempt}`;

async function readResource(resource) {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/scripts/${workerName}/${resource}`, {
    headers: {Authorization: `Bearer ${token}`},
    cache: 'no-store',
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Cannot inspect Moonwell ${resource.split('?')[0]} (HTTP ${response.status}).`);
  const data = await response.json();
  if (!data.success || !data.result) throw new Error('Cloudflare returned an invalid response; publication stopped.');
  return data.result;
}

async function currentDeployment() {
  const result = await readResource('deployments?per_page=1');
  const current = result.deployments?.[0];
  if (!current?.id || current.versions?.length !== 1 || current.versions[0].percentage !== 100) {
    throw new Error('A single active 100% release is required; publication stopped without replacing a traffic split.');
  }
  return current;
}

function runCf(args) {
  const result = spawnSync('npx', ['--no-install', 'cf', ...args], {stdio: 'inherit'});
  if (result.error || result.status !== 0) throw new Error('The pinned Cloudflare command failed; publication stopped.');
}

const before = await currentDeployment();
// Version uploads update code, assets and bindings without reconciling domain/trigger settings.
runCf(['workers', 'versions', 'create', '--prebuilt', '--message', message]);
// Version-list metadata can lag behind a successful upload. Keep the exact
// commit/run identity check, allowing a bounded wait for control-plane propagation.
let matches;
for (let attempt = 0; attempt < 20; attempt++) {
  const versions = await readResource('versions?per_page=10');
  matches = versions.items?.filter(version => version.annotations?.['workers/message'] === message);
  if (matches?.length) break;
  if (attempt < 19) await new Promise(resolve => setTimeout(resolve, 750));
}
if (matches?.length !== 1 || !/^[a-f0-9-]{36}$/.test(matches[0].id)) {
  throw new Error('The exact version from this GitHub run could not be identified; no traffic was changed.');
}
if ((await currentDeployment()).id !== before.id) {
  throw new Error('The live release changed during the upload; no traffic was changed by this workflow.');
}
runCf(['workers', 'deployments', 'create', '--worker', workerName, '--strategy', 'percentage',
  '--versions', JSON.stringify([{version_id: matches[0].id, percentage: 100}])]);
console.log(`Published verified Moonwell version ${matches[0].id}.`);
