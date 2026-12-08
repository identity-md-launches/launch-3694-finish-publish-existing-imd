import { readFileSync } from "node:fs";
import { blockAt, bloomContains, inventory } from "../sepolia-snapshot/inventory.mjs";
import { digest, equal, sha256 } from "../sepolia-snapshot/reconcile.mjs";
import { hex, isHash, quantity, readRpc, requireThat } from "../sepolia-snapshot/rpc.mjs";
import { toHex, zeroAddress, zeroHash } from "../../web/node_modules/viem/_esm/index.js";

const BASELINE = "deployments/snapshots/sepolia-v1-2026-12-08-block-12294011.json";
const BASELINE_SHA = "59866febc464891cd156a95bf5110d244e94882da29141c2417a81cd30821128";
const HANDOFF = "deployments/handoff.json";
const SLOT_FILE = "web/public/slots/slots-v1.json";
const ABI_V2 = "deployments/abi/v2/ImdChristmasTreeV2.json";
const SOURCE_V2 = "src/v2/ImdChristmasTreeV2.sol";
const SECTIONS = ["identity", "state", "records", "history"];
export const OWNER = "0x48e4e74fe1d0c14404ceb57b9fec5b21329c6ec9";
export const PUBLIC_RPC = "https://ethereum-sepolia-rpc.publicnode.com";
export const CHAIN_ID = 11155111;

const readRepo = (path) => readFileSync(new URL(`../../${path}`, import.meta.url));

export function loadInputs(hashes) {
  function load(path) {
    const bytes = readRepo(path);
    hashes[path] = sha256(bytes);
    return bytes;
  }
  const baseline = JSON.parse(load(BASELINE));
  equal(hashes[BASELINE], BASELINE_SHA, "Pinned V1 baseline bytes");
  verifyDigests(baseline);
  const { scan } = baseline.evidence;
  requireThat(scan.bloomAudit?.headersChecked === baseline.block.number - scan.fromBlock + 1
    && scan.toBlock === baseline.block.number, "Incomplete pinned V1 baseline bloom audit");
  const handoff = JSON.parse(load(HANDOFF));
  const [v1] = handoff.contracts.filter(({ name }) => name === "ImdChristmasTree");
  requireThat(handoff.chainId === CHAIN_ID && v1, "Missing V1 Sepolia handoff");
  equal(v1.address.toLowerCase(), baseline.identity.address, "V1 handoff address");
  equal(v1.txHash, baseline.identity.deployed.transactionHash, "V1 handoff transaction");
  equal(handoff.sourceCommit, baseline.identity.deployed.sourceCommit, "V1 handoff source");
  for (const [file, hash] of Object.entries(baseline.identity.filesSha256)) {
    if (file !== HANDOFF) load(file);
    equal(hashes[file], hash, "Pinned V1 input " + file);
  }
  const abi = JSON.parse(load(ABI_V2));
  equal(hashes[ABI_V2], "7675b075c919410f422b8caa86b94811636baccd790c0c6928a0dff3fd35d75e", "Pinned V2 ABI");
  load(SOURCE_V2);
  equal(hashes[SOURCE_V2], "14ae2b76e990d80e1dfad2c7a7685384306191b5dc880c15867beb627d427083", "Pinned V2 source");
  return { baseline, abi, slotHash: `0x${hashes[SLOT_FILE]}` };
}

export function verifyDigests(snapshot) {
  const { digests, ...payload } = snapshot;
  equal(payload.schemaVersion, 1, "Snapshot schema");
  equal(Object.keys(digests.sections).sort(), [...SECTIONS].sort(), "Snapshot digest sections");
  equal(digest(payload), digests.inventorySha256, "Inventory digest");
  for (const section of SECTIONS) equal(digest(payload[section]), digests.sections[section], section + " digest");
}

export function checkV1(snapshot, baseline, block) {
  verifyDigests(snapshot);
  equal(snapshot.block, block, "Collected V1 block");
  equal(snapshot.evidence.finalCanonicalHash, block.hash, "V1 canonical hash");
  equal(snapshot.evidence.stateSelector, { blockHash: block.hash, requireCanonical: true }, "V1 state selector");
  equal(snapshot.identity, baseline.identity, "V1 identity");
  const { scan } = snapshot.evidence;
  let next = snapshot.identity.deployed.blockNumber;
  for (const range of scan.ranges) {
    requireThat(range.fromBlock === next && Number.isSafeInteger(range.toBlock)
      && range.toBlock >= next, "Incomplete V1 log ranges");
    next = range.toBlock + 1;
  }
  equal(scan.fromBlock, snapshot.identity.deployed.blockNumber, "V1 scan start");
  equal(scan.toBlock, block.number, "V1 scan end");
  equal(next, block.number + 1, "V1 scan coverage");

  const { raw, finance } = snapshot.state;
  const { records } = snapshot;
  requireThat(raw.ornamentCount === "0" && raw.wishCount === "0"
    && [records.ornaments, records.slotIds, records.wishes].every((rows) => Array.isArray(rows) && rows.length === 0),
    "V1 slot or wish inventory is nonempty or incomplete. Separate migration review required");
  requireThat(raw.launched === false && raw.outcome === 0, "V1 launch or outcome changed");
  requireThat(raw.treasury === "0" && raw.totalClaimable === "0" && raw.refundsAvailable === false
    && finance.liabilities === "0" && Array.isArray(records.accounts) && records.accounts.length === 0,
    "V1 claim or refund state is nonempty or incomplete. Separate migration review required");
  equal(snapshot.state.raw, baseline.state.raw, "V1 terms, ownership and state");
  equal(snapshot.history, baseline.history, "V1 event history, including changes reverted to baseline values");
  equal(snapshot.evidence.ornamentPageLengths, [0], "V1 ornament pages");
  equal(snapshot.evidence.wishPageLengths, [0], "V1 wish pages");
  equal(snapshot.evidence.occupiedSlotReads, 0, "V1 occupied slot reads");
  equal(snapshot.evidence.accountMappingReads, 0, "V1 account mapping reads");
}

export function isRefusal(error) {
  // The collector does not expose an HTTP status or an RPC error body.
  // Ambiguous transport errors and generic server errors fail closed.
  return /^RPC refused or returned null for \S+ \(code -(?:32601|32602|32004|32005)\)$/.test(error.message);
}

// The pinned baseline already audits all headers and bloom-positive receipts
// through its block. Anchor the new suffix to that exact canonical block.
export async function auditV1Suffix(rpc, baseline, tip) {
  const { address } = baseline.identity;
  let previousHash = baseline.block.hash;
  let bloomPositiveBlocks = 0;
  let receiptsChecked = 0;
  for (let from = baseline.block.number + 1; from <= tip.number; from += 24) {
    const heights = Array.from({ length: Math.min(24, tip.number - from + 1) }, (_, index) => from + index);
    const headers = await rpc.batch(heights.map((height) => ["eth_getBlockByNumber", [hex(height), false]]));
    requireThat(headers.length === heights.length, "Incomplete V1 suffix headers");
    for (const [index, header] of headers.entries()) {
      const height = heights[index];
      requireThat(quantity(header.number) === BigInt(height) && isHash(header.hash)
        && header.parentHash === previousHash, "Noncanonical or incomplete V1 suffix header");
      previousHash = header.hash;
      if (!bloomContains(header.logsBloom, address)) continue;
      requireThat(Array.isArray(header.transactions) && header.transactions.length > 0
        && header.transactions.every(isHash), "Invalid V1 suffix transaction list");
      const receipts = await rpc.one("eth_getBlockReceipts", header.hash);
      requireThat(Array.isArray(receipts) && receipts.length === header.transactions.length,
        "Incomplete V1 suffix receipts");
      for (const [i, receipt] of receipts.entries()) {
        requireThat(receipt.blockHash === header.hash && quantity(receipt.blockNumber) === BigInt(height)
          && quantity(receipt.transactionIndex) === BigInt(i) && receipt.transactionHash === header.transactions[i]
          && Array.isArray(receipt.logs), "Noncanonical or incomplete V1 suffix receipt");
        for (const log of receipt.logs) {
          requireThat(typeof log.address === "string" && /^0x[0-9a-f]{40}$/i.test(log.address),
            "Malformed V1 suffix receipt log");
          requireThat(log.address.toLowerCase() !== address, "V1 suffix receipt contains an event missing from the log scan");
        }
      }
      bloomPositiveBlocks++;
      receiptsChecked += receipts.length;
    }
  }
  equal(previousHash, tip.hash, "V1 suffix canonical tip");
  return { headersChecked: tip.number - baseline.block.number, bloomPositiveBlocks, receiptsChecked };
}

export async function collectV1(rpc, baseline, result, collect = inventory, publicBlock = null) {
  const tip = await blockAt(rpc, "finalized");
  result.block = { ...tip, timestamp: String(tip.timestamp) };
  requireThat(tip.number >= baseline.block.number, "Finalized tip predates the V1 baseline");
  equal(await blockAt(rpc, hex(tip.number), tip.number), tip, "Finalized block by height");
  if (publicBlock) {
    requireThat(tip.number >= publicBlock.number, "Archive finalized tip predates observed PublicNode tip");
    equal(await blockAt(rpc, hex(publicBlock.number), publicBlock.number), publicBlock, "Archive agreement with PublicNode block");
  }
  // Baseline timestamps are canonical decimal strings; equal canonicalizes BigInt.
  equal(await blockAt(rpc, hex(baseline.block.number), baseline.block.number), baseline.block, "Baseline canonical block");
  const snapshot = await collect(rpc, tip.number, false);
  checkV1(snapshot, baseline, tip);
  const suffix = await auditV1Suffix(rpc, baseline, tip);
  const endingFinalized = await blockAt(rpc, "finalized");
  requireThat(endingFinalized.number >= tip.number
    && (endingFinalized.number !== tip.number || endingFinalized.hash === tip.hash),
  "Finality changed during V1 suffix audit");
  equal(await blockAt(rpc, hex(tip.number), tip.number), tip, "V1 canonical block after suffix audit");
  result.v1BloomAudit = { pinnedBaselineHeaders: baseline.evidence.scan.bloomAudit.headersChecked, suffix };
  result.v1InventorySha256 = snapshot.digests.inventorySha256;
  result.v1Contract = `${CHAIN_ID}:${snapshot.identity.address}`;
  return tip;
}

export async function publicFirst(archive, result, read, connect = readRpc) {
  const attempt = async (label, endpoint, publicBlock = null) => {
    result.provider = label;
    result.block = null;
    return read(connect(endpoint), publicBlock);
  };
  try {
    return await attempt("publicnode", PUBLIC_RPC);
  } catch (error) {
    if (!archive || !isRefusal(error)) throw error;
    result.publicNodeRefusal = error.message;
  }
  let url;
  try {
    url = new URL(archive);
  } catch {
    throw new Error("Invalid archive URL");
  }
  requireThat(url.protocol === "https:", "Archive fallback requires HTTPS");
  result.publicNodeBlock = result.block;
  return attempt("archive", archive, result.publicNodeBlock);
}

export function parseOwnerTerms(value, policyHash, slotHash) {
  requireThat(value && typeof value === "object" && !Array.isArray(value), "Owner terms must be a JSON object");
  const fields = ["failureRule", "deadlineUtc", "judge", "winnerSharesBps", "settlementWindowSeconds",
    "judgingPolicySha256", "judgingPolicyURI", "slotDataVersion", "slotDataSha256"];
  const missing = fields.filter((field) => !Object.hasOwn(value, field) || value[field] == null);
  requireThat(missing.length === 0, "Missing owner values: " + missing.join(", "));
  equal(Object.keys(value).sort(), fields.sort(), "Owner terms fields");
  requireThat(value.failureRule === 0 || value.failureRule === 2, "Unsupported failure rule");
  const iso = value.deadlineUtc;
  requireThat(typeof iso === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(iso), "Deadline must use UTC YYYY-MM-DDTHH:mm:ssZ");
  const ms = Date.parse(iso);
  requireThat(Number.isFinite(ms) && new Date(ms).toISOString() === iso.replace("Z", ".000Z"),
    "Invalid UTC deadline");
  requireThat(typeof value.judge === "string" && /^0x[0-9a-f]{40}$/i.test(value.judge)
    && value.judge.toLowerCase() !== zeroAddress, "Invalid judge address");
  const judge = value.judge.toLowerCase();
  requireThat(judge !== OWNER, "Judge overlaps with owner or fee beneficiary");
  const shares = value.winnerSharesBps;
  requireThat(Array.isArray(shares) && shares.length === 10
    && shares.every((share) => Number.isInteger(share) && share >= 0 && share <= 10_000)
    && shares.reduce((sum, share) => sum + share, 0) === 10_000, "Ten ordered shares must total 10000 bps");
  const window = value.settlementWindowSeconds;
  requireThat(Number.isInteger(window) && window > 0 && window <= 31_536_000, "Settlement window outside V2 limits");
  requireThat(isHash(value.judgingPolicySha256) && value.judgingPolicySha256 !== zeroHash, "Invalid policy commitment");
  equal(value.judgingPolicySha256, policyHash, "Owner policy commitment");
  requireThat(typeof value.judgingPolicyURI === "string", "Policy URI must be a string (empty is explicit)");
  equal(value.slotDataVersion, 1, "Preserved slot data version");
  equal(value.slotDataSha256, slotHash, "Preserved slot bytes commitment");
  return { deadline: BigInt(ms / 1000), judge, failureRule: value.failureRule, failureRuleConfigured: true,
    winnerSharesBps: shares, settlementWindow: BigInt(window), judgingPolicySha256: value.judgingPolicySha256,
    judgingPolicyURI: toHex(value.judgingPolicyURI), slotDataVersion: value.slotDataVersion,
    slotDataSha256: value.slotDataSha256 };
}

export function checkTiming(terms, timestamp) {
  const delay = terms.deadline - timestamp;
  requireThat(delay > 0n && delay <= 31_622_400n, "Deadline must be in the future and within 366 days at the finalized block");
}
