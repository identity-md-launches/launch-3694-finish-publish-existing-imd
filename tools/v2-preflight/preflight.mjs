#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

const result = { schemaVersion: 1, mode: "live-sepolia-finalized", phase: "predeploy",
  status: "blocked", launchAuthorized: false, inputSha256: {}, block: null, reasons: [] };

function input(path, key) {
  let bytes;
  try {
    bytes = readFileSync(path);
  } catch (error) {
    throw new Error(`Cannot read ${key} (${error.code ?? "unknown"})`);
  }
  result.inputSha256[key] = createHash("sha256").update(bytes).digest("hex");
  return bytes;
}

try {
  const { values } = parseArgs({ options: {
    phase: { type: "string" }, terms: { type: "string" }, policy: { type: "string" },
    "v2-address": { type: "string" },
  } });
  result.phase = values.phase ?? "predeploy";
  if (!["predeploy", "configured", "frozen"].includes(result.phase)) throw new Error("Unknown phase");
  if (result.phase === "predeploy" && values["v2-address"] !== undefined) throw new Error("Select configured or frozen to verify a V2 address");
  if (result.phase !== "predeploy" && !values["v2-address"]) result.reasons.push("Missing future V2 address");
  if (!values.terms) result.reasons.push("Missing explicit owner terms JSON");
  if (!values.policy) result.reasons.push("Missing exact published judging policy bytes");
  const { loadInputs, parseOwnerTerms, checkTiming, collectV1, publicFirst } = await import("./guard.mjs");
  const { baseline, abi, slotHash } = loadInputs(result.inputSha256);
  result.baselineBlock = baseline.block;
  result.v1Contract = `${baseline.identity.chainId}:${baseline.identity.address}`;
  if (values["v2-address"]) result.v2 = { requestedAddress: values["v2-address"] };
  let terms;
  try {
    const raw = values.terms ? input(values.terms, "ownerTerms") : undefined;
    const policy = values.policy ? input(values.policy, "judgingPolicy") : undefined;
    if (policy && policy.length === 0) throw new Error("Judging policy bytes are empty");
    if (raw) {
      let ownerValues;
      try {
        ownerValues = JSON.parse(raw);
      } catch {
        throw new Error("Malformed owner terms JSON");
      }
      terms = parseOwnerTerms(ownerValues, policy && `0x${result.inputSha256.judgingPolicy}`, slotHash);
    }
  } catch (error) {
    result.reasons.push(error.message);
  }

  await publicFirst(process.env.SEPOLIA_ARCHIVE_RPC_URL, result, async (rpc, publicBlock) => {
    const { blockAt } = await import("../sepolia-snapshot/inventory.mjs");
    const { equal } = await import("../sepolia-snapshot/reconcile.mjs");
    const { hex, requireThat } = await import("../sepolia-snapshot/rpc.mjs");
    delete result.v1InventorySha256;
    delete result.v1BloomAudit;
    if (values["v2-address"]) result.v2 = { requestedAddress: values["v2-address"] };
    const block = await collectV1(rpc, baseline, result, undefined, publicBlock);
    if (terms) checkTiming(terms, block.timestamp);
    if (terms && values["v2-address"]) {
      const { checkV2 } = await import("./v2.mjs");
      await checkV2(rpc, block, values["v2-address"], result.phase, abi, terms, baseline, result.v2);
      const finalized = await blockAt(rpc, "finalized");
      requireThat(finalized.number >= block.number &&
        (finalized.number !== block.number || finalized.hash === block.hash), "Finality changed during V2 verification");
      equal(await blockAt(rpc, hex(block.number), block.number), block, "Shared V1/V2 canonical block recheck");
    }
  });
  if (result.reasons.length === 0) result.status = "pass";
} catch (error) {
  result.reasons.push(error.code === "ERR_MODULE_NOT_FOUND" ? "Missing pinned dependencies. Install with npm ci --prefix web." : error.message);
}

process.stdout.write(JSON.stringify(result, null, 2) + "\n");
process.exitCode = result.status === "pass" ? 0 : 1;
