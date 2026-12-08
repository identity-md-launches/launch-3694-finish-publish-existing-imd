#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { ADDRESS, CHAIN_ID, blockAt, inventory } from "./inventory.mjs";
import { digest, equal } from "./reconcile.mjs";
import { hex, readRpc, requireThat } from "./rpc.mjs";

const { values } = parseArgs({ options: {
  block: { type: "string" }, compare: { type: "string" }, "audit-blooms": { type: "boolean" }, help: { type: "boolean" },
} });

try {
  if (values.help) {
    console.log("Usage: SEPOLIA_RPC_URL=<url> node tools/sepolia-snapshot/snapshot.mjs [--block NUMBER] [--audit-blooms] [--compare INVENTORY.json]");
  } else {
    let block;
    if (values.block !== undefined) {
      requireThat(/^[1-9][0-9]*$/.test(values.block), "--block expects a positive decimal block number");
      block = Number(values.block);
      requireThat(Number.isSafeInteger(block), "--block exceeds the safe integer range");
    }
    const endpoint = process.env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com";
    const rpc = readRpc(endpoint);
    const next = await inventory(rpc, block, values["audit-blooms"]);
    if (values.compare) {
      const { digests, ...previous } = JSON.parse(readFileSync(values.compare, "utf8"));
      equal(previous.schemaVersion, next.schemaVersion, "Baseline schema version");
      equal(previous.identity.address, ADDRESS, "Baseline address");
      equal(previous.identity.chainId, CHAIN_ID, "Baseline chain");
      equal(digest(previous), digests.inventorySha256, "Baseline inventory digest");
      const sections = Object.keys(next.digests.sections);
      for (const section of sections) equal(digest(previous[section]), digests.sections[section], `Baseline ${section} digest`);
      const prefix = next.history.events.filter((log) => log.blockNumber <= previous.block.number);
      requireThat(Number.isSafeInteger(previous.block.number) && previous.block.number <= next.block.number,
        "Baseline is newer than the snapshot or has an invalid height");
      equal(await blockAt(rpc, hex(previous.block.number), previous.block.number), previous.block,
        "Baseline canonical block");
      const historyPrefixMatches = digest(prefix) === digest(previous.history.events);
      const changed = sections.filter((section) => next.digests.sections[section] !== digests.sections[section]);
      if (next.block.number === previous.block.number) {
        equal(next.block.hash, previous.block.hash, "Baseline block hash");
        equal(changed, [], "Same-block inventory sections");
        if (Boolean(previous.evidence.scan.bloomAudit) === Boolean(next.evidence.scan.bloomAudit)) {
          equal(next.digests.inventorySha256, digests.inventorySha256, "Same-block inventory");
        }
      }
      console.error(JSON.stringify({ baselineBlock: previous.block.number, snapshotBlock: next.block.number,
        changed, historyPrefixMatches, additionalEvents: historyPrefixMatches ? next.history.events.length - prefix.length : null }));
      requireThat(historyPrefixMatches, "Baseline event history is not a prefix of this snapshot");
    }
    process.stdout.write(JSON.stringify(next, null, 2) + "\n");
  }
} catch (error) {
  console.error(`Snapshot rejected: ${error.message}`);
  process.exitCode = 1;
}
