import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {WorkerConfigSchema} from '@cloudflare/config';
import {cleanBuildOutputDir, getWorkerBundleDir, readBuildOutput, writeAssets, writeRootConfig, writeWorkerConfig} from '@cloudflare/build-output-utils';
import configuration from '../cloudflare.config.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
await cleanBuildOutputDir(root);
const bundle = getWorkerBundleDir(root);
await mkdir(bundle, {recursive: true});
await build({
  absWorkingDir: root, entryPoints: ['src/worker.mjs'], outfile: `${bundle}/worker.mjs`,
  bundle: true, platform: 'browser', format: 'esm', target: 'es2022',
  conditions: ['workerd', 'worker', 'browser'], minify: true, sourcemap: false,
});
await writeAssets({root, sourceDirectory: `${root}/dist`});
await writeWorkerConfig({root, config: WorkerConfigSchema.parse(configuration.worker), manifest: {
  type: 'complete', mainModule: 'worker.mjs', modules: {'worker.mjs': {type: 'esm'}},
}});
await writeRootConfig({root, settings: {accountId: configuration.accountId}, buildContext: {isPreview: false}, producer: {name: 'moonwell-grimoire', version: '1.0.0'}});
const output = await readBuildOutput(root);
if (!output.workers.default.bundleDir || !output.workers.default.assetsDir) throw new Error('The Worker bundle and static assets must both be present.');
console.log('Validated Cloudflare build output: Worker bundle, private API routes and public site assets.');
