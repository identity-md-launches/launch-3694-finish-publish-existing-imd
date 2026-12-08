import { decodeAbiParameters, encodeAbiParameters, encodeFunctionData, keccak256, zeroAddress } from "../../web/node_modules/viem/_esm/index.js";
import { equal } from "../sepolia-snapshot/reconcile.mjs";
import { quantity, requireThat } from "../sepolia-snapshot/rpc.mjs";
import { OWNER } from "./guard.mjs";

// Exact solc deployed bytecode, with its one immutable zero-filled.
// Reproduction settings and source pin are recorded in MIGRATION.md.
export const RUNTIME = {
  bytes: 13394,
  normalizedKeccak256: "0x20d7044eaf7bfe59bbe24fe638629678bacf078e34ec888e57541dc14845c7c5",
  immutableOffsets: [1481, 3511, 10902],
};

export function checkRuntime(code) {
  requireThat(typeof code === "string" && /^0x[0-9a-f]+$/.test(code)
    && code.length === 2 + RUNTIME.bytes * 2, "Unrecognized V2 runtime length or encoding");
  const normalized = Buffer.from(code.slice(2), "hex");
  const ownerWord = encodeAbiParameters([{ type: "address" }], [OWNER]).slice(2);
  for (const start of RUNTIME.immutableOffsets) {
    equal(normalized.subarray(start, start + 32).toString("hex"), ownerWord, "V2 immutable fee beneficiary");
    normalized.fill(0, start, start + 32);
  }
  equal(keccak256(`0x${normalized.toString("hex")}`), RUNTIME.normalizedKeccak256, "Reviewed V2 runtime code");
  return keccak256(code);
}

export async function checkV2(rpc, block, address, phase, abi, terms, baseline, evidence) {
  requireThat(typeof address === "string" && /^0x[0-9a-f]{40}$/i.test(address), "Invalid V2 address");
  address = address.toLowerCase();
  requireThat(address !== zeroAddress && address !== baseline.identity.address, "V2 address must be distinct from V1 and nonzero");
  const ref = { blockHash: block.hash, requireCanonical: true };
  const runtime = await rpc.one("eth_getCode", address, ref);
  const runtimeKeccak256 = checkRuntime(runtime);
  Object.assign(evidence, { address, runtimeKeccak256 });

  const directTerms = Object.entries(terms).filter(([name]) => name !== "winnerSharesBps");
  const constants = ["prices", "SLOT_COUNT", "MAX_WISH_BYTES", "MAX_DEADLINE_DELAY", "MAX_SETTLEMENT_WINDOW"];
  const expected = [
    ...directTerms.map(([name, value]) => [name, [], [value]]),
    ...terms.winnerSharesBps.map((share, index) => ["winnerSharesBps", [BigInt(index)], [share]]),
    ...constants.map((name) => [name, [], [baseline.state.raw[name]]]),
    ["owner", [], [OWNER]], ["feeBeneficiary", [], [OWNER]], ["pendingOwner", [], [zeroAddress]],
    ["termsFrozen", [], [phase === "frozen"]], ["launched", [], [false]], ["shortfallDeclared", [], [false]],
    ["outcome", [], [0]], ["refundsAvailable", [], [false]], ["treasury", [], [0n]], ["totalClaimable", [], [0n]],
    ["reserveLiabilities", [], [0n, 0n, 0n]],
    ["ornamentCount", [], [0n]], ["wishCount", [], [0n]],
    ["ornamentsPage", [0n, 1n], [[]]], ["wishesPage", [0n, 1n], [[]]],
    ["slotData", [], [terms.slotDataVersion, terms.slotDataSha256]],
    ["settlementEnd", [], [terms.deadline + terms.settlementWindow]],
  ];
  equal(quantity(await rpc.one("eth_chainId")), BigInt(baseline.identity.chainId), "V2 RPC chain");
  const replies = await rpc.batch(expected.map(([functionName, args]) =>
    ["eth_call", [{ to: address, data: encodeFunctionData({ abi, functionName, args }) }, ref]]));
  equal(replies.length, expected.length, "V2 result count");
  for (const [index, [name, , values]] of expected.entries()) {
    const entry = abi.find((item) => item.type === "function" && item.name === name);
    // Compare canonical Solidity string bytes, including empty strings, without lossy decoding.
    const outputs = entry.outputs.map((param) => param.type === "string" ? { ...param, type: "bytes" } : param);
    const data = replies[index];
    requireThat(typeof data === "string" && /^0x(?:[0-9a-f]{2})+$/.test(data), "Missing or malformed V2 result for " + name);
    const decoded = decodeAbiParameters(outputs, data);
    equal(encodeAbiParameters(outputs, decoded), data, "V2 canonical ABI result for " + name);
    equal(encodeAbiParameters(outputs, values), data, "V2 " + name);
  }
}
