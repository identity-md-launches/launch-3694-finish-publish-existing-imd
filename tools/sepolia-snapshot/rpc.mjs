import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);
const BATCH_SIZE = 24;

export function requireThat(condition, message) {
  if (!condition) throw new Error(message);
}

export const hex = (value) => `0x${BigInt(value).toString(16)}`;
export const quantity = (value) => {
  requireThat(typeof value === "string" && /^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(value), "Invalid RPC quantity");
  return BigInt(value);
};
export const isHash = (value) => typeof value === "string" && /^0x[0-9a-f]{64}$/.test(value);

export function readRpc(endpoint) {
  const url = new URL(endpoint);
  requireThat(["http:", "https:"].includes(url.protocol), "RPC requires an HTTP(S) URL");
  async function send(requests) {
    // curl honors the standard proxy variables. Avoid exposing its arguments or
    // response body in errors because an RPC URL may contain credentials.
    let stdout;
    try {
      ({ stdout } = await exec("curl", [
        "-fsS", "--max-time", "60", "--retry", "2", "--retry-max-time", "30",
        "--proto", "=http,https", "-H", "Content-Type: application/json",
        "--data-binary", JSON.stringify(requests), "--url", endpoint,
      ], { maxBuffer: 32 * 1024 * 1024 }));
    } catch (error) {
      // Large batches may exceed the OS argument limit or the provider's limit.
      if ((error.code === "E2BIG" || error.code === 22) && requests.length > 1) {
        const middle = Math.floor(requests.length / 2);
        return (await send(requests.slice(0, middle))).concat(await send(requests.slice(middle)));
      }
      throw new Error(`RPC transport failed (${error.code ?? "unknown"}) for ${requests[0].method}`);
    }
    let responses;
    try { responses = JSON.parse(stdout); } catch { throw new Error("RPC returned invalid JSON"); }
    return unpackBatch(requests, responses);
  }
  async function batch(calls) {
    const results = [];
    for (let start = 0; start < calls.length; start += BATCH_SIZE) {
      const requests = calls.slice(start, start + BATCH_SIZE).map(([method, params], i) => ({
        jsonrpc: "2.0", id: start + i + 1, method, params,
      }));
      results.push(...await send(requests));
    }
    return results;
  }
  return { batch, one: async (method, ...params) => (await batch([[method, params]]))[0] };
}

export function unpackBatch(requests, responses) {
  requireThat(Array.isArray(responses) && responses.length === requests.length, "Incomplete RPC batch");
  const byId = new Map(responses.map((response) => [response?.id, response]));
  requireThat(byId.size === requests.length, "Duplicate RPC response ID");
  return requests.map(({ id, method }) => {
    const response = byId.get(id);
    requireThat(response?.jsonrpc === "2.0", `Missing RPC response for ${method}`);
    requireThat(!Object.hasOwn(response, "error") && response.result != null,
      `RPC refused or returned null for ${method} (code ${Number(response.error?.code || 0)})`);
    return response.result;
  });
}
