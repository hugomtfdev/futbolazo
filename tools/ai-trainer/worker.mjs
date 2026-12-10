import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parentPort } from 'node:worker_threads';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..', '..');
const srcRoot = path.join(projectRoot, 'src');

function resolveTsFile(basePath) {
  for (const c of [basePath, `${basePath}.ts`, `${basePath}.tsx`, path.join(basePath, 'index.ts')]) {
    if (existsSync(c)) return pathToFileURL(c).href;
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const url = resolveTsFile(path.join(srcRoot, specifier.slice(2)));
      if (url) return { url, shortCircuit: true };
    }
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) {
      const url = resolveTsFile(path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier));
      if (url) return { url, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const {
  runHeadlessMatch,
  runHeadlessBatch,
  runHeadlessMatchup,
} = await import('@/engine/sim/headlessRunner');

if (!parentPort) {
  throw new Error('worker.mjs deve ser executado dentro de um Worker thread.');
}

parentPort.on('message', (msg) => {
  const { id, task } = msg;
  try {
    let result;
    if (task.kind === 'match') {
      result = runHeadlessMatch(task.payload);
    } else if (task.kind === 'batch') {
      result = runHeadlessBatch(task.payload);
    } else if (task.kind === 'matchup') {
      result = runHeadlessMatchup(task.payload);
    } else {
      throw new Error(`Tipo de tarefa desconhecido no worker: ${String(task?.kind)}`);
    }
    parentPort.postMessage({ id, ok: true, result });
  } catch (err) {
    parentPort.postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});
