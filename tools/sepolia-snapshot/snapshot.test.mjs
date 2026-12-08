import assert from "node:assert/strict";
import { test } from "node:test";
import { zeroAddress } from "../../web/node_modules/viem/_esm/index.js";
import { ADDRESS, DEPLOYMENT_BLOCK, bloomContains, collectLogs } from "./inventory.mjs";
import { digest, replay } from "./reconcile.mjs";
import { unpackBatch } from "./rpc.mjs";

const owner = "0x48e4e74fe1d0c14404ceb57b9fec5b21329c6ec9";
const buyer = "0x4c18c393c9a4105f9da4da837f93e2032bbbd057";
const referredBuyer = "0x77d16041ccd36b6169314c188c2762fb80282fde";
const tx = `0x${"a".repeat(64)}`;
const event = (name, args = {}) => ({ event: name, args, transactionHash: tx });
const constructorEvent = event("OwnershipTransferred", { previousOwner: zeroAddress, newOwner: owner });
const launched = event("Launched");
const buy = (slot, address, referrer = zeroAddress, wish = "0x") =>
  event("OrnamentBought", { slot, buyer: address, kind: 1, color: 123, wish, referrer });
const wish = (wishId, author, bytes) => event("WishSubmitted", { wishId, author, wish: bytes });
const run = (logs) => replay([constructorEvent, launched, ...logs], [10_000n], owner, 10_000);

test("replays purchases, referral credit, byte-preserving wishes, refund and claim", () => {
  const snapshot = run([
    buy(0, buyer, zeroAddress, "0xff"), wish(0n, buyer, "0xff"), buy(9999, referredBuyer, buyer),
    event("RefundingStarted"), event("RefundCredited", { buyer, amount: 8500n }),
    event("Claimed", { account: buyer, amount: 11_000n }),
  ]);
  assert.equal(snapshot.treasury, 6000n);
  assert.equal(snapshot.totalClaimable, 3000n);
  assert.equal(snapshot.referrals, 1);
  assert.equal(snapshot.attachedWishes, 1);
  assert.deepEqual(snapshot.ornaments.map((row) => row.slot), [0, 9999]);
  assert.deepEqual(snapshot.wishes, [{ author: buyer, wish: "0xff" }]);
  assert.deepEqual(snapshot.accounts.find((entry) => entry.address === buyer), {
    address: buyer, slots: [0], hasWish: true, claimable: 0n, treasuryContribution: 0n,
  });
  assert.throws(() => run([buy(0, buyer, zeroAddress, "0xff")]), /Missing purchase-attached wish/);
  assert.throws(() => run([buy(0, buyer), buy(0, referredBuyer)]), /Invalid purchase/);
});

test("replays settlement rounding and retains historical contribution separately", () => {
  const entries = Array.from({ length: 10 }, (_, i) =>
    wish(BigInt(i), `0x${(i + 1).toString(16).padStart(40, "0")}`, "0x01"));
  const snapshot = replay([
    constructorEvent, event("WinnerSharesSet", { shares: [3333, 6667, ...Array(8).fill(0)] }),
    launched, buy(0, buyer), ...entries,
    event("Settled", { wishIds: entries.map((entry) => entry.args.wishId), amount: 8500n }),
  ], [10_000n], owner, 10_000);
  assert.equal(snapshot.treasury, 0n);
  assert.equal(snapshot.totalClaimable, 10_000n);
  assert.equal(snapshot.accounts[0].claimable, 2833n);
  assert.equal(snapshot.accounts[1].claimable, 5667n);
  assert.equal(snapshot.accounts.find((entry) => entry.address === buyer).treasuryContribution, 8500n);
});

test("distinguishes default failure rule enum from an explicit owner selection", () => {
  assert.equal(replay([constructorEvent], [], owner, 10_000).setup.failureRuleConfigured, false);
  assert.equal(replay([constructorEvent, event("FailureRuleSet", { rule: 0 })], [], owner, 10_000)
    .setup.failureRuleConfigured, true);
});

test("successful empty ranges cover every block and a failed page refuses collection", async () => {
  const empty = { one: async (method, filter) => {
    assert.equal(method, "eth_getLogs");
    assert.equal(filter.address, ADDRESS);
    return [];
  } };
  const end = DEPLOYMENT_BLOCK + 1000;
  const { ranges } = await collectLogs(empty, end);
  assert.deepEqual(ranges, [
    { fromBlock: DEPLOYMENT_BLOCK, toBlock: end - 1, logCount: 0, logsSha256: digest([]) },
    { fromBlock: end, toBlock: end, logCount: 0, logsSha256: digest([]) },
  ]);
  let page = 0;
  await assert.rejects(collectLogs({ one: async () => ++page === 1 ? [] : null }, end), /Invalid log page/);
  await assert.rejects(collectLogs({ one: async () => Array(1000).fill(null) }, DEPLOYMENT_BLOCK),
    /Single block reached log safety cap/);
});

test("reorders RPC replies by ID and rejects missing, duplicate, null and errored replies", () => {
  const requests = [{ id: 1, method: "eth_getBalance" }, { id: 2, method: "eth_getLogs" }];
  const first = { jsonrpc: "2.0", id: 1, result: "0x0" };
  const second = { jsonrpc: "2.0", id: 2, result: [] };
  assert.deepEqual(unpackBatch(requests, [second, first]), ["0x0", []]);
  assert.throws(() => unpackBatch(requests, [first]), /Incomplete/);
  assert.throws(() => unpackBatch(requests, [first, first]), /Duplicate/);
  assert.throws(() => unpackBatch(requests, [first, { ...second, result: null }]), /returned null/);
  assert.throws(() => unpackBatch(requests, [first, { ...second, error: { code: -32000 } }]), /-32000/);
});

test("recognizes empty and full header blooms and rejects malformed blooms", () => {
  assert.equal(bloomContains(`0x${"00".repeat(256)}`, ADDRESS), false);
  assert.equal(bloomContains(`0x${"ff".repeat(256)}`, ADDRESS), true);
  assert.throws(() => bloomContains("0x", ADDRESS), /Invalid header log bloom/);
});
