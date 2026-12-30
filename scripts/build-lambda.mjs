import { build } from 'esbuild';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { isBuiltin } from 'node:module';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const serverDir = path.join(root, 'server');
const backupDir = path.join(root, 'build/redis-backup');
const runtimePackages = [
  '@aws-sdk/client-sns',
  '@aws-sdk/client-sesv2',
  '@aws-sdk/client-dynamodb',
  '@aws-sdk/client-s3',
];
const browserPackages = ['@google/model-viewer'];

/** Bundle one Lambda, failing on an import that the runtime wouldn't resolve. */
async function bundle(entry, outdir) {
  const { metafile, outputFiles } = await build({
    absWorkingDir: root,
    entryPoints: { index: entry },
    outdir,
    outExtension: { '.js': '.mjs' },
    chunkNames: 'chunks/[name]-[hash]',
    platform: 'node',
    target: 'node24',
    format: 'esm',
    bundle: true,
    splitting: true,
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"' },
    // Some bundled CommonJS packages use require() for Node built-ins.
    banner: {
      js: "import { createRequire as createNodeRequire } from 'node:module'; const require = createNodeRequire(import.meta.url);",
    },
    external: [...runtimePackages, ...browserPackages],
    metafile: true,
    write: false,
  });

  for (const [file, output] of Object.entries(metafile.outputs)) {
    for (const specifier of output.imports) {
      if (!specifier.external || isBuiltin(specifier.path)) continue;
      if (
        specifier.kind === 'dynamic-import' &&
        (runtimePackages.includes(specifier.path) || browserPackages.includes(specifier.path))
      ) {
        continue;
      }
      throw new Error('Unexpected runtime import ' + specifier.path + ' in ' + file);
    }
  }
  return outputFiles;
}

async function save(name, files) {
  for (const file of files) {
    await mkdir(path.dirname(file.path), { recursive: true });
    await writeFile(file.path, file.contents);
  }
  const bytes = files.reduce((total, file) => total + file.contents.length, 0);
  console.log('%s: %d files, %d bytes', name, files.length, bytes);
}

const [site, backup] = await Promise.all([
  bundle('server.ts', serverDir),
  bundle('infra/redis-backup/handler.mjs', backupDir),
]);

// Remove leftovers from earlier builds, including the old unbundled layout.
for (const name of ['build', 'chunks', 'node_modules', 'package-lock.json']) {
  await rm(path.join(serverDir, name), { recursive: true, force: true });
}
await rm(backupDir, { recursive: true, force: true });
await save('Lambda bundle', site);
await save('Redis backup bundle', backup);
