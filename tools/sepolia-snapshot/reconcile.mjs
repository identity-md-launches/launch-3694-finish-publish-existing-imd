import { createHash } from "node:crypto";
import { zeroAddress, zeroHash } from "../../web/node_modules/viem/_esm/index.js";
import { requireThat } from "./rpc.mjs";

export function canonical(value) {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  }
  return value;
}

export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
export const digest = (value) => sha256(JSON.stringify(canonical(value)));
export function equal(actual, expected, label) {
  requireThat(digest(actual) === digest(expected), `${label} mismatch`);
}

export const initialSetup = {
  deadline: 0n, judge: zeroAddress, winnerSharesBps: Array(10).fill(0),
  settlementWindow: 0n, failureRule: 0, failureRuleConfigured: false,
  judgingPolicySha256: zeroHash, judgingPolicyURI: "0x", slotDataVersion: 0,
  slotDataSha256: zeroHash, launched: false, outcome: 0,
};

export function replay(logs, prices, feeBeneficiary, slotCount) {
  const setup = { ...initialSetup, owner: zeroAddress, pendingOwner: zeroAddress };
  const ornaments = [];
  const wishes = [];
  const occupied = new Set();
  const accounts = new Map();
  let treasury = 0n;
  let attachedWishes = 0;
  let referrals = 0;
  const account = (address) => {
    if (!accounts.has(address)) {
      accounts.set(address, { address, slots: [], hasWish: false, claimable: 0n, treasuryContribution: 0n });
    }
    return accounts.get(address);
  };
  requireThat(logs[0]?.event === "OwnershipTransferred", "Missing constructor ownership event");
  for (const [index, { event, args }] of logs.entries()) {
    switch (event) {
      case "OwnershipTransferStarted":
        equal(args.owner, setup.owner, "Nominating owner");
        setup.pendingOwner = args.pendingOwner;
        break;
      case "OwnershipTransferred":
        equal(args.previousOwner, setup.owner, "Previous owner");
        equal(args.newOwner, index === 0 ? feeBeneficiary : setup.pendingOwner, "New owner");
        setup.owner = args.newOwner;
        setup.pendingOwner = zeroAddress;
        break;
      case "DeadlineSet": setup.deadline = args.deadline; break;
      case "JudgeSet": setup.judge = args.judge; break;
      case "WinnerSharesSet": setup.winnerSharesBps = args.shares; break;
      case "SettlementWindowSet": setup.settlementWindow = args.window; break;
      case "FailureRuleSet": setup.failureRule = args.rule; setup.failureRuleConfigured = true; break;
      case "JudgingPolicySet": setup.judgingPolicySha256 = args.digest; setup.judgingPolicyURI = args.uri; break;
      case "SlotDataSet": setup.slotDataVersion = args.version; setup.slotDataSha256 = args.digest; break;
      case "Launched": requireThat(!setup.launched, "Duplicate launch"); setup.launched = true; break;
      case "OrnamentBought": {
        const { slot, buyer, kind, color, wish, referrer } = args;
        const price = prices[kind - 1];
        requireThat(setup.launched && slot < slotCount && !occupied.has(slot) && price > 0n, "Invalid purchase event");
        const buyerState = account(buyer);
        const referred = referrer !== zeroAddress;
        if (referred) {
          requireThat(referrer !== buyer && account(referrer).slots.length > 0, "Invalid credited referrer");
          account(referrer).claimable += price * 25n / 100n;
          referrals++;
        }
        account(feeBeneficiary).claimable += price * 15n / 100n;
        const gift = price * (referred ? 60n : 85n) / 100n;
        treasury += gift;
        buyerState.treasuryContribution += gift;
        if (wish !== "0x" && !buyerState.hasWish) {
          const next = logs[index + 1];
          requireThat(next?.event === "WishSubmitted" && next.transactionHash === logs[index].transactionHash,
            "Missing purchase-attached wish");
          equal(next.args, { wishId: BigInt(wishes.length), author: buyer, wish }, "Purchase-attached wish");
          attachedWishes++;
        }
        ornaments.push({ slot, owner: buyer, kind, color, wish });
        occupied.add(slot);
        buyerState.slots.push(slot);
        break;
      }
      case "WishSubmitted": {
        const { wishId, author, wish } = args;
        const authorState = account(author);
        requireThat(setup.launched && !authorState.hasWish && wish !== "0x", "Invalid wish event");
        equal(wishId, BigInt(wishes.length), "Wish ID");
        authorState.hasWish = true;
        wishes.push({ author, wish });
        break;
      }
      case "ShortfallDeclared": equal(args.judge, setup.judge, "Shortfall judge"); break;
      case "RefundingStarted":
        requireThat(setup.outcome === 0 && setup.launched, "Invalid refund transition");
        setup.outcome = 2;
        break;
      case "RefundCredited": {
        const buyer = account(args.buyer);
        requireThat(setup.outcome === 2 && args.amount > 0n, "Invalid refund credit");
        equal(args.amount, buyer.treasuryContribution, "Refund amount");
        buyer.treasuryContribution = 0n;
        treasury -= args.amount;
        buyer.claimable += args.amount;
        break;
      }
      case "Settled": {
        requireThat(setup.outcome === 0 && setup.launched && new Set(args.wishIds).size === 10, "Invalid settlement");
        equal(args.amount, treasury, "Settlement amount");
        const lastPositive = setup.winnerSharesBps.findLastIndex((share) => share > 0);
        let remaining = treasury;
        for (const [i, id] of args.wishIds.entries()) {
          const winner = wishes[Number(id)];
          requireThat(winner, "Unknown winning wish");
          const payout = i === lastPositive ? remaining : treasury * BigInt(setup.winnerSharesBps[i]) / 10_000n;
          remaining -= payout;
          account(winner.author).claimable += payout;
        }
        equal(remaining, 0n, "Settlement remainder");
        treasury = 0n;
        setup.outcome = 1;
        break;
      }
      case "Claimed": {
        const claimant = account(args.account);
        requireThat(args.amount > 0n, "Zero claim event");
        equal(args.amount, claimant.claimable, "Claim amount");
        claimant.claimable = 0n;
        break;
      }
      default: throw new Error(`Unhandled event ${event}`);
    }
  }
  const sortedAccounts = [...accounts.values()].sort((a, b) => a.address.localeCompare(b.address, "en"));
  const totalClaimable = sortedAccounts.reduce((sum, entry) => sum + entry.claimable, 0n);
  return { setup, ornaments, wishes, accounts: sortedAccounts, treasury, totalClaimable, referrals, attachedWishes };
}
