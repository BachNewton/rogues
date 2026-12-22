/**
 * The debug menu (~): direct changes to the game, recorded so the game still
 * replays. A view (`DebugPanelView`) that reads no store.
 */
import { allCardDefs, type DebugChange, type GameState } from "@rogues/engine";
import { useState } from "react";

function num(value: string, fallback = 0): number {
  const n = Number.parseInt(value, 10);
  return Number.isNaN(n) ? fallback : n;
}

export interface DebugPanelProps {
  state: GameState;
  /** "Build 143 · ec24ccc · 2026-12-21". */
  build: string;
  /** The engine's refusal of the last command. */
  error: string | null;
  seed: number;
  /** How many commands the game has. */
  commands: number;
  detailMode: boolean;
  onDebug?: (change: DebugChange) => void;
  onUndo?: () => void;
  /** Restarts the game, with this seed or a random one. */
  onNewGame?: (seed?: number) => void;
  /** Copies the command log; resolves once it's copied. */
  onCopyLog?: () => Promise<void>;
  onLog?: () => void;
  onDetailMode?: () => void;
  onClose?: () => void;
}

export function DebugPanelView({
  state,
  build,
  error,
  seed,
  commands,
  detailMode,
  onDebug,
  onUndo,
  onNewGame,
  onCopyLog,
  onLog,
  onDetailMode,
  onClose,
}: DebugPanelProps) {
  const [dice, setDice] = useState("6 6");
  const [alarm, setAlarm] = useState(String(state.alarm));
  const [picked, setRogue] = useState(state.rogues[0]?.id ?? "");
  const [cardId, setCardId] = useState("skillful");
  const [enemyId, setEnemyId] = useState("imperial-guard");
  const [injuryId, setInjuryId] = useState("sprained-ankle");
  const [cell, setCell] = useState(state.locations[0]?.cell ?? "B1");
  const [amount, setAmount] = useState("0");
  const [newSeed, setNewSeed] = useState(String(seed));
  const [copied, setCopied] = useState(false);
  // The rogue chosen, while they're in the game on screen; else its first.
  const rogue = state.rogues.some((r) => r.id === picked) ? picked : (state.rogues[0]?.id ?? "");

  const cards = allCardDefs().filter((d) => d.category === "player");
  const enemies = allCardDefs().filter((d) => d.category === "enemy");
  const injuries = allCardDefs().filter((d) => d.category === "danger" && d.injury);
  const send = (change: DebugChange) => onDebug?.(change);

  return (
    <div className="r-sidepanel r-panel" role="dialog" aria-label="Debug">
      <div className="r-field" style={{ justifyContent: "space-between" }}>
        <h2>Debug</h2>
        <button type="button" className="r-button" onClick={() => onClose?.()}>
          Close <span className="r-key">~</span>
        </button>
      </div>
      <span className="r-muted r-build">{build}</span>
      {error && <div style={{ color: "var(--r-danger)" }}>{error}</div>}
      <div className="r-field">
        <button
          type="button"
          className="r-button"
          onClick={() => onUndo?.()}
          disabled={commands === 0}
        >
          Undo
        </button>
        <span className="r-muted">
          Seed {seed} · {commands} commands
        </span>
      </div>
      <div className="r-field">
        <input
          aria-label="Seed"
          value={newSeed}
          onChange={(e) => setNewSeed(e.target.value)}
          style={{ width: 120 }}
        />
        <button type="button" className="r-button" onClick={() => onNewGame?.(num(newSeed, seed))}>
          Restart with seed
        </button>
        <button type="button" className="r-button" onClick={() => onNewGame?.()}>
          New random game
        </button>
      </div>
      <div className="r-field">
        <input
          aria-label="Next dice"
          value={dice}
          onChange={(e) => setDice(e.target.value)}
          style={{ width: 80 }}
        />
        <button
          type="button"
          className="r-button"
          onClick={() =>
            send({
              op: "forceDice",
              values: dice
                .split(/[\s,]+/)
                .map((v) => num(v, 0))
                .filter((v) => v >= 1 && v <= 6),
            })
          }
        >
          Force next dice
        </button>
      </div>
      <div className="r-field">
        <input aria-label="Alarm" value={alarm} onChange={(e) => setAlarm(e.target.value)} />
        <button
          type="button"
          className="r-button"
          onClick={() => send({ op: "setAlarm", value: num(alarm) })}
        >
          Set Alarm
        </button>
      </div>
      <div className="r-field">
        <select aria-label="Rogue" value={rogue} onChange={(e) => setRogue(e.target.value)}>
          {state.rogues.map((r) => (
            <option key={r.id} value={r.id}>
              {r.id}
            </option>
          ))}
        </select>
        <input aria-label="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <button
          type="button"
          className="r-button"
          onClick={() => send({ op: "setGear", rogue, value: num(amount) })}
        >
          Set gear
        </button>
        <button
          type="button"
          className="r-button"
          onClick={() => send({ op: "setHealth", rogue, value: num(amount) })}
        >
          Set health
        </button>
      </div>
      <div className="r-field">
        <select aria-label="Card" value={cardId} onChange={(e) => setCardId(e.target.value)}>
          {cards.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="r-button"
          onClick={() => send({ op: "giveCard", rogue, defId: cardId })}
        >
          Give to {rogue}
        </button>
      </div>
      <div className="r-field">
        <select aria-label="Injury" value={injuryId} onChange={(e) => setInjuryId(e.target.value)}>
          {injuries.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="r-button"
          onClick={() => send({ op: "giveInjury", rogue, defId: injuryId })}
        >
          Injure {rogue}
        </button>
      </div>
      <div className="r-field">
        <select aria-label="Cell" value={cell} onChange={(e) => setCell(e.target.value)}>
          {state.locations.map((l) => (
            <option key={l.cell} value={l.cell}>
              {l.cell}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="r-button"
          onClick={() => send({ op: "setLocks", cell, locks: num(amount) })}
        >
          Set locks
        </button>
        <button type="button" className="r-button" onClick={() => send({ op: "reveal", cell })}>
          Reveal
        </button>
        <button
          type="button"
          className="r-button"
          onClick={() => send({ op: "placeRogue", rogue, cell })}
        >
          Place {rogue}
        </button>
      </div>
      <div className="r-field">
        <select aria-label="Enemy" value={enemyId} onChange={(e) => setEnemyId(e.target.value)}>
          {enemies.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="r-button"
          onClick={() => send({ op: "spawnEnemy", defId: enemyId, cell })}
        >
          Spawn at {cell}
        </button>
      </div>
      <div className="r-field">
        <button
          type="button"
          className="r-button"
          onClick={() => {
            void onCopyLog?.().then(
              () => setCopied(true),
              () => {},
            );
          }}
        >
          {copied ? "Copied" : "Copy command log"}
        </button>
        <button type="button" className="r-button" onClick={() => onLog?.()}>
          Log <span className="r-key">L</span>
        </button>
      </div>
      <label className="r-field r-check">
        <input type="checkbox" checked={detailMode} onChange={() => onDetailMode?.()} />
        Detail mode: card reasons as the rules word them
      </label>
    </div>
  );
}
