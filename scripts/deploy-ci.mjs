import {spawnSync} from 'node:child_process';

const accountId = '1eb53640ab8e7265f9ece780dd029995';
const workerName = 'moonwell-grimoire';
const token = process.env.CLOUDFLARE_API_TOKEN;
if (!token || process.env.CLOUDFLARE_ACCOUNT_ID !== accountId) {
  throw new Error('The Moonwell deployment credential and matching account are required.');
}

const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/scripts/${workerName}/deployments?per_page=1`, {
  headers: {Authorization: `Bearer ${token}`},
  signal: AbortSignal.timeout(30_000),
});
if (!response.ok) throw new Error(`Cannot inspect the current Moonwell deployment (HTTP ${response.status}).`);
const data = await response.json();
const deployments = data.result?.deployments;
if (!data.success || !Array.isArray(deployments) || !deployments[0]?.id) {
  throw new Error('Cloudflare did not return a current deployment; no upload was attempted.');
}

// Adopt only the exact initial release uploaded by this project through the script API.
// Later releases retain the CLI's ordinary conflict and traffic-split checks.
const current = deployments[0];
const initialRelease = current.id === 'ccebf741-aa0f-4e5f-acc7-2f5187e12383' &&
  current.source === 'api' && current.versions?.length === 1 &&
  current.versions[0].version_id === 'b6610f77-bc6f-472d-a052-1b5eceaffe9c' &&
  current.versions[0].percentage === 100;
const args = ['--no-install', 'cf', 'deploy', '--prebuilt', '--no-provision'];
if (initialRelease) {
  console.log('Adopting the verified initial Moonwell script-API release.');
  args.push('--force');
}
const commit = process.env.GITHUB_SHA;
if (!/^[a-f0-9]{40}$/.test(commit || '')) throw new Error('A verified GitHub commit SHA is required.');
args.push('--message', `GitHub ${commit}`);
const result = spawnSync('npx', args, {stdio: 'inherit'});
if (result.error) throw new Error('The pinned Cloudflare CLI could not be started.');
process.exitCode = result.status ?? 1;
