// Maia-3 on the server, for games where Maia is a player. Like Stockfish
// (stockfish.server.ts) it isn't shipped in the Lambda: the first move in a
// container downloads the runtime and model (~58 MB), checks them against
// pinned hashes, and keeps them in /tmp. See docs/deployment.md.

import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { Chess } from 'chess.js';
import { downloadPinned } from '../download.server';
import { MAIA_MODEL_URL, ORT_BASE, ORT_VERSION } from './build';
import { decodePolicy, MAIA_TOKENS_PER_POSITION, sample, writeTokens } from './maia-encoding';

// The self-contained build: `ort.node.min.mjs` needs onnxruntime-common installed.
const FILES = {
  runtime: {
    name: 'ort.wasm.bundle.min.mjs',
    url: `${ORT_BASE}ort.wasm.bundle.min.mjs`,
    sha256: '11e64bd8ffe11bd1a2a2f0d6275fdfbbba7262f0b76b99b53d228a8a22ef3d90',
  },
  wasm: {
    name: 'ort-wasm-simd-threaded.wasm',
    url: `${ORT_BASE}ort-wasm-simd-threaded.wasm`,
    sha256: '3398c10d07d229bd91b364548e130e0e51a8e5704b88c7c083ebbeb78842dee2',
  },
  model: {
    name: 'maia3-23m.fp16.onnx',
    url: MAIA_MODEL_URL,
    sha256: 'c093e4c54ead1ca51a4a52135c0f21f64b8639a0469d128fea0d0cdeb6fac1c7',
  },
} as const;

/** The parts of onnxruntime-web used here; it isn't a dependency, so there are no types to import. */
interface Ort {
  env: { wasm: { wasmBinary?: Uint8Array; numThreads?: number } };
  Tensor: new (type: 'float32', data: Float32Array, dims: number[]) => unknown;
  InferenceSession: { create(model: Uint8Array, options: object): Promise<Session> };
}
interface Session {
  run(inputs: Record<string, unknown>): Promise<{ logits_move: { data: Float32Array } }>;
}

async function files(): Promise<Record<keyof typeof FILES, string>> {
  const dir = path.join(os.tmpdir(), `maia-ort-${ORT_VERSION}`);
  fs.mkdirSync(dir, { recursive: true });
  const at = (file: { name: string }) => path.join(dir, file.name);
  await Promise.all(Object.values(FILES).map((file) => downloadPinned(file.url, file.sha256, at(file))));
  return { runtime: at(FILES.runtime), wasm: at(FILES.wasm), model: at(FILES.model) };
}

let loading: Promise<{ ort: Ort; session: Session }> | null = null;

function load(): Promise<{ ort: Ort; session: Session }> {
  loading ??= (async () => {
    const { runtime, wasm, model } = await files();
    const ort = createRequire(import.meta.url)(runtime) as Ort;
    ort.env.wasm.wasmBinary = fs.readFileSync(wasm);
    ort.env.wasm.numThreads = 1;
    const session = await ort.InferenceSession.create(fs.readFileSync(model), {
      executionProviders: ['wasm'],
      // The fp16 graph trips a fusion bug at higher optimization levels.
      graphOptimizationLevel: 'basic',
    });
    return { ort, session };
  })().catch((err) => {
    loading = null;
    throw err;
  });
  return loading;
}

/** A move (UCI) for the side to play, drawn from what players rated `elo` play against each other. */
export async function maiaMove(fen: string, elo: number, random: () => number = Math.random): Promise<string> {
  const { ort, session } = await load();
  const tokens = new Float32Array(MAIA_TOKENS_PER_POSITION);
  writeTokens(fen, tokens);
  const rating = () => new ort.Tensor('float32', Float32Array.of(elo), [1]);
  const { logits_move } = await session.run({
    tokens: new ort.Tensor('float32', tokens, [1, 64, 12]),
    elo_self: rating(),
    elo_oppo: rating(),
  });
  const legal = new Chess(fen).moves({ verbose: true }).map((m) => m.lan);
  const uci = sample(decodePolicy(logits_move.data, 0, fen, legal), random);
  if (!uci) throw new Error(`Maia has no move in ${fen}`);
  return uci;
}
