// Only this build-time script contacts IMG.LY. The browser loads same-origin static files.
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";

const version = "1.7.0";
const origin = new URL(
  `https://staticimgly.com/@imgly/background-removal-data/${version}/dist/`,
);
const target = new URL("../public/model/", import.meta.url);
const manifestPath = new URL("resources.json", target);
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const manifestDigest =
  "4e2a359d0436f1e55cb0e4e29a1c943f5d86d639ba4f4b5ea874a699b1f742d3";
const keys = [
  "/models/isnet_quint8",
  "/onnxruntime-web/ort-wasm-simd-threaded.mjs",
  "/onnxruntime-web/ort-wasm-simd-threaded.wasm",
];

async function cachedFile(path, hash) {
  try {
    const bytes = await readFile(path);
    if (digest(bytes) === hash) return bytes;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

async function verifiedFile(name, hash) {
  const path = new URL(name, target);
  const existing = await cachedFile(path, hash);
  if (existing) return existing;
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(new URL(name, origin), {
        signal: AbortSignal.timeout(120_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (digest(bytes) !== hash) throw new Error("SHA-256 mismatch");
      const temporary = new URL(`.${name}.${randomUUID()}.part`, target);
      await writeFile(temporary, bytes);
      await rename(temporary, path);
      return bytes;
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(
    `Unable to prepare model asset ${name}. Check the build machine's connection and retry.`,
    { cause: lastError },
  );
}

await mkdir(target, { recursive: true });
const manifest = JSON.parse(
  await verifiedFile("resources.json", manifestDigest),
);
const chunks = new Map();
for (const key of keys) {
  for (const chunk of manifest[key].chunks) {
    if (!/^[0-9a-f]{64}$/.test(chunk.hash) || chunk.name !== chunk.hash) {
      throw new Error(`Unexpected model chunk in ${manifestPath.pathname}`);
    }
    chunks.set(chunk.name, chunk.hash);
  }
}
// Limit peak memory and bandwidth during CI builds.
const entries = [...chunks];
for (let i = 0; i < entries.length; i += 3) {
  await Promise.all(
    entries.slice(i, i + 3).map(([name, hash]) => verifiedFile(name, hash)),
  );
}
console.log(`Verified ${chunks.size} local IS-Net and ONNX Runtime chunks.`);
