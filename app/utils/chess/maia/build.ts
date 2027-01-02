// The one Maia-3 build the site runs, in browsers (maia-engine.ts) and on the
// server (maia.server.ts). A new version means new hashes in maia.server.ts.

// 1.30 or later: 1.22's WebGPU backend computes this graph wrong (its top move
// matched the CPU's on 4 of 48 positions; 1.30 matches on all of them).
export const ORT_VERSION = '1.30.0';
export const ORT_BASE = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;
// Pinned to a commit, not `main`: the repo is a third party's, and a new upload
// there shouldn't silently change what Maia predicts (or break it). Browsers cache
// the model by this URL, so changing the pin re-downloads once.
const MAIA_MODEL_REVISION = '923df9a2e9396b54a09b168bb858ebbd5e5b76bc';
export const MAIA_MODEL_URL = `https://huggingface.co/bqrio/maia3-onnx/resolve/${MAIA_MODEL_REVISION}/maia3-23m.fp16.onnx`;

/** Maia's training data thins out beyond this range. */
export const MAIA_ELO_RANGE = { min: 600, max: 2600 } as const;
