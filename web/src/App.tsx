import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAccount, useWalletClient } from "wagmi";
import { parseEther, type Address, type PublicClient } from "viem";
import { KINDS, MODEL_CREDIT, MODEL_LOD_URLS, NOTICES_URL, REFRESH_MS, SLOT_FILE_URL, type Runtime } from "./config";
import { BlockChangedError, makePublicClient, readAccount, readTree, readWishes, sendTx, switchToChain, watchTx, type AccountState, type Eip1193, type Ornament, type TreeState, type TxPhase, type TxRequest, type WatchedTx } from "./chain";
import { colorToHex, explainError, formatDuration, formatEth, formatUtc, hexToColor, sha256Hex, short, utf8Bytes, validAddress, ZERO, ZERO32 } from "./lib";
import { TreeScene, type ViewName } from "./scene/TreeScene";
import { fixtureOrnaments, loadSlots, parseSlot, type LoadedSlots } from "./scene/slots";
import { canDispatch, RELEASE_CLOSED, RELEASE_CLOSED_BUY_NOTE, RELEASE_CLOSED_NOTE, refundAmounts } from "./release";
import { ConnectSheet } from "./wallet/ConnectSheet";

type Tab = "hang" | "find" | "wish" | "account" | "rules" | "setup" | "export";
const PENDING_KEY = "imd-tree-pending-tx";
/** ?fixture=0|100|10000 (or the older #fixture=): an isolated, labelled synthetic view. No chain reads, no wallet, no writes. */
export const fixtureCount = (() => {
  const v = new URLSearchParams(location.search).get("fixture") ?? /fixture=(\d+)/.exec(location.hash)?.[1];
  return v != null && /^\d+$/.test(v) ? Math.min(10000, Number(v)) : null;
})();
const FIXTURE = fixtureCount != null;

/** The synthetic state a fixture view shows. Every value is labelled synthetic on the page. */
function fixtureTree(n: number): TreeState {
  return {
    blockNumber: 0n, blockHash: ZERO32, blockTime: 0n, owner: ZERO, pendingOwner: ZERO, feeBeneficiary: ZERO, judge: ZERO,
    launched: false, deadline: 0n, settlementWindow: 0n, settlementEnd: 0n, failureRule: 0, failureRuleConfigured: false,
    judgingPolicySha256: ZERO32, judgingPolicyURI: "", slotDataVersion: 0, slotDataSha256: ZERO32, outcome: 0, refundsAvailable: false,
    treasury: 0n, totalClaimable: 0n, balance: 0n, prices: KINDS.map((k) => parseEther(k.eth)), ornamentCount: BigInt(n), wishCount: 0n,
    shares: Array(10).fill(0), ornaments: fixtureOrnaments(n),
  };
}
const VIEWS: [ViewName, string][] = [["front", "Front"], ["side", "Side"], ["rear", "Rear"], ["close", "Close"]];

export function App({ rt }: { rt: Runtime }) {
  const client = useMemo<PublicClient>(() => makePublicClient(rt), [rt]);
  const { address, isConnected, chainId, connector } = useAccount();
  const { data: wallet } = useWalletClient();
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<TreeScene | null>(null);
  const [slots, setSlots] = useState<LoadedSlots | null>(null);
  const [tree, setTree] = useState<TreeState | null>(null);
  const [accountRead, setAccountRead] = useState<{ scope: string; tree: TreeState; data: AccountState } | null>(null);
  const accountScope = isConnected && address ? `${chainId}:${address.toLowerCase()}` : "";
  const readScope = useRef(accountScope);
  readScope.current = accountScope;
  const readSequence = useRef(0);
  const acct = accountRead?.scope === accountScope && accountRead.tree === tree ? accountRead.data : null;
  const [readError, setReadError] = useState<string | null>(null);
  const [sceneMsg, setSceneMsg] = useState("Loading the tree…");
  const [tab, setTab] = useState<Tab>("hang");
  const [selected, setSelected] = useState<number | null>(null);
  /** Slots under an ambiguous tap, nearest first; the visitor picks one. */
  const [choices, setChoices] = useState<number[] | null>(null);
  const [tx, setTx] = useState<TxPhase | null>(null);
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [rendered, setRendered] = useState<number | null>(null);
  const [view, setView] = useState<ViewName>("front");

  const wrongChain = !FIXTURE && isConnected && chainId !== rt.chain.id;
  // fixture views never write: no wallet is ever "ready" there
  const ready = !FIXTURE && isConnected && !wrongChain && !!wallet?.account && !!address
    && wallet.account.address.toLowerCase() === address.toLowerCase() && wallet.chain?.id === rt.chain.id;
  const signingScope = useRef("");
  signingScope.current = ready ? accountScope : "";

  // ---------- scene first, then chain data ----------
  useEffect(() => {
    if (!canvas.current) return;
    let s: TreeScene;
    try { s = new TreeScene(canvas.current); } catch { setSceneMsg("This browser could not start WebGL. The controls still work."); return; }
    scene.current = s;
    let active = true;
    const diagnostics = s.diagnostics();
    Object.defineProperty(window, "__tree", { value: diagnostics, configurable: true });
    s.onPick = (slot) => { setChoices(null); setSelected(slot); };
    s.onAmbiguous = (list) => setChoices(list);
    s.onRendered = (n) => setRendered(n);
    const vis = () => s.setRunning(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", vis);
    vis();
    Promise.all([s.loadTree(MODEL_LOD_URLS), loadSlots(SLOT_FILE_URL)])
      .then(([, ls]) => {
        if (!active) return;
        s.setSlots(ls.file); setSlots(ls); setSceneMsg("");
        if (fixtureCount != null) s.setOrnaments(fixtureOrnaments(fixtureCount));
      })
      .catch((e) => { if (active) setSceneMsg(`The tree did not load: ${explainError(e)}`); });
    return () => {
      active = false;
      scene.current = null;
      Reflect.deleteProperty(window, "__tree");
      document.removeEventListener("visibilitychange", vis);
      s.dispose();
    };
  }, []);

  const refresh = useCallback(async () => {
    if (FIXTURE) { setTree(fixtureTree(fixtureCount!)); return; }
    if (readScope.current !== accountScope) return;
    const seq = ++readSequence.current;
    const current = () => seq === readSequence.current && readScope.current === accountScope;
    try {
      const t = await readTree(client, rt);
      if (!current()) return;
      setTree(t); setReadError(null);
      if (address && accountScope) {
        const data = await readAccount(client, rt, address, t.blockNumber);
        if (current()) setAccountRead({ scope: accountScope, tree: t, data });
      }
    } catch (e) { if (current()) setReadError(explainError(e)); }
  }, [client, rt, address, accountScope]);

  const refreshLatest = useRef(refresh);
  refreshLatest.current = refresh;
  useEffect(() => {
    refresh();
    const id = setInterval(refresh, REFRESH_MS);
    return () => { clearInterval(id); readSequence.current++; };
  }, [refresh]);

  // tell the scene which part of the canvas the header and the panel leave visible
  useEffect(() => {
    const top = document.querySelector<HTMLElement>(".top"), panel = document.querySelector<HTMLElement>(".panel");
    // overlays drawn across the top of a narrow screen (view buttons, fixture banner) count as header
    const overlays = [...document.querySelectorAll<HTMLElement>(".views, .fixture")];
    const update = () => {
      const p = panel?.getBoundingClientRect();
      const narrow = innerWidth <= 760;
      const headerBottom = Math.max(top?.getBoundingClientRect().bottom ?? 0, ...overlays.map((o) => (narrow || o.classList.contains("fixture") ? o.getBoundingClientRect().bottom + 4 : 0)));
      scene.current?.setObstructions(headerBottom, p ? { left: p.left, top: p.top, width: p.width } : null);
    };
    const ro = new ResizeObserver(update);
    for (const el of [top, panel, ...overlays]) if (el) ro.observe(el);
    addEventListener("resize", update); update();
    return () => { ro.disconnect(); removeEventListener("resize", update); };
  }, []);
  useEffect(() => { if (slots && tree && fixtureCount == null) scene.current?.setOrnaments(tree.ornaments); }, [slots, tree]);

  // resume a transaction that was pending when the page was closed
  const txLock = useRef(false);
  const track = useCallback((fn: string) => (p: TxPhase) => {
    setTx(p);
    if (p.phase === "pending") localStorage.setItem(PENDING_KEY, JSON.stringify({ hash: p.hash, label: p.label, functionName: fn }));
    if (p.phase === "replaced") localStorage.setItem(PENDING_KEY, JSON.stringify({ hash: p.hash, label: p.label, functionName: fn, reason: p.reason }));
    if (p.phase === "done" || p.phase === "reverted" || p.phase === "cancelled") {
      txLock.current = false;
      localStorage.removeItem(PENDING_KEY);
    }
  }, []);
  useEffect(() => {
    if (FIXTURE) return;
    let saved: WatchedTx;
    try {
      const raw = localStorage.getItem(PENDING_KEY);
      if (!raw) return;
      saved = JSON.parse(raw);
      if (!/^0x[0-9a-f]{64}$/i.test(saved.hash) || typeof saved.label !== "string") throw new Error("Invalid saved transaction");
    } catch {
      localStorage.removeItem(PENDING_KEY);
      return;
    }
    let active = true;
    txLock.current = true;
    const { hash, label, reason } = saved;
    setTx(reason ? { phase: "replaced", hash, label, reason } : { phase: "pending", hash, label });
    watchTx(client, rt, saved, (phase) => { if (active) track(saved.functionName)(phase); })
      .then(() => { if (active) return refreshLatest.current(); })
      .catch((e) => {
        if (active) setTx({ phase: "error", label, message: `Receipt unavailable. Reload to resume tracking. ${explainError(e)}` });
      });
    return () => { active = false; };
  }, [client, rt, track]);

  const bySlot = useMemo(() => new Map((tree?.ornaments ?? []).map((o) => [o.slot, o])), [tree]);
  const busy = txLock.current || (tx != null && ["simulating", "signing", "pending", "replaced"].includes(tx.phase));

  const run = async (req: TxRequest) => {
    if (!canDispatch(req.functionName, FIXTURE) || !wallet || !ready || txLock.current) return;
    txLock.current = true;
    let submitted = false;
    try {
      await sendTx(client, wallet, rt, req, (phase) => {
        if (phase.phase === "pending") submitted = true;
        track(req.functionName)(phase);
      }, () => signingScope.current === accountScope);
      await refreshLatest.current();
    } catch (e) {
      setTx({ phase: "error", label: req.label, message: submitted
        ? `Receipt unavailable. Reload to resume tracking. ${explainError(e)}`
        : explainError(e) });
    } finally {
      if (!submitted) txLock.current = false;
    }
  };

  const doSwitch = async () => {
    setSwitching(true); setSwitchError(null);
    try { await switchToChain((await connector!.getProvider()) as Eip1193, rt); } catch (e) { setSwitchError(explainError(e)); }
    setSwitching(false);
  };

  const slotVerified = !!tree && !!slots && tree.slotDataVersion === slots.file.version && tree.slotDataSha256 === `0x${slots.sha256}`;
  const isOwner = !!address && !!tree && address.toLowerCase() === tree.owner.toLowerCase();
  const isPending = !!address && !!tree && address.toLowerCase() === tree.pendingOwner.toLowerCase();
  const isJudge = !!address && !!tree && tree.judge !== ZERO && address.toLowerCase() === tree.judge.toLowerCase();
  const sel = selected != null ? bySlot.get(selected) : undefined;

  const go = (slot: number) => { setSelected(slot); scene.current?.focusSlot(slot); };
  useEffect(() => { scene.current?.focusSlot(selected, false); }, [selected]);

  const tabs: [Tab, string][] = FIXTURE ? [["hang", "Hang"], ["find", "Find"], ["wish", "Wish"], ["account", "Account"], ["rules", "Rules"]]
    : [["hang", "Hang"], ["find", "Find"], ["wish", "Wish"], ["account", "Account"], ["rules", "Rules"], ...((isOwner || isPending || isJudge) ? [["setup", isJudge ? "Judge" : "Owner"]] as [Tab, string][] : []), ["export", "Export"]];
  const pickView = (v: ViewName, animate = true) => { setView(v); setSelected(null); scene.current?.setView(v, animate); };

  return (
    <div className="app">
      <canvas ref={canvas} className="stage" aria-label="3D Christmas tree. Drag to orbit, scroll or pinch to zoom, tap an ornament to see it." />
      <header className="top">
        <div className="brand">
          <img src="./favicon.svg" width={28} height={28} alt="" />
          <h1>IMD Christmas Tree</h1>
        </div>
        {FIXTURE ? <span className="pill fixture-pill">Fixture view</span> : <ConnectSheet wrongChain={wrongChain} chainName={rt.chain.name} onSwitch={doSwitch} switching={switching} />}
      </header>
      <div className="views" role="group" aria-label="Camera view">
        {VIEWS.map(([id, label]) => <button key={id} className={view === id ? "view on" : "view"} aria-pressed={view === id} onClick={() => pickView(id)}>{label}</button>)}
        <button className="view" onClick={() => pickView("front", false)}>Reset view</button>
      </div>
      {switchError && <p className="toast" role="alert">{switchError}</p>}
      {FIXTURE && <p className="fixture" role="status" data-testid="fixture-banner">Fixture: {fixtureCount!.toLocaleString("en-US")} synthetic ornaments. Writes are off. Rendered: <span className="num" data-testid="rendered-count">{rendered == null ? "…" : rendered.toLocaleString("en-US")}</span></p>}
      {sceneMsg && <p className="scene-msg" role="status">{sceneMsg}</p>}

      <main className="panel">
        <p className="status">
          <strong className="num">{tree ? Number(tree.ornamentCount).toLocaleString("en-US") : "…"}</strong> of 10,000 ornaments hung
          <span className="pill">{FIXTURE ? "Writes off" : "Sales closed"}</span>
        </p>
        <p className="hint rendered">On the tree now: <span className="num" data-testid="rendered">{rendered == null ? "loading" : `${rendered.toLocaleString("en-US")} ornaments rendered`}</span>{FIXTURE ? " (synthetic)" : ""}</p>
        {readError && <p className="note err" role="alert">Chain read failed: {readError} <button className="link" onClick={refresh}>Retry</button></p>}
        <nav className="tabs" aria-label="Sections">
          {tabs.map(([id, label]) => <button key={id} className={tab === id ? "tab on" : "tab"} aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>{label}</button>)}
        </nav>

        {choices && <section className="card" aria-label="Choose an ornament" data-testid="pick-choices">
          <div className="row-between"><h2>Which ornament?</h2><button className="x" aria-label="Close the ornament choices" onClick={() => setChoices(null)}>×</button></div>
          <p className="note">Your tap touched {choices.length} ornaments. Choose one.</p>
          <div className="choices">{choices.map((slot) => {
            const o = bySlot.get(slot);
            return <button key={slot} className="btn" onClick={() => { setChoices(null); go(slot); }}>
              {o && <span className="swatch" style={{ background: colorToHex(o.color) }} />}Slot {slot}{o ? ` · ${KINDS[o.kind - 1]?.name ?? o.kind}` : " · empty"}
            </button>;
          })}</div>
        </section>}
        {sel && <SelectedCard o={sel} rt={rt} onClose={() => setSelected(null)} />}
        {tx && <TxStatus tx={tx} rt={rt} onClose={() => setTx(null)} busy={busy} />}

        {tab === "hang" && <HangForm rt={rt} tree={tree} slots={slots} ready={ready} isConnected={isConnected} wrongChain={wrongChain} slotVerified={slotVerified}
          selected={selected} setSelected={go} clearSelected={() => setSelected(null)} bySlot={bySlot} busy={busy} address={address} client={client} scene={scene} run={run} />}
        {tab === "find" && <FindPanel tree={tree} acct={acct} isConnected={isConnected} go={go} />}
        {tab === "wish" && <WishPanel tree={tree} acct={acct} ready={ready} busy={busy} run={run} />}
        {tab === "account" && <AccountPanel tree={tree} acct={acct} ready={ready} isConnected={!FIXTURE && isConnected} busy={busy} run={run} />}
        {tab === "rules" && (FIXTURE ? <section><h2>Rules and configuration</h2><p className="note">Fixture view: the contract is not read here. Open the site without <span className="mono">?fixture</span> to see the live terms.</p></section> : <RulesPanel rt={rt} tree={tree} slots={slots} slotVerified={slotVerified} />)}
        {tab === "setup" && tree && <SetupPanel tree={tree} ready={ready} busy={busy} run={run} isOwner={isOwner} isPending={isPending} isJudge={isJudge} />}
        {tab === "export" && <ExportPanel rt={rt} client={client} tree={tree} />}

        <footer className="foot">
          {tree && !FIXTURE && <p>Confirmed state at block <a href={`${rt.explorer}/block/${tree.blockNumber}`} target="_blank" rel="noreferrer">{tree.blockNumber.toString()}</a> on {rt.chain.name}. Contract <a className="mono" href={`${rt.explorer}/address/${rt.address}`} target="_blank" rel="noreferrer">{short(rt.address)}</a>.</p>}
          <p>Tree: <a href={MODEL_CREDIT.url} target="_blank" rel="noreferrer">{MODEL_CREDIT.title} by {MODEL_CREDIT.author}</a>, <a href={MODEL_CREDIT.licenseUrl} target="_blank" rel="noreferrer">{MODEL_CREDIT.license}</a>. Modified: compressed, textures re-encoded to WebP, simplified for distance, recoloured, ornaments added. Courtyard and frogs are original. <a href={NOTICES_URL}>Asset and software notices</a>. Testnet ETH only; no guaranteed returns.</p>
        </footer>
      </main>
    </div>
  );
}

function SelectedCard({ o, rt, onClose }: { o: Ornament; rt: Runtime; onClose: () => void }) {
  return (
    <section className="card" aria-label={`Ornament in slot ${o.slot}`}>
      <div className="row-between"><h2>Slot {o.slot}</h2><button className="x" aria-label="Close ornament details" onClick={onClose}>×</button></div>
      <dl className="facts">
        <dt>Type</dt><dd>{KINDS[o.kind - 1]?.name ?? o.kind}</dd>
        <dt>Color</dt><dd><span className="swatch" style={{ background: colorToHex(o.color) }} /> {colorToHex(o.color)}</dd>
        <dt>Owner</dt><dd>{FIXTURE ? "Synthetic fixture" : <a className="mono" href={`${rt.explorer}/address/${o.owner}`} target="_blank" rel="noreferrer">{short(o.owner)}</a>}</dd>
      </dl>
      {/* plain text only: React escapes it */}
      <p className="wish">{o.wish ? o.wish : "No wish on this ornament."}</p>
    </section>
  );
}

function TxStatus({ tx, rt, onClose, busy }: { tx: TxPhase; rt: Runtime; onClose: () => void; busy: boolean }) {
  const link = "hash" in tx ? <a href={`${rt.explorer}/tx/${tx.hash}`} target="_blank" rel="noreferrer">View transaction</a> : null;
  let body: React.ReactNode;
  switch (tx.phase) {
    case "simulating": body = "Checking the transaction against current chain state…"; break;
    case "signing": body = "Confirm in your wallet."; break;
    case "pending": body = <>Waiting for the receipt. {link}</>; break;
    case "replaced": body = tx.reason === "repriced"
      ? <>Your wallet sped up the transaction. Waiting for its receipt. {link}</>
      : <>Your wallet {tx.reason === "cancelled" ? "cancelled" : "replaced"} the transaction. Waiting for that to confirm. {link}</>; break;
    case "cancelled": body = <>{tx.message} Confirmed in block {tx.block.toString()}. <a href={`${rt.explorer}/tx/${tx.hash}`} target="_blank" rel="noreferrer">View the {tx.message.includes("cancelled") ? "cancellation" : "replacement"}</a></>; break;
    case "done": body = <><ul>{tx.summary.map((s, i) => <li key={i}>{s}</li>)}</ul>Confirmed in block {tx.block.toString()}. {link}</>; break;
    case "reverted": body = <>The transaction reverted in block {tx.block.toString()}. Nothing changed. {link}</>; break;
    case "error": body = tx.message; break;
  }
  return (
    <section className={`card tx ${tx.phase}`} role="status" aria-live="polite">
      <div className="row-between"><h2>{tx.label}</h2>{!busy && <button className="x" aria-label="Dismiss" onClick={onClose}>×</button>}</div>
      <div>{body}</div>
    </section>
  );
}

function reasonFor(conds: [boolean, string][]) { return conds.find(([bad]) => bad)?.[1] ?? null; }

function HangForm(p: {
  rt: Runtime; tree: TreeState | null; slots: LoadedSlots | null; ready: boolean; isConnected: boolean; wrongChain: boolean; slotVerified: boolean;
  selected: number | null; setSelected: (n: number) => void; clearSelected: () => void; bySlot: Map<number, Ornament>; busy: boolean; address?: Address; client: PublicClient;
  scene: React.MutableRefObject<TreeScene | null>; run: (r: TxRequest) => Promise<void>;
}) {
  const [kind, setKind] = useState(1);
  const [color, setColor] = useState("#c8102e");
  const [wish, setWish] = useState("");
  const [ref, setRef] = useState(() => new URLSearchParams(location.search).get("ref") ?? "");
  const [picking, setPicking] = useState(false);
  const [slotText, setSlotText] = useState("");
  const slot = p.selected;
  const typed = parseSlot(slotText);
  const slotBad = slotText.trim() !== "" && typed == null;
  const bytes = utf8Bytes(wish);
  const price = p.tree?.prices[kind - 1];
  const taken = slot != null && p.bySlot.has(slot);
  const refBad = ref !== "" && !validAddress(ref);

  useEffect(() => {
    const scene = p.scene.current;
    scene?.setPickEmpty(picking);
    return () => scene?.setPickEmpty(false);
  }, [picking]);
  useEffect(() => {
    const scene = p.scene.current;
    scene?.setPreview(slot != null && !taken ? slot : null, kind, hexToColor(color));
    return () => scene?.setPreview(null, kind, 0);
  }, [slot, kind, color, taken, p.slots]);
  // the visible field and the selection always agree: a pick fills the field, clearing the pick clears a valid field
  useEffect(() => { if (slot != null) setSlotText(String(slot)); else setSlotText((t) => (parseSlot(t) != null ? "" : t)); }, [slot]);
  const [checkErr, setCheckErr] = useState("");

  const releaseClosed = !canDispatch("buy", FIXTURE);
  const reason = reasonFor([
    [!p.isConnected, "Connect a wallet to buy."],
    [p.wrongChain, `Switch your wallet to ${p.rt.chain.name}.`],
    [!p.slotVerified, "This site's slot file does not match the contract's slot commitment, so purchases stay off."],
    [slotBad, "Enter a slot from 0 to 9999."],
    [slot == null || typed !== slot, "Pick a slot on the tree or type its number."],
    [taken, "That slot is taken. Pick another."],
    [bytes > 280, "Shorten the wish to 280 bytes or less."],
    [refBad, "The referrer must be a full 0x address, or leave it empty."],
    [!p.ready, "Waiting for the wallet…"],
  ]);

  // One availability check at a time. Any change to the slot field, the selection or anything else
  // the purchase would send (or leaving this tab) invalidates the check in flight, so its answer can
  // never open the wallet for a request the buyer no longer sees.
  const [checking, setChecking] = useState(false);
  const checkSeq = useRef(0);
  const inFlight = useRef(false); // synchronous guard: a double click lands before the re-render
  const invalidateCheck = () => { checkSeq.current++; inFlight.current = false; setChecking(false); };
  useEffect(() => invalidateCheck, [slot, slotText, kind, color, wish, ref]);
  const latest = useRef({ slot, slotText, kind, color, wish, ref, reason, busy: p.busy, run: p.run });
  latest.current = { slot, slotText, kind, color, wish, ref, reason, busy: p.busy, run: p.run };

  const buy = async () => {
    // the field is the source: buy only the slot the buyer can see, and only when it is the selection
    if (releaseClosed || inFlight.current || checking || p.busy || reason || slot == null || price == null || parseSlot(slotText) !== slot || p.bySlot.has(slot)) return;
    const req = { slot, slotText, kind, color, wish, ref };
    const seq = ++checkSeq.current;
    inFlight.current = true; setCheckErr(""); setRaceMsg(""); setChecking(true);
    // read the slot again right before signing: another buyer may have taken it
    let fresh: readonly [Address];
    try { fresh = (await p.client.readContract({ address: p.rt.address, abi: p.rt.abi, functionName: "ornaments", args: [slot] } as never)) as readonly [Address]; }
    catch { if (seq === checkSeq.current) { inFlight.current = false; setChecking(false); setCheckErr("Could not check this slot. Try again."); } return; }
    // the form changed while the read was out: this answer is for a request nobody is making now
    const now = latest.current;
    if (seq !== checkSeq.current) return;
    inFlight.current = false; setChecking(false);
    if (now.reason || now.busy || now.slot !== req.slot || now.slotText !== req.slotText || parseSlot(now.slotText) !== req.slot || now.kind !== req.kind
      || now.color !== req.color || now.wish !== req.wish || now.ref !== req.ref) return;
    if (fresh[0] !== ZERO) { alertSlot(); return; }
    await now.run({ label: `Buy ${KINDS[req.kind - 1].name.toLowerCase()} for slot ${req.slot}`, functionName: "buy", args: [req.slot, req.kind, hexToColor(req.color), req.wish, req.ref === "" ? ZERO : req.ref], value: price });
  };
  const [raceMsg, setRaceMsg] = useState("");
  const alertSlot = () => setRaceMsg("Someone just took this slot. Pick another.");

  return (
    <section aria-labelledby="hang-h">
      <h2 id="hang-h" className="sr-only">Hang an ornament</h2>
      <div className="grid-hang">
        <label>Type
          <select value={kind} onChange={(e) => setKind(Number(e.target.value))}>
            {KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.name}, {k.eth} ETH</option>)}
          </select>
        </label>
        <label>Color<input type="color" value={color} onChange={(e) => setColor(e.target.value)} /></label>
        <label>Slot
          <input inputMode="numeric" value={slotText} placeholder="0–9999" aria-invalid={slotBad} aria-describedby="buy-note" onChange={(e) => {
            invalidateCheck(); setSlotText(e.target.value); setRaceMsg(""); setCheckErr("");
            const n = parseSlot(e.target.value);
            if (n == null) p.clearSelected(); else p.setSelected(n);
          }} />
        </label>
      </div>
      <label><span className="label-line">Wish <span className="hint">optional, {bytes}/280 bytes</span></span>
        <textarea rows={2} value={wish} onChange={(e) => setWish(e.target.value)} placeholder="May everyone get home safe this winter" aria-invalid={bytes > 280} />
      </label>
      {/* the reason sits directly above Buy, so a phone shows both together on the first screen */}
      {checkErr ? <p id="buy-note" className="note flush err" role="alert">{checkErr}</p>
        : <p id="buy-note" className="note flush" role="status">{checking ? "Checking slot availability…" : releaseClosed ? RELEASE_CLOSED_BUY_NOTE : raceMsg || reason || "Gas is extra. Your address, ornament and wish are public and permanent."}</p>}
      <button className="btn btn-primary wide" disabled={releaseClosed || !!reason || p.busy || checking} onClick={buy} aria-describedby="buy-note">
        Buy for {price == null ? `${KINDS[kind - 1].eth} ETH` : formatEth(price)}
      </button>
      <button className="btn btn-ghost" aria-pressed={picking} onClick={() => setPicking(!picking)} disabled={!p.slots}>{picking ? "Done picking" : "Pick a free slot on the tree"}</button>
      {slot != null && <p className="hint" role="status">Slot {slot} is {taken ? "occupied" : p.tree ? "available in this view" : "selected"}.</p>}
      <label>Referrer <span className="hint">optional; must already own an ornament</span>
        <input value={ref} onChange={(e) => setRef(e.target.value.trim())} placeholder="0x…" spellCheck={false} aria-invalid={refBad} />
      </label>
      <p className="hint">Split: 60% gifts, 25% eligible referrer, 10% founder, 5% operations. No eligible referrer: 85% gifts.</p>
    </section>
  );
}

function FindPanel({ tree, acct, isConnected, go }: { tree: TreeState | null; acct: AccountState | null; isConnected: boolean; go: (n: number) => void }) {
  const [q, setQ] = useState("");
  const results = useMemo(() => {
    if (!tree || q.trim() === "") return [];
    const s = q.trim().toLowerCase();
    if (/^\d+$/.test(s)) return tree.ornaments.filter((o) => o.slot === Number(s));
    return tree.ornaments.filter((o) => o.owner.toLowerCase().includes(s) || o.wish.toLowerCase().includes(s)).slice(0, 30);
  }, [tree, q]);
  return (
    <section aria-labelledby="find-h">
      <h2 id="find-h">Find an ornament</h2>
      <label>Slot number, owner address or wish text<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="1234" /></label>
      {q && <p className="hint" role="status">{results.length} found</p>}
      <ul className="list">{results.map((o) => <li key={o.slot}><button className="link" onClick={() => go(o.slot)}>Slot {o.slot}</button> {KINDS[o.kind - 1]?.name} · {short(o.owner)}</li>)}</ul>
      <h3>Find my ornaments</h3>
      {!isConnected ? <p className="note">Connect a wallet to list your ornaments.</p>
        : !acct ? <p className="note">Reading…</p>
        : acct.slots.length === 0 ? <p className="note">This wallet has no confirmed ornaments.</p>
        : <ul className="list">{acct.slots.map((s) => <li key={s}><button className="link" onClick={() => go(s)}>Slot {s}</button></li>)}</ul>}
    </section>
  );
}

function WishPanel({ tree, acct, ready, busy, run }: { tree: TreeState | null; acct: AccountState | null; ready: boolean; busy: boolean; run: (r: TxRequest) => Promise<void> }) {
  const [wish, setWish] = useState("");
  const bytes = utf8Bytes(wish);
  const reason = reasonFor([
    [!canDispatch("submitWish", FIXTURE), RELEASE_CLOSED_NOTE],
    [!ready, "Connect a wallet on the right network to enter a wish."],
    [!!acct?.hasWish, "This address already has a judged wish. Each address gets one."],
    [wish.trim() === "", "Write a wish first."],
    [bytes > 280, "Shorten the wish to 280 bytes or less."],
  ]);
  return (
    <section aria-labelledby="wish-h">
      <h2 id="wish-h">Enter a free wish</h2>
      <p>No ETH, just gas. One judged wish per address, free or paid; both are equally eligible. {tree && <>Entries so far: <span className="num">{tree.wishCount.toString()}</span>.</>}</p>
      <label>Wish <span className="hint">{bytes}/280 bytes</span><textarea rows={3} value={wish} onChange={(e) => setWish(e.target.value)} aria-invalid={bytes > 280} /></label>
      <button className="btn btn-primary wide" disabled={!!reason || busy} onClick={() => run({ label: "Enter free wish", functionName: "submitWish", args: [wish] })}>Enter wish</button>
      <p className="note" role="status">{reason ?? "Your wish and address are public and permanent. Do not include private information."}</p>
    </section>
  );
}

function AccountPanel({ tree, acct, ready, isConnected, busy, run }: { tree: TreeState | null; acct: AccountState | null; ready: boolean; isConnected: boolean; busy: boolean; run: (r: TxRequest) => Promise<void> }) {
  if (!isConnected) return <section><h2>Your balances</h2><p className="note">Connect a wallet to see claimable credit and refunds.</p></section>;
  if (!acct || !tree) return <section><h2>Your balances</h2><p className="note">Reading…</p></section>;
  const { refundable: refundableNow, contingent } = refundAmounts(tree, acct.contribution);
  const refundReason = reasonFor([
    [tree.outcome === 1, "The gift pool was settled. Gift refunds are closed."],
    [acct.contribution === 0n, "You have no gift contribution to refund."],
    [refundableNow === 0n, "Refunds depend on the V1 rule and the confirmed outcome. See Rules."],
  ]);
  return (
    <section aria-labelledby="acct-h" className="account-balances">
      <h2 id="acct-h">Your balances</h2>
      <p className="hint">Read at block {tree.blockNumber.toString()}.</p>
      <dl className="facts">
        <dt>Wallet</dt><dd className="num">{formatEth(acct.balance, 18)}</dd>
        <dt>Claimable now</dt><dd className="num">{formatEth(acct.claimable, 18)}</dd>
        <dt>Contingent refund</dt><dd className="num" data-testid="contingent">{formatEth(contingent, 18)}</dd>
        <dt>Refundable now</dt><dd className="num" data-testid="refundable">{formatEth(refundableNow, 18)}</dd>
        <dt>Judged wish</dt><dd>{acct.hasWish ? "Entered" : "None yet"}</dd>
      </dl>
      <p className="hint">Refunds return gifts only: the 60% (or 85% with no eligible referrer) of each purchase that went to the gift pool. Referral credit and the 15% fees are not refunded.</p>
      <button className="btn btn-primary wide" disabled={!ready || busy || acct.claimable === 0n} onClick={() => run({ label: "Claim balance", functionName: "claim" })}>Claim {formatEth(acct.claimable, 18)}</button>
      <p className="note">{acct.claimable === 0n ? "Nothing to claim. Referral credit, winnings and credited refunds collect here." : "Sends your whole credit to this wallet."}</p>
      <button className="btn wide" disabled={!ready || busy || !!refundReason} onClick={() => run({ label: "Request refund", functionName: "refund" })}>Request refund of {formatEth(refundableNow, 18)}</button>
      <p className="note">{refundReason ?? "Credits your gift contribution back to Claimable. Then claim it."}</p>
    </section>
  );
}

const unset = (label: string) => <span className="unset">{label}</span>;

function RulesPanel({ rt, tree, slots, slotVerified }: { rt: Runtime; tree: TreeState | null; slots: LoadedSlots | null; slotVerified: boolean }) {
  if (!tree) return <section><h2>Rules and configuration</h2><p className="note">Reading…</p></section>;
  const outcome = ["Pending", "Settled", "Refunding"][tree.outcome] ?? String(tree.outcome);
  const shareSum = tree.shares.reduce((a, b) => a + b, 0);
  const reserved = tree.treasury + tree.totalClaimable;
  return (
    <section aria-labelledby="rules-h">
      <h2 id="rules-h">Rules and configuration</h2>
      <p>V1 state at block {tree.blockNumber.toString()} ({formatUtc(tree.blockTime)}). {tree.launched ? "Entry and judging terms were frozen by launch." : "The owner may configure the entry and judging terms before launch."} Ownership can transfer; the fee beneficiary is immutable.</p>
      <p>{RELEASE_CLOSED} Owner approval of the published terms is pending for this release.</p>

      <h3>Terms</h3>
      <dl className="facts">
        <dt>Deadline (UTC)</dt><dd>{tree.deadline === 0n ? unset("Not set (0)") : formatUtc(tree.deadline)}</dd>
        <dt>Judge</dt><dd className="mono">{tree.judge === ZERO ? unset("Not set (zero address)") : <a href={`${rt.explorer}/address/${tree.judge}`} target="_blank" rel="noreferrer">{short(tree.judge)}</a>}</dd>
        <dt>Winner shares</dt><dd>{shareSum === 0 ? unset("Not set (all ten are 0)") : <ol className="shares">{tree.shares.map((x, i) => <li key={i} className="num">{(x / 100).toFixed(2)}%</li>)}</ol>}</dd>
        <dt>Settlement window</dt><dd>{tree.settlementWindow === 0n ? unset("Not set (0)") : formatDuration(tree.settlementWindow)}</dd>
        <dt>Settlement end</dt><dd>{tree.deadline === 0n || tree.settlementWindow === 0n ? unset("Not set") : formatUtc(tree.settlementEnd)}</dd>
        <dt>V1 refund rule</dt><dd>{tree.failureRuleConfigured ? "RefundBuyers (0), recorded onchain" : unset("RefundBuyers (0) requires explicit owner approval")}</dd>
        <dt>Judging policy</dt><dd className="mono">{tree.judgingPolicySha256 === ZERO32 ? unset("Not set (zero digest)") : tree.judgingPolicySha256}</dd>
        <dt>Policy URI</dt><dd>{tree.judgingPolicyURI || unset("Not set")}</dd>
        <dt>Slot data</dt><dd>{tree.slotDataVersion === 0 ? unset("Not set (version 0)") : `v${tree.slotDataVersion}, ${short(tree.slotDataSha256)}`}{slots && <> · this site: v{slots.file.version}, {short("0x" + slots.sha256)} · {slotVerified ? "matches" : "no match"}</>}</dd>
        <dt>Outcome</dt><dd>{outcome}</dd>
        <dt>Owner</dt><dd><a className="mono" href={`${rt.explorer}/address/${tree.owner}`} target="_blank" rel="noreferrer">{short(tree.owner)}</a></dd>
        <dt>Pending owner</dt><dd className="mono">{tree.pendingOwner === ZERO ? unset("None") : short(tree.pendingOwner)}</dd>
        <dt>Fee beneficiary</dt><dd className="mono">{short(tree.feeBeneficiary)}</dd>
      </dl>

      <h3>Funds held, same block</h3>
      <dl className="facts">
        <dt>Gift pool (treasury)</dt><dd className="num" data-testid="treasury">{formatEth(tree.treasury, 18)}</dd>
        <dt>Total claimable</dt><dd className="num" data-testid="total-claimable">{formatEth(tree.totalClaimable, 18)}</dd>
        <dt>Reserved (sum)</dt><dd className="num" data-testid="reserved">{formatEth(reserved, 18)}</dd>
        <dt>Contract balance</dt><dd className="num">{formatEth(tree.balance, 18)}{tree.balance === reserved ? " (equals reserved)" : tree.balance > reserved ? " (surplus is not claimable)" : " (below reserved)"}</dd>
      </dl>

      <h3>How it works</h3>
      <ul className="hint list">
        <li>Slots 0 to 9999. Prices: bauble 0.001, snowflake 0.002, bell 0.003, gift 0.005, Pepe 0.008, light string 0.012, star 0.020 ETH. Gas is extra.</li>
        <li>Each payment: 60% gifts, 25% to an eligible referrer (one who already owns an ornament and is not the buyer), 10% founder, 5% operations. With no eligible referrer, 85% goes to gifts.</li>
        <li>One judged wish per address. A free wish and a wish sent with a purchase are equally eligible; purchases and referrals play no part in judging.</li>
        <li>After the deadline the judge settles ten distinct wish IDs; winners are credited by the frozen shares and claim it.</li>
        <li>With RefundBuyers approved and V1 launched, gift refunds open at the deadline if fewer than ten wishes were recorded, upon a judge's shortfall declaration, or at the settlement end if the round remains unsettled. Settlement closes refunds permanently.</li>
        <li>RefundBuyers is V1’s sole supported rule. V1 validates and freezes terms in the same call that opens entries. A separate freeze or another rule requires a reviewed replacement.</li>
        <li>The owner cannot withdraw participants' funds. There are no guaranteed returns.</li>
      </ul>
    </section>
  );
}

function SetupPanel({ tree, ready, busy, run, isOwner, isPending, isJudge }: { tree: TreeState; ready: boolean; busy: boolean; run: (r: TxRequest) => Promise<void>; isOwner: boolean; isPending: boolean; isJudge: boolean }) {
  const [next, setNext] = useState("");
  const [ids, setIds] = useState("");
  const off = !ready || busy;
  const rawIds = ids.trim().split(/[ ,]+/);
  const idList = rawIds.every((id) => /^\d+$/.test(id)) ? rawIds.map(BigInt) : [];
  const validIds = idList.length === 10 && new Set(idList).size === 10 && idList.every((id) => id < tree.wishCount);
  const judging = tree.launched && tree.blockTime >= tree.deadline && tree.outcome === 0;
  return (
    <section aria-labelledby="roles-h">
      <h2 id="roles-h">Contract roles</h2>
      {isPending && <><h3>Ownership offer</h3><button className="btn btn-primary wide" disabled={off} onClick={() => run({ label: "Accept ownership", functionName: "acceptOwnership" })}>Accept ownership</button></>}
      {isOwner && <>
        <h3>Owner</h3>
        <p>Term setup and launch are disabled in this release. See Rules for the confirmed V1 terms.</p>
        <label>Offer ownership to<input value={next} onChange={(e) => setNext(e.target.value.trim())} placeholder="0x…" spellCheck={false} /></label>
        <button className="btn" disabled={off || !validAddress(next)} onClick={() => run({ label: "Offer ownership", functionName: "transferOwnership", args: [next] })}>Offer ownership</button>
      </>}
      {isJudge && <>
        <h3>Judge</h3>
        <p>Available from the deadline. Review the exported wishes against the frozen policy first.</p>
        <label>Ten winning wish IDs in payout order<input value={ids} onChange={(e) => setIds(e.target.value)} placeholder="12 4 88 …" /></label>
        <button className="btn btn-primary wide" disabled={off || !judging || tree.refundsAvailable || !validIds} onClick={() => run({ label: "Settle", functionName: "settle", args: [idList] })}>Settle ten winners</button>
        <button className="btn wide" disabled={off || !judging} onClick={() => run({ label: "Declare shortfall", functionName: "declareShortfall" })}>Declare shortfall and open refunds</button>
        {!judging && <p className="note">Judging actions require a launched round past its deadline with a pending outcome.</p>}
      </>}
    </section>
  );
}

function ExportPanel({ rt, client, tree }: { rt: Runtime; client: PublicClient; tree: TreeState | null }) {
  const [state, setState] = useState<string>("");
  const [digest, setDigest] = useState("");
  const make = async () => {
    if (!tree) return;
    setState("Reading every wish at the confirmed block…");
    try {
      // the count and every page are read at this exact hash; a replaced block aborts the download
      const snap = { number: tree.blockNumber, hash: tree.blockHash };
      setDigest("");
      const w = await readWishes(client, rt, snap);
      const wishes = w.wishes;
      const body = { chainId: rt.chain.id, contract: rt.address, blockNumber: w.blockNumber.toString(), blockHash: w.blockHash,
        deadline: w.deadline.toString(), afterDeadline: w.deadline > 0n && w.blockTime >= w.deadline,
        judgingPolicySha256: w.judgingPolicySha256, judgingPolicyURI: w.judgingPolicyURI,
        wishes: wishes.map((x) => ({ id: x.id, text: x.wish })) };
      const wishesDigest = await sha256Hex(new TextEncoder().encode(JSON.stringify(body.wishes)));
      const bytes = new TextEncoder().encode(JSON.stringify({ ...body, wishesSha256: wishesDigest }, null, 2));
      const d = await sha256Hex(bytes);
      setDigest(d);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([bytes], { type: "application/json" }));
      a.download = `imd-tree-wishes-${tree.blockNumber}.json`;
      a.click();
      setState(`Exported ${wishes.length} wishes at block ${tree.blockNumber}.`);
    } catch (e) { setState(e instanceof BlockChangedError ? e.message : explainError(e)); }
  };
  return (
    <section aria-labelledby="export-h">
      <h2 id="export-h">Export wishes for judging</h2>
      <p>Downloads every judged wish ID and text, free and paid, at the confirmed block, with chain, contract, block hash and policy digest. No purchase or referral data is included. Submit it by hand at <a href="https://explorer.imd.fun/launch" target="_blank" rel="noreferrer">explorer.imd.fun/launch</a> with the frozen rubric.</p>
      {tree && !(tree.deadline > 0n && tree.blockTime >= tree.deadline) && <p className="note">The deadline has not passed, so this would be a preview, not the judging snapshot.</p>}
      <button className="btn btn-primary wide" disabled={!tree} onClick={make}>Download wish export</button>
      <p className="note" role="status">{state}{digest && <> File SHA-256 <span className="mono">{digest}</span></>}</p>
    </section>
  );
}
