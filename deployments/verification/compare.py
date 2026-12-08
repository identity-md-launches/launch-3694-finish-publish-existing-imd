#!/usr/bin/env python3
"""Rebuild the pinned V1 and compare to saved or fresh read-only Sepolia evidence."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import urllib.request

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
SOURCE = "src/ImdChristmasTree.sol"
NAME = "ImdChristmasTree"
ADDRESS = "0xfb0c33907d902e7cc49fad5ce36b2ebc95072d6f"
OWNER = "48e4e74fe1d0c14404ceb57b9fec5b21329c6ec9"
TX = "0x687c46cd08cccd75c41b62ad8fe30239e6c126189740c439eee1fec27dc28e1b"
DEPLOY_BLOCK = 12288185
DEPLOY_HASH = "0x060feef05f56690823e5481958975cb129b7d87bf0d1733e5af8edeb9ca1f15c"
FINAL_BLOCK = 12294011
FINAL_HASH = "0xeca1aa71083c857f0b963ac8093ccd9fefa4683554e345105e842e40487bee7f"
RPC = "https://ethereum-sepolia-rpc.publicnode.com"
COMMIT = "24fbec684328a125d429c4deaab18f66a049dbdc"
ABI_HASH = "0x7ac76394571a8564e821682a0bc65d562371b24b491bc5788d8ab7f42aa7fe02"
CREATION_HASH = "0x8b62764002a0ef69d1c307fbbecd38382245fc191330282164c9ec3398614fe2"


def require(condition, message):
    if not condition:
        raise SystemExit("FAIL: " + message)


def keccak(data):
    return subprocess.check_output(["cast", "keccak", "0x" + data.hex()], text=True).strip()


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()


def snapshot(name, index):
    entry = next(x for x in json.loads((HERE / name).read_text()) if x["id"] == index)
    require("error" not in entry and entry.get("result") is not None, name)
    return entry["result"]


def rpc(method, *params):
    req = urllib.request.Request(RPC, data=json.dumps({
        "jsonrpc": "2.0", "id": 1, "method": method, "params": params
    }).encode(), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as response:
        result = json.load(response)
    require("error" not in result and result.get("result") is not None, str(result))
    return result["result"]


def walk(node):
    if isinstance(node, dict):
        yield node
        for value in node.values():
            yield from walk(value)
    elif isinstance(node, list):
        for value in node:
            yield from walk(value)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--solc", default="solc", help="path to solc 0.8.30")
    parser.add_argument("--live", action="store_true", help="fetch RPC evidence again")
    args = parser.parse_args()
    version = subprocess.check_output([args.solc, "--version"], text=True).strip()
    require("Version: 0.8.30+commit.73712a01" in version, "wrong compiler")
    raw = (HERE / "standard-input.json").read_bytes()
    inp = json.loads(raw)
    source = (HERE / "ImdChristmasTree.sol").read_bytes()
    require(inp["sources"][SOURCE]["content"].encode() == source, "source/input mismatch")
    require(hashlib.sha256(source).hexdigest() == "8f9e853e5efc67e2e39f32dd5eb875c379ed6038dc05a98dfa5387ab739ba27e", "source digest")
    out = json.loads(subprocess.check_output([args.solc, "--standard-json"], input=raw))
    require(not any(e["severity"] == "error" for e in out.get("errors", [])), str(out.get("errors")))
    c = out["contracts"][SOURCE][NAME]
    # The handoff uses Foundry ABI array order, not solc's error-first order.
    rank = {"constructor": 0, "function": 1, "event": 2, "error": 3}
    abi = sorted(c["abi"], key=lambda x: (rank[x["type"]], x.get("name", "")))
    require(keccak(canonical(abi)) == ABI_HASH, "ABI hash")
    require(abi == json.loads((HERE / "abi.json").read_text()), "pinned ABI differs")
    handoff = json.loads((ROOT / "deployments/handoff.json").read_text())
    record = next(x for x in handoff["contracts"] if x["name"] == NAME)
    require(handoff["sourceCommit"] == COMMIT and handoff["chainId"] == 11155111 and
            record["address"].lower() == ADDRESS and record["txHash"] == TX and
            record["blockNumber"] == DEPLOY_BLOCK and "0x"+record["abiHash"] == ABI_HASH and
            "0x"+record["creationCodeHash"] == CREATION_HASH, "handoff identity")
    creation = bytes.fromhex(c["evm"]["bytecode"]["object"])
    require(keccak(creation) == CREATION_HASH, "creation hash")
    constructor = bytes.fromhex(OWNER.rjust(64, "0"))
    init = creation + constructor
    deployed = c["evm"]["deployedBytecode"]
    runtime_template = bytes.fromhex(deployed["object"])
    runtime = bytearray(runtime_template)
    refs = deployed["immutableReferences"]
    ast = out["sources"][SOURCE]["ast"]
    require(len(refs) == 1, "unexpected immutable count")
    for ref, offsets in refs.items():
        var = next(n for n in walk(ast) if n.get("id") == int(ref))
        require(var["name"] == "feeBeneficiary" and var["mutability"] == "immutable", "immutable identity")
        for offset in offsets:
            start, length = offset["start"], offset["length"]
            require(length == 32 and runtime[start:start+length] == bytes(32), "immutable placeholder")
            runtime[start:start+length] = constructor
    if args.live:
        chain = rpc("eth_chainId")
        receipt = rpc("eth_getTransactionReceipt", TX)
        tx = rpc("eth_getTransactionByHash", TX)
        finalized = rpc("eth_getBlockByNumber", "finalized", False)
        final = rpc("eth_getBlockByNumber", hex(FINAL_BLOCK), False)
        block = rpc("eth_getBlockByNumber", hex(DEPLOY_BLOCK), False)
        code = rpc("eth_getCode", ADDRESS, hex(FINAL_BLOCK))
        original_code = rpc("eth_getCode", ADDRESS, hex(DEPLOY_BLOCK))
        launched = rpc("eth_call", {"to": ADDRESS, "data": "0x8091f3bf"}, hex(FINAL_BLOCK))
    else:
        chain = snapshot("rpc-code.json", 1)
        receipt = snapshot("rpc-initial.json", 1)
        tx = snapshot("rpc-initial.json", 2)
        finalized = final = snapshot("rpc-initial.json", 3)
        block = snapshot("rpc-code.json", 2)
        code = snapshot("rpc-code.json", 3)
        original_code = snapshot("rpc-code.json", 4)
        launched = snapshot("rpc-sales.json", 1)
    require(int(chain, 16) == 11155111, "chain ID")
    require(int(finalized["number"], 16) >= FINAL_BLOCK and final["hash"] == FINAL_HASH and
            int(final["number"], 16) == FINAL_BLOCK, "finalized anchor")
    require(block["hash"] == DEPLOY_HASH and int(block["number"], 16) == DEPLOY_BLOCK and
            TX in block["transactions"], "deployment block inclusion")
    require(receipt["status"] == "0x1" and receipt["transactionHash"] == TX and
            receipt["blockHash"] == tx["blockHash"] == DEPLOY_HASH and
            int(receipt["blockNumber"], 16) == int(tx["blockNumber"], 16) == DEPLOY_BLOCK and
            tx["hash"] == TX and receipt["contractAddress"] is None and
            receipt["to"] == tx["to"] == "0x84cf2bc1dc2af577dba5d62e26f90d041ca38f7a",
            "factory receipt")
    # This transaction contains a length-prefixed bytes array element for init code.
    # Do not compare the complete outer factory calldata to the child init code.
    calldata = bytes.fromhex(tx["input"][2:])
    encoded = len(init).to_bytes(32, "big") + init
    require(calldata.count(encoded) == 1, "length-prefixed child init code in factory calldata")
    owner_topic = "0x"+constructor.hex()
    topic = keccak(b"OwnershipTransferred(address,address)")
    logs = [log for log in receipt["logs"] if log["address"].lower() == ADDRESS and
            log["topics"] == [topic, "0x"+"00"*32, owner_topic] and
            log["data"] == "0x" and log["removed"] is False and
            log["blockHash"] == DEPLOY_HASH and log["transactionHash"] == TX]
    require(len(logs) == 1, "constructor ownership event")
    require(bytes(runtime) == bytes.fromhex(code[2:]) == bytes.fromhex(original_code[2:]), "full runtime mismatch")
    require(int(launched, 16) == 0, "sales not closed at pinned block")
    # Explorer snapshots are registration evidence, not the source of the RPC comparison.
    def explorer_record(filename):
        body, status = (HERE / filename).read_text().rsplit("\nHTTP ", 1)
        require(status.strip() == "200", filename + " HTTP status")
        return json.loads(body)

    sourcify = explorer_record("sourcify-after.txt")
    blockscout = explorer_record("blockscout-after.txt")
    require(sourcify["match"] == sourcify["creationMatch"] == sourcify["runtimeMatch"] == "match"
            and sourcify["chainId"] == "11155111" and sourcify["address"].lower() == ADDRESS
            and sourcify["deployment"]["transactionHash"] == TX
            and sourcify["sources"][SOURCE]["content"].encode() == source
            and sourcify["creationBytecode"]["onchainBytecode"] == "0x"+init.hex()
            and sourcify["runtimeBytecode"]["onchainBytecode"] == "0x"+runtime.hex(),
            "saved Sourcify registration")
    require(blockscout["is_verified"] is True and blockscout["is_partially_verified"] is True
            and blockscout["source_code"].encode() == source
            and blockscout["creation_bytecode"] == "0x"+init.hex()
            and blockscout["deployed_bytecode"] == "0x"+runtime.hex()
            and blockscout["constructor_args"] == "0x"+constructor.hex(),
            "saved Blockscout registration")
    result = {
        "mode": "live RPC" if args.live else "saved live RPC evidence (offline replay)",
        "sourceCommit": COMMIT, "compiler": version,
        "standardInputSha256": hashlib.sha256(raw).hexdigest(),
        "abiCanonicalKeccak256": ABI_HASH, "creationKeccak256": CREATION_HASH,
        "creationBytes": len(creation), "constructorArgs": "0x"+constructor.hex(),
        "initCodeKeccak256": keccak(init), "runtimeTemplateKeccak256": keccak(runtime_template),
        "runtimeKeccak256": keccak(runtime), "runtimeBytes": len(runtime),
        "immutableReferences": refs, "chainId": 11155111, "address": ADDRESS,
        "deploymentTransaction": TX, "deploymentBlock": DEPLOY_BLOCK, "deploymentBlockHash": DEPLOY_HASH,
        "constructorLogIndex": int(logs[0]["logIndex"], 16),
        "factoryCalldataInitOffsetBytes": calldata.index(encoded)+32,
        "finalizedBlock": FINAL_BLOCK, "finalizedBlockHash": FINAL_HASH,
        "launchedAtAnchor": False,
        "savedExplorerEvidence": {"sourcify": "match (creation and runtime)",
                                  "blockscout": "verified, partial",
                                  "etherscan": "reported already verified by Sourcify; direct status unconfirmed"},
        "comparison": "PASS: byte-for-byte full runtime and init code"
    }
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
