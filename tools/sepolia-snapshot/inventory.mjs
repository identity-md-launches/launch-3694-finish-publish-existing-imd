import { readFileSync } from "node:fs";
import {
  decodeAbiParameters, decodeFunctionResult, encodeAbiParameters, encodeFunctionData,
  keccak256, toEventSelector, toHex, zeroAddress, zeroHash,
} from "../../web/node_modules/viem/_esm/index.js";
import { hex, isHash, quantity, requireThat } from "./rpc.mjs";
import { canonical, digest, equal, initialSetup, replay, sha256 } from "./reconcile.mjs";

export const ADDRESS = "0xfb0c33907d902e7cc49fad5ce36b2ebc95072d6f";
export const CHAIN_ID = 11155111;
export const DEPLOYMENT_BLOCK = 12288185;
const DEPLOY_TX = "0x687c46cd08cccd75c41b62ad8fe30239e6c126189740c439eee1fec27dc28e1b";
const ATTESTATION_TOPIC = "0x842d5f2a8e1a9d01abf8bc2b6269628d3a53f94e060e8fa6021414c5710382f0";
const FACTORY_TOPIC = "0xc5072623c00f524bc781b8c6d63c823f97681871148f832424827833fea92668";
const PUBLIC_RPC = "https://ethereum-sepolia-rpc.publicnode.com";
const EXPLORER = "https://sepolia.etherscan.io";
const LOG_SPAN = 1000;
const LOG_CAP = 1000;
const PAGE_SIZE = 64;
const ABI_FILE = "deployments/abi/ImdChristmasTree.json";
const WEB_ABI = "web/public/abi/ImdChristmasTree.json";
const SLOT_FILE = "web/public/slots/slots-v1.json";
const HANDOFF = "deployments/handoff.json";
const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url));
const parse = (file) => JSON.parse(read(file));
const isBytes = (s) => typeof s === "string" && /^0x(?:[0-9a-f]{2})*$/.test(s);

// Solidity strings can contain non-UTF-8 bytes. The ABI encoding matches bytes.
function bytesOutputs(param) {
  return {
    ...param, type: param.type === "string" ? "bytes" : param.type,
    ...(param.components ? { components: param.components.map(bytesOutputs) } : {}),
  };
}
function lower(value) {
  if (typeof value === "string") return value.toLowerCase();
  if (Array.isArray(value)) return value.map(lower);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, lower(child)]));
  }
  return value;
}
const abiParams = (...types) => types.map((type) => ({ type }));
function exactDecode(types, data) {
  requireThat(isBytes(data), "Invalid ABI bytes");
  const values = decodeAbiParameters(types, data);
  equal(encodeAbiParameters(types, values), data, "ABI encoding");
  return values;
}

function readInputs() {
  const handoff = parse(HANDOFF);
  const contract = handoff.contracts.find(({ name }) => name === "ImdChristmasTree");
  requireThat(handoff.chainId === CHAIN_ID && contract?.address.toLowerCase() === ADDRESS
    && contract.blockNumber === DEPLOYMENT_BLOCK && contract.txHash === DEPLOY_TX, "Unexpected V1 handoff");
  const abi = parse(ABI_FILE);
  const abiHash = keccak256(toHex(JSON.stringify(canonical(abi)))).slice(2);
  equal(abiHash, contract.abiHash, "Handoff ABI hash");
  equal(abi, parse(WEB_ABI), "Published ABI");
  const slotData = parse(SLOT_FILE);
  requireThat(slotData.format === "imd-christmas-tree-slots" && slotData.version === 1
    && slotData.count === 10_000 && slotData.slots.length === slotData.count
    && slotData.slots.every((slot) => Array.isArray(slot) && slot.length === 9 && slot.every(Number.isFinite)), "Invalid V1 slot data");
  const filesSha256 = Object.fromEntries([HANDOFF, ABI_FILE, WEB_ABI, SLOT_FILE].map((file) => [file, sha256(read(file))]));
  return { handoff, contract, abi, abiHash, filesSha256, slotData };
}

function blockHeader(raw, number) {
  const height = Number(quantity(raw.number));
  requireThat(Number.isSafeInteger(height) && (number === undefined || height === number)
    && isHash(raw.hash), "Invalid or unexpected block header");
  const timestamp = quantity(raw.timestamp);
  return { number: height, hash: raw.hash, timestamp, utc: utc(timestamp) };
}
const utc = (seconds) => new Date(Number(seconds) * 1000).toISOString();
export const blockAt = async (rpc, tag, number) =>
  blockHeader(await rpc.one("eth_getBlockByNumber", tag, false), number);

function rawLog(log) {
  requireThat(log.address === ADDRESS && log.removed === false && isHash(log.blockHash)
    && isHash(log.transactionHash) && Array.isArray(log.topics) && log.topics.every(isHash)
    && isBytes(log.data), "Invalid V1 event log");
  return { blockNumber: Number(quantity(log.blockNumber)), blockHash: log.blockHash,
    transactionHash: log.transactionHash, transactionIndex: Number(quantity(log.transactionIndex)),
    logIndex: Number(quantity(log.logIndex)), topics: log.topics, data: log.data };
}

function decodeLogs(logs, abi) {
  const events = new Map(abi.filter((entry) => entry.type === "event").map((entry) => [toEventSelector(entry), entry]));
  return logs.map((log) => {
    const event = events.get(log.topics[0]);
    requireThat(event, `Unknown V1 event in ${log.transactionHash}`);
    const indexed = event.inputs.filter((input) => input.indexed);
    requireThat(log.topics.length === indexed.length + 1, "Event topic count mismatch");
    const plain = event.inputs.filter((input) => !input.indexed).map(bytesOutputs);
    const values = exactDecode(plain, log.data);
    const args = Object.fromEntries([
      ...indexed.map((input, i) => [input.name, exactDecode([input], log.topics[i + 1])[0]]),
      ...plain.map((input, i) => [input.name, values[i]]),
    ]);
    return { ...log, event: event.name, args: lower(args) };
  });
}

export async function collectLogs(rpc, end) {
  const ranges = [];
  const logs = [];
  async function range(fromBlock, toBlock) {
    const result = await rpc.one("eth_getLogs", { address: ADDRESS, fromBlock: hex(fromBlock), toBlock: hex(toBlock) });
    requireThat(Array.isArray(result), "Invalid log page");
    if (result.length >= LOG_CAP) {
      requireThat(fromBlock < toBlock, "Single block reached log safety cap");
      const middle = Math.floor((fromBlock + toBlock) / 2);
      await range(fromBlock, middle);
      await range(middle + 1, toBlock);
      return;
    }
    const page = result.map(rawLog).sort((a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex);
    for (const log of page) {
      const previous = logs.at(-1);
      requireThat(log.blockNumber >= fromBlock && log.blockNumber <= toBlock
        && (!previous || previous.blockNumber < log.blockNumber ||
          (previous.blockNumber === log.blockNumber && previous.logIndex < log.logIndex
            && previous.transactionIndex <= log.transactionIndex)), "Out-of-range or duplicate event");
      logs.push(log);
    }
    ranges.push({ fromBlock, toBlock, logCount: page.length, logsSha256: digest(page) });
  }
  for (let from = DEPLOYMENT_BLOCK; from <= end; from += LOG_SPAN) {
    await range(from, Math.min(end, from + LOG_SPAN - 1));
  }
  return { ranges, logs };
}

export function bloomContains(bloom, address) {
  requireThat(typeof bloom === "string" && /^0x[0-9a-f]{512}$/.test(bloom), "Invalid header log bloom");
  const hash = Buffer.from(keccak256(address).slice(2), "hex");
  const bytes = Buffer.from(bloom.slice(2), "hex");
  return [0, 2, 4].every((offset) => {
    const bit = hash.readUInt16BE(offset) & 2047;
    return (bytes[255 - (bit >> 3)] & (1 << (bit & 7))) !== 0;
  });
}

async function auditLogs(rpc, block, logs) {
  const positiveBlocks = [];
  let previousHash;
  let logIndex = 0;
  for (let from = DEPLOYMENT_BLOCK; from <= block.number; from += 24) {
    const numbers = Array.from({ length: Math.min(24, block.number - from + 1) }, (_, i) => from + i);
    const headers = await rpc.batch(numbers.map((number) => ["eth_getBlockByNumber", [hex(number), false]]));
    for (const [i, header] of headers.entries()) {
      const { number, hash } = blockHeader(header, numbers[i]);
      requireThat(isHash(header.parentHash) && (!previousHash || previousHash === header.parentHash),
        "Non-contiguous bloom audit headers");
      previousHash = hash;
      const expected = [];
      while (logs[logIndex]?.blockNumber === number) expected.push(logs[logIndex++]);
      if (!bloomContains(header.logsBloom, ADDRESS)) {
        requireThat(expected.length === 0, "Scan log absent from canonical block bloom");
        continue;
      }
      const receipts = await rpc.one("eth_getBlockReceipts", hash);
      requireThat(Array.isArray(receipts) && Array.isArray(header.transactions)
        && receipts.length === header.transactions.length, "Incomplete bloom-positive block receipts");
      const found = [];
      for (const [j, receipt] of receipts.entries()) {
        requireThat(receipt.blockHash === hash && quantity(receipt.blockNumber) === BigInt(number)
          && quantity(receipt.transactionIndex) === BigInt(j) && receipt.transactionHash === header.transactions[j]
          && Array.isArray(receipt.logs), "Invalid receipt in bloom-positive block");
        found.push(...receipt.logs.filter((log) => log.address === ADDRESS).map(rawLog));
      }
      equal(found, expected, `Bloom-positive block ${number} logs`);
      positiveBlocks.push({ number, hash, transactionReceipts: receipts.length, targetLogs: found.length });
    }
  }
  requireThat(previousHash === block.hash && logIndex === logs.length, "Bloom audit did not reach snapshot tip");
  return { headersChecked: block.number - DEPLOYMENT_BLOCK + 1, bloomPositiveBlocks: positiveBlocks };
}

async function validateReceipts(rpc, logs) {
  const groups = new Map();
  for (const log of logs) {
    if (!groups.has(log.transactionHash)) groups.set(log.transactionHash, []);
    groups.get(log.transactionHash).push(log);
  }
  requireThat(groups.has(DEPLOY_TX), "Log scan missed deployment receipt event");
  const numbers = [...new Set(logs.map((log) => log.blockNumber))];
  const headers = await rpc.batch(numbers.map((number) => ["eth_getBlockByNumber", [hex(number), false]]));
  const canonicalHashes = new Map(numbers.map((number, i) => [number, blockHeader(headers[i], number).hash]));
  const txHashes = [...groups.keys()];
  const receipts = await rpc.batch(txHashes.map((txHash) => ["eth_getTransactionReceipt", [txHash]]));
  for (const [i, receipt] of receipts.entries()) {
    const txHash = txHashes[i];
    const expected = groups.get(txHash);
    const { blockHash, blockNumber, transactionIndex } = expected[0];
    requireThat(receipt.transactionHash === txHash && receipt.status === "0x1"
      && receipt.blockHash === blockHash && canonicalHashes.get(blockNumber) === blockHash
      && quantity(receipt.blockNumber) === BigInt(blockNumber)
      && quantity(receipt.transactionIndex) === BigInt(transactionIndex), "Receipt identity or status mismatch");
    equal(receipt.logs.filter((log) => log.address === ADDRESS).map(rawLog), expected, "Receipt V1 logs");
  }
  return receipts[txHashes.indexOf(DEPLOY_TX)];
}

async function deployment(rpc, receipt, first, inputs) {
  const { handoff, contract } = inputs;
  requireThat(first.transactionHash === DEPLOY_TX && first.blockNumber === DEPLOYMENT_BLOCK
    && first.event === "OwnershipTransferred" && first.args.previousOwner === zeroAddress,
    "Unexpected constructor ownership log");
  const initialOwner = first.args.newOwner;
  const tx = await rpc.one("eth_getTransactionByHash", DEPLOY_TX);
  requireThat(tx.hash === DEPLOY_TX && tx.blockHash === receipt.blockHash && tx.to === receipt.to
    && tx.from === receipt.from && quantity(tx.blockNumber) === BigInt(DEPLOYMENT_BLOCK)
    && tx.chainId === hex(CHAIN_ID), "Factory transaction identity mismatch");

  const factoryLogs = receipt.logs.filter((log) => log.address === tx.to && log.topics[0] === FACTORY_TOPIC);
  requireThat(factoryLogs.length === 1 && factoryLogs[0].topics.length === 2, "Missing factory deployment log");
  const [deployed] = exactDecode(abiParams("address[]"), factoryLogs[0].data);
  equal(lower(deployed), [ADDRESS], "Factory deployment address");
  const [factoryLog] = factoryLogs;
  const attestationLogs = receipt.logs.filter((log) => log.topics[0] === ATTESTATION_TOPIC
    && log.topics[1] === factoryLog.topics[1]);
  requireThat(attestationLogs.length === 1 && attestationLogs[0].topics[2] ===
    `${toHex("evm_contracts").padEnd(66, "0")}`, "Missing deployment attestation");
  const [attestation] = attestationLogs;
  const [commit, attestationHash, attestedAddresses] = exactDecode(
    abiParams("bytes20", "bytes32", "address[]", "uint256[]"), attestation.data);
  equal(commit, `0x${handoff.sourceCommit}`, "Attested source commit");
  equal(attestationHash, `0x${handoff.attestationHash}`, "Receipt attestation hash");
  equal(lower(attestedAddresses), [ADDRESS], "Attested contract address");

  // Verified offsets in this specific handoff factory transaction. The first
  // bytes[] element is initcode ending in one ABI-encoded constructor address.
  requireThat(tx.input.startsWith("0x99674075"), "Unexpected deployment selector");
  const payload = tx.input.slice(10);
  const word = (offset) => `0x${payload.slice(offset * 2, (offset + 32) * 2)}`;
  const length = Number(BigInt(word(288)));
  requireThat(BigInt(word(0)) === 32n && word(32) === factoryLog.topics[1]
    && BigInt(word(64)) === 192n && BigInt(word(224)) === 1n && BigInt(word(256)) === 32n
    && Number.isSafeInteger(length) && length > 32 && (320 + length) * 2 <= payload.length,
    "Unexpected factory initcode layout");
  const creationCodeHash = keccak256(`0x${payload.slice(640, (320 + length - 32) * 2)}`);
  equal(creationCodeHash, `0x${contract.creationCodeHash}`, "Handoff creation code");
  equal(word(320 + length - 32), encodeAbiParameters(abiParams("address"), [initialOwner]), "Constructor owner");
  return { blockNumber: DEPLOYMENT_BLOCK, blockHash: receipt.blockHash, transactionHash: DEPLOY_TX,
    receiptStatus: "success", factory: tx.to, attestationEmitter: attestation.address,
    factoryLogIndex: Number(quantity(factoryLog.logIndex)), attestationLogIndex: Number(quantity(attestation.logIndex)),
    sourceCommit: handoff.sourceCommit, attestationHash, creationCodeHash, initialOwner };
}

function contractReader(rpc, blockRef, abi) {
  return async (calls) => {
    const results = await rpc.batch(calls.map(([functionName, args]) => ["eth_call", [
      { to: ADDRESS, data: encodeFunctionData({ abi, functionName, args }) }, blockRef,
    ]]));
    return results.map((data, i) => {
      const [functionName] = calls[i];
      requireThat(isBytes(data) && data !== "0x", `Empty result for ${functionName}`);
      const entry = abi.find((item) => item.type === "function" && item.name === functionName);
      const outputs = entry.outputs.map(bytesOutputs);
      exactDecode(outputs, data);
      return lower(decodeFunctionResult({ data, functionName, abi: [{ ...entry, outputs }] }));
    });
  };
}

async function pages(call, name, count) {
  const calls = [];
  for (let start = 0; start < count; start += PAGE_SIZE) {
    calls.push([name, [BigInt(start), BigInt(Math.min(PAGE_SIZE, count - start))]]);
  }
  calls.push([name, [BigInt(count), 1n]]);
  const rows = await call(calls);
  rows.forEach((items, i) => {
    const expected = i === calls.length - 1 ? 0 : Number(calls[i][1][1]);
    requireThat(Array.isArray(items) && items.length === expected, `Incomplete ${name} page at ${calls[i][1][0]}`);
  });
  return rows.flat();
}

function configuration(state) {
  return {
    deadlineConfigured: state.deadline > 0n, deadlineUtc: state.deadline > 0n ? utc(state.deadline) : null,
    judgeConfigured: state.judge !== zeroAddress, sharesConfigured: state.winnerSharesBps.some((share) => share > 0),
    settlementWindowConfigured: state.settlementWindow > 0n,
    selectedFailureRule: state.failureRuleConfigured ? ["RefundBuyers", "KeepOpen (reserved)"][state.failureRule] : null,
    judgingPolicyConfigured: state.judgingPolicySha256 !== zeroHash,
    slotCommitmentConfigured: state.slotDataVersion > 0 && state.slotDataSha256 !== zeroHash,
    settlementEndUtc: state.settlementEnd > 0n && state.deadline > 0n && state.settlementWindow > 0n
      ? utc(state.settlementEnd) : null,
    frozen: state.launched, salesOpen: state.launched && state.deadline > state.timestamp,
    outcome: ["Pending", "Settled", "Refunding"][state.outcome],
  };
}

function recordLifecycles(logs, replayed) {
  const byEvent = {};
  for (const name of lifecycleEvents) {
    const matching = logs.filter((log) => log.event === name);
    byEvent[name] = { count: matching.length, transactions: [...new Set(matching.map((log) => log.transactionHash))] };
  }
  const referred = logs.filter((log) => log.event === "OrnamentBought" && log.args.referrer !== zeroAddress);
  return { byEvent, creditedReferralPurchases: replayed.referrals,
    creditedReferralTransactions: [...new Set(referred.map((log) => log.transactionHash))],
    purchaseAttachedWishes: replayed.attachedWishes, standaloneWishes: replayed.wishes.length - replayed.attachedWishes };
}

const lifecycleEvents = [
  "OwnershipTransferStarted", "OwnershipTransferred", "DeadlineSet", "JudgeSet", "WinnerSharesSet",
  "SettlementWindowSet", "FailureRuleSet", "JudgingPolicySet", "SlotDataSet", "Launched", "OrnamentBought",
  "WishSubmitted", "Settled", "RefundingStarted", "ShortfallDeclared", "RefundCredited", "Claimed",
];

export async function inventory(rpc, target, auditBlooms = false) {
  const inputs = readInputs();
  const chain = await rpc.one("eth_chainId");
  equal(quantity(chain), BigInt(CHAIN_ID), "RPC chain ID");
  const finalized = await blockAt(rpc, "finalized");
  const block = target === undefined ? finalized : await blockAt(rpc, hex(target), target);
  requireThat(block.number >= DEPLOYMENT_BLOCK && block.number <= finalized.number, "Target is outside finalized V1 history");
  const blockRef = { blockHash: block.hash, requireCanonical: true };
  const views = [...Object.keys(initialSetup).filter((key) => key !== "winnerSharesBps"), "owner", "pendingOwner",
    "feeBeneficiary", "settlementEnd", "refundsAvailable", "slotData", "treasury", "totalClaimable",
    "ornamentCount", "wishCount", "prices", "SLOT_COUNT", "MAX_WISH_BYTES", "MAX_DEADLINE_DELAY", "MAX_SETTLEMENT_WINDOW"];
  const call = contractReader(rpc, blockRef, inputs.abi);
  const values = await call(views.map((view) => [view]));
  const state = Object.fromEntries(views.map((name, i) => [name, values[i]]));
  state.winnerSharesBps = await call(Array.from({ length: 10 }, (_, i) => ["winnerSharesBps", [BigInt(i)]]));
  equal(state.slotData, [state.slotDataVersion, state.slotDataSha256], "Slot data getters");
  const [runtime, rawBalance] = await rpc.batch([
    ["eth_getCode", [ADDRESS, blockRef]], ["eth_getBalance", [ADDRESS, blockRef]],
  ]);
  requireThat(isBytes(runtime) && runtime !== "0x", "V1 runtime is empty");
  equal(state.SLOT_COUNT, inputs.slotData.count, "Slot count");
  const balance = quantity(rawBalance);
  const scan = await collectLogs(rpc, block.number);
  const bloomAudit = auditBlooms ? await auditLogs(rpc, block, scan.logs) : null;
  const receipt = await validateReceipts(rpc, scan.logs);
  const logs = decodeLogs(scan.logs, inputs.abi);
  const deployed = await deployment(rpc, receipt, logs[0], inputs);
  const deploymentRuntime = await rpc.one("eth_getCode", ADDRESS,
    { blockHash: deployed.blockHash, requireCanonical: true });
  equal(runtime, deploymentRuntime, "Runtime at deployment");
  equal(deployed.initialOwner, state.feeBeneficiary, "Immutable fee beneficiary");
  // Validate counts before issuing additional reads. Even an oversized bogus
  // count cannot drive pagination when the event history disagrees.
  const replayed = replay(logs, state.prices, state.feeBeneficiary, state.SLOT_COUNT);
  for (const [key, expected] of Object.entries(replayed.setup)) equal(state[key], expected, key);
  equal(state.ornamentCount, BigInt(replayed.ornaments.length), "Ornament count");
  equal(state.wishCount, BigInt(replayed.wishes.length), "Wish count");
  equal(state.treasury, replayed.treasury, "Treasury");
  equal(state.totalClaimable, replayed.totalClaimable, "Total claimable");

  const ornaments = await pages(call, "ornamentsPage", replayed.ornaments.length);
  const wishRows = await pages(call, "wishesPage", replayed.wishes.length);
  equal(ornaments, replayed.ornaments, "Paged ornaments and slot IDs");
  equal(wishRows, replayed.wishes, "Paged wishes");
  const slotIds = ornaments.map(({ slot }) => slot);
  const slotRows = await call(slotIds.map((slot) => ["ornaments", [slot]]));
  equal(slotRows, ornaments.map(({ owner, kind, color, slot, wish }) => [owner, kind, color, slot, wish]),
    "Direct occupied slots");
  const accounts = replayed.accounts;
  const getters = ["slotsOf", "hasWish", "claimable", "treasuryContribution"];
  const accountValues = await call(accounts.flatMap(({ address }) => getters.map((fn) => [fn, [address]])));
  equal(accountValues, accounts.flatMap(({ slots, hasWish, claimable, treasuryContribution }) =>
    [slots, hasWish, claimable, treasuryContribution]), "Per-account mappings");

  const liabilities = state.treasury + state.totalClaimable;
  const finance = { balance, liabilities, coversLiabilities: balance >= liabilities,
    surplus: balance >= liabilities ? balance - liabilities : 0n, deficit: balance < liabilities ? liabilities - balance : 0n };
  const config = configuration({ ...state, timestamp: block.timestamp });
  config.slotFileMatchesCommitment = config.slotCommitmentConfigured
    ? state.slotDataVersion === inputs.slotData.version && state.slotDataSha256 === `0x${inputs.filesSha256[SLOT_FILE]}`
    : null;
  const runtimeCode = { bytes: (runtime.length - 2) / 2, keccak256: keccak256(runtime) };
  const sections = {
    identity: { address: ADDRESS, chainId: CHAIN_ID, deployed, runtimeCode,
      canonicalAbiKeccak256: `0x${inputs.abiHash}`, filesSha256: inputs.filesSha256 },
    state: { raw: state, configuration: config, finance },
    records: { ornaments, slotIds, wishes: wishRows.map((row, id) => ({ id, ...row })),
      accounts: accounts.map((entry) => ({ ...entry,
        refundableNow: state.refundsAvailable ? entry.treasuryContribution : 0n })) },
    history: { lifecycle: recordLifecycles(logs, replayed), events: logs },
  };
  equal(await blockAt(rpc, hex(block.number), block.number), block, "Final canonical block recheck");
  const endFinalized = await blockAt(rpc, "finalized");
  requireThat(endFinalized.number >= block.number &&
    (endFinalized.number !== block.number || endFinalized.hash === block.hash), "Finality changed during collection");
  const evidence = {
    publicRpc: PUBLIC_RPC, address: `${EXPLORER}/address/${ADDRESS}`,
    block: `${EXPLORER}/block/${block.number}`,
    transactions: Object.fromEntries([...new Set(logs.map((log) => log.transactionHash))].map((tx) =>
      [tx, `${EXPLORER}/tx/${tx}`])),
    stateSelector: blockRef, finalCanonicalHash: block.hash,
    scan: { fromBlock: DEPLOYMENT_BLOCK, toBlock: block.number, maxRangeBlocks: LOG_SPAN, ranges: scan.ranges, bloomAudit },
    pageSize: PAGE_SIZE, ornamentPageLengths: pageLengths(ornaments.length), wishPageLengths: pageLengths(wishRows.length),
    occupiedSlotReads: slotIds.length, accountMappingReads: accountValues.length,
  };
  const payload = { schemaVersion: 1, block, evidence, ...sections };
  return canonical({ ...payload, digests: { sections: Object.fromEntries(Object.entries(sections)
    .map(([name, value]) => [name, digest(value)])), inventorySha256: digest(payload) } });
}

function pageLengths(count) {
  return [...Array.from({ length: Math.ceil(count / PAGE_SIZE) }, (_, i) => Math.min(PAGE_SIZE, count - i * PAGE_SIZE)), 0];
}
