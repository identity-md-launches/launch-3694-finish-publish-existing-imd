import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { encodeAbiParameters, keccak256, toFunctionSelector, zeroAddress } from "../../web/node_modules/viem/_esm/index.js";
import { digest } from "../sepolia-snapshot/reconcile.mjs";
import { blockAt } from "../sepolia-snapshot/inventory.mjs";
import { hex } from "../sepolia-snapshot/rpc.mjs";
import {
  auditV1Suffix, checkTiming, checkV1, collectV1, loadInputs, OWNER, parseOwnerTerms, PUBLIC_RPC, publicFirst,
} from "./guard.mjs";
import { RUNTIME, checkRuntime, checkV2 } from "./v2.mjs";
import { contractVersion } from "../../web/tools/judging/versions.mjs";

const { baseline, abi, slotHash } = loadInputs({});
const policyHash = `0x${"21".repeat(32)}`;
const synthetic = {
  failureRule: 0, deadlineUtc: "2026-12-09T00:00:00Z", judge: `0x${"ab".repeat(20)}`,
  winnerSharesBps: Array(10).fill(1000), settlementWindowSeconds: 86400,
  judgingPolicySha256: policyHash, judgingPolicyURI: "", slotDataVersion: 1, slotDataSha256: slotHash,
};
const terms = parseOwnerTerms(synthetic, policyHash, slotHash);
const rawHeader = { ...baseline.block, number: hex(baseline.block.number), timestamp: hex(baseline.block.timestamp) };
const fakeRpc = { one(method, tag) {
  assert.equal(method, "eth_getBlockByNumber");
  assert.ok(tag === "finalized" || tag === rawHeader.number);
  return rawHeader;
} };

function redigest(snapshot) {
  const { digests, ...payload } = snapshot;
  for (const section of Object.keys(digests.sections)) digests.sections[section] = digest(payload[section]);
  digests.inventorySha256 = digest(payload);
}

test("synthetic empty-state predeployment path with stubbed finalized RPC and collector", async () => {
  const result = {};
  const block = await collectV1(fakeRpc, baseline, result, async (rpc, height, audit) => {
    assert.equal(rpc, fakeRpc);
    assert.equal(height, baseline.block.number);
    assert.equal(audit, false);
    return structuredClone(baseline);
  });
  checkTiming(terms, block.timestamp);
  assert.deepEqual(result.block, baseline.block);
  assert.equal(result.v1InventorySha256, baseline.digests.inventorySha256);
});

test("rejects mismatched block heights and hashes and stale archive", async () => {
  await assert.rejects(collectV1({ one: (_method, tag) => tag === "finalized"
    ? rawHeader : { ...rawHeader, number: hex(baseline.block.number + 1) } }, baseline, {}), /block header/);
  await assert.rejects(collectV1({ one: (_method, tag) => tag === "finalized"
    ? rawHeader : { ...rawHeader, hash: `0x${"11".repeat(32)}` } }, baseline, {}), /Finalized block by height/);
  await assert.rejects(collectV1(fakeRpc, baseline, {}, undefined,
    { ...baseline.block, number: baseline.block.number + 1 }), /predates observed/);
});

test("suffix audit checks canonical linkage and refuses silent log omissions and partial receipts", async () => {
  const blockHash = `0x${"ef".repeat(32)}`;
  const tx = `0x${"ad".repeat(32)}`;
  const tip = { number: baseline.block.number + 1, hash: blockHash };
  const header = { number: hex(tip.number), hash: blockHash, parentHash: baseline.block.hash,
    logsBloom: `0x${"ff".repeat(256)}`, transactions: [tx] };
  const receipt = { blockHash, blockNumber: header.number, transactionIndex: "0x0",
    transactionHash: tx, logs: [{ address: synthetic.judge }] };
  let receipts = [receipt];
  const rpc = {
    batch: async (calls) => {
      assert.deepEqual(calls, [["eth_getBlockByNumber", [header.number, false]]]);
      return [header];
    },
    one: async (method, hash) => {
      assert.equal(method, "eth_getBlockReceipts");
      assert.equal(hash, blockHash);
      return receipts;
    },
  };
  const audit = () => auditV1Suffix(rpc, baseline, tip);
  assert.deepEqual(await audit(), { headersChecked: 1, bloomPositiveBlocks: 1, receiptsChecked: 1 });
  receipts = [];
  await assert.rejects(audit(), /Incomplete V1 suffix receipts/);
  receipts = [{ ...receipt, logs: [{ address: baseline.identity.address }] }];
  await assert.rejects(audit(), /event missing from the log scan/);
  header.parentHash = blockHash;
  await assert.rejects(audit(), /Noncanonical or incomplete V1 suffix header/);
  header.parentHash = baseline.block.hash;
  rpc.batch = async () => [];
  await assert.rejects(audit(), /Incomplete V1 suffix headers/);
});

const v1Changes = [
  ["changed terms", (s) => { s.state.raw.judge = synthetic.judge; }, /terms, ownership/],
  ["changed ownership", (s) => { s.state.raw.owner = synthetic.judge; }, /terms, ownership/],
  ["reverted changes in history", (s) => { s.history.events.push(s.history.events[0]); }, /event history/],
  ["occupied slot", (s) => { s.records.slotIds.push(13); }, /inventory is nonempty/],
  ["existing wish", (s) => { s.state.raw.wishCount = "1"; }, /inventory is nonempty/],
  ["launch", (s) => { s.state.raw.launched = true; }, /launch or outcome/],
  ["pull liability", (s) => { s.state.raw.totalClaimable = "1"; }, /claim or refund/],
  ["refund liability", (s) => { s.state.raw.treasury = "1"; }, /claim or refund/],
  ["partial pages", (s) => { s.evidence.wishPageLengths = []; }, /wish pages/],
  ["partial logs", (s) => { s.evidence.scan.ranges.pop(); }, /scan coverage/],
];
for (const [label, change, reason] of v1Changes) {
  test("V1 refuses " + label, async () => {
    const snapshot = structuredClone(baseline);
    change(snapshot);
    redigest(snapshot);
    const block = await blockAt(fakeRpc, "finalized");
    assert.throws(() => checkV1(snapshot, baseline, block), reason);
  });
}

test("refuses inconsistent digest even when other fields match", () => {
  const snapshot = structuredClone(baseline);
  snapshot.digests.sections.state = "0".repeat(64);
  assert.throws(() => checkV1(snapshot, baseline, baseline.block), /state digest/);
});

test("PublicNode always first and archive only on recognizable refusal", async () => {
  const archive = "https://archive.invalid";
  const result = {};
  const calls = [];
  const connect = (url) => { calls.push(url); return url; };
  await publicFirst(archive, result, async (url, publicBlock) => {
    if (url === PUBLIC_RPC) {
      result.block = baseline.block;
      throw new Error("RPC refused or returned null for eth_call (code -32602)");
    }
    assert.deepEqual(publicBlock, baseline.block);
  }, connect);
  assert.deepEqual(calls, [PUBLIC_RPC, archive]);
  calls.length = 0;
  await publicFirst(archive, {}, async (url) => assert.equal(url, PUBLIC_RPC), connect);
  assert.deepEqual(calls, [PUBLIC_RPC]);
  for (const reason of ["Incomplete RPC batch", "RPC transport failed (22) for eth_call", "RPC refused or returned null for eth_call (code 0)",
    "RPC refused or returned null for eth_call (code -32000)", "Collected V1 block mismatch",
    "RPC transport failed (28) for eth_call"]) {
    calls.length = 0;
    await assert.rejects(publicFirst(archive, {}, async () => { throw new Error(reason); }, connect));
    assert.deepEqual(calls, [PUBLIC_RPC]);
  }
});

test("missing and invalid owner input refuses without defaulting", () => {
  for (const field of Object.keys(synthetic)) {
    const incomplete = { ...synthetic };
    delete incomplete[field];
    assert.throws(() => parseOwnerTerms(incomplete, policyHash, slotHash), new RegExp(field));
  }
  for (const [patch, message] of [
    [{ failureRule: 1 }, /Unsupported/], [{ judge: OWNER.toUpperCase().replace("0X", "0x") }, /overlaps/],
    [{ judge: zeroAddress }, /Invalid judge/], [{ deadlineUtc: "2026-02-30T00:00:00Z" }, /Invalid UTC/],
    [{ deadlineUtc: "2026-12-09T00:00:00+00:00" }, /must use UTC/],
    [{ settlementWindowSeconds: 31_536_001 }, /window/], [{ winnerSharesBps: Array(10).fill(0) }, /shares/],
    [{ slotDataVersion: 2 }, /slot data version/], [{ slotDataSha256: policyHash }, /slot bytes commitment/],
    [{ judgingPolicySha256: slotHash }, /policy commitment/],
  ]) assert.throws(() => parseOwnerTerms({ ...synthetic, ...patch }, policyHash, slotHash), message);
  assert.throws(() => checkTiming(terms, terms.deadline), /future/);
  assert.throws(() => checkTiming(terms, terms.deadline - 31_622_401n), /366 days/);
  checkTiming(terms, terms.deadline - 31_622_400n);
  assert.equal(parseOwnerTerms({ ...synthetic, failureRule: 2 }, policyHash, slotHash).failureRule, 2);
});

test("unknown V2 identity fails before trying ABI getters", async () => {
  const rpc = { one: async (method) => {
    assert.equal(method, "eth_getCode");
    return "0x";
  } };
  await assert.rejects(checkV2(rpc, baseline.block, synthetic.judge, "frozen", abi, terms, baseline, {}), /Unrecognized/);
  await assert.rejects(checkV2(rpc, baseline.block, baseline.identity.address, "frozen", abi, terms, baseline, {}), /distinct/);
  assert.throws(() => checkRuntime(`0x${"00".repeat(RUNTIME.bytes)}`), /immutable/);
});

// Optional compiler-backed synthetic test. The file is the unpatched solc
// deployed bytecode, compiled from the pinned source with the documented flags.
test("synthetic V2 ABI verification with compiler-backed runtime", { skip: !process.env.V2_TEST_RUNTIME }, async () => {
  const address = `0x${"cd".repeat(20)}`;
  const ref = { blockHash: baseline.block.hash, requireCanonical: true };
  const runtime = Buffer.from(readFileSync(process.env.V2_TEST_RUNTIME, "utf8").trim().replace(/^0x/, ""), "hex");
  const ownerWord = encodeAbiParameters([{ type: "address" }], [OWNER]).slice(2);
  for (const offset of RUNTIME.immutableOffsets) runtime.write(ownerWord, offset, 32, "hex");
  const selectors = new Map(abi.filter(({ type }) => type === "function").map((entry) => [toFunctionSelector(entry), entry]));
  const views = { ...terms, ...Object.fromEntries(["prices", "SLOT_COUNT", "MAX_WISH_BYTES", "MAX_DEADLINE_DELAY",
    "MAX_SETTLEMENT_WINDOW"].map((name) => [name, baseline.state.raw[name]])),
    owner: OWNER, feeBeneficiary: OWNER, pendingOwner: zeroAddress, termsFrozen: true, launched: false,
    shortfallDeclared: false, outcome: 0, refundsAvailable: false, treasury: 0n, totalClaimable: 0n,
    reserveLiabilities: [0n, 0n, 0n], ornamentCount: 0n, wishCount: 0n, ornamentsPage: [], wishesPage: [],
    slotData: [terms.slotDataVersion, terms.slotDataSha256], settlementEnd: terms.deadline + terms.settlementWindow };
  const rpc = {
    async one(method, to, blockRef) {
      if (method === "eth_chainId") return hex(baseline.identity.chainId);
      assert.equal(method, "eth_getCode");
      assert.equal(to, address);
      assert.deepEqual(blockRef, ref);
      return `0x${runtime.toString("hex")}`;
    },
    async batch(calls) {
      return calls.map(([method, [call, blockRef]]) => {
        assert.equal(method, "eth_call");
        assert.equal(call.to, address);
        assert.deepEqual(blockRef, ref);
        const entry = selectors.get(call.data.slice(0, 10));
        if (entry.name === "winnerSharesBps") {
          return encodeAbiParameters(entry.outputs, [views.winnerSharesBps[Number(BigInt(`0x${call.data.slice(10)}`))]]);
        }
        const value = entry.name === "judgingPolicyURI" ? "" : views[entry.name];
        return encodeAbiParameters(entry.outputs, entry.outputs.length === 1 ? [value] : value);
      });
    },
  };
  const check = (phase) => checkV2(rpc, baseline.block, address, phase, abi, terms, baseline, {});
  await check("frozen");
  views.termsFrozen = false;
  await check("configured");
  await assert.rejects(check("frozen"), /termsFrozen/);
  views.launched = true;
  await assert.rejects(check("configured"), /launched/);
  views.launched = false;
  views.pendingOwner = terms.judge;
  await assert.rejects(check("configured"), /pendingOwner/);
  views.pendingOwner = zeroAddress;
  views.reserveLiabilities = [1n, 0n, 1n];
  await assert.rejects(check("configured"), /reserveLiabilities/);
  views.reserveLiabilities = [0n, 0n, 0n];
  const completeBatch = rpc.batch;
  rpc.batch = async (calls) => (await completeBatch(calls)).slice(0, -1);
  await assert.rejects(check("configured"), /result count/);
  rpc.batch = completeBatch;
  runtime[1481] ^= 1;
  await assert.rejects(check("configured"), /immutable fee beneficiary/);
  runtime[1481] ^= 1;
  runtime[0] ^= 1;
  await assert.rejects(check("configured"), /Reviewed V2 runtime code/);
});

// The preflight guard and the judging tool must accept exactly the same V2 runtime identity.
test("V2 runtime pins agree between preflight guard and judging versions", () => {
  const judging = contractVersion(2);
  assert.equal(judging.runtimeTemplateHash, RUNTIME.normalizedKeccak256);
  assert.deepEqual(judging.beneficiaryOffsets, RUNTIME.immutableOffsets);
});

// With the compiler output supplied, the pinned length, offsets and hash must match it exactly.
test("V2 runtime pin equals the compiler output", { skip: !process.env.V2_TEST_RUNTIME }, () => {
  const runtime = Buffer.from(readFileSync(process.env.V2_TEST_RUNTIME, "utf8").trim().replace(/^0x/, ""), "hex");
  assert.equal(runtime.length, RUNTIME.bytes);
  for (const offset of RUNTIME.immutableOffsets) assert.equal(runtime.subarray(offset, offset + 32).toString("hex"), "00".repeat(32));
  assert.equal(keccak256(`0x${runtime.toString("hex")}`), RUNTIME.normalizedKeccak256);
});
