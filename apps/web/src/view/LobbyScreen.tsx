/**
 * The lobby, and a scenario's Players and seats, drawn from the stores, and
 * dragging a rogue between the pool and the player's own area. The views are in
 * `Lobby.tsx`; what each press does is in `ui/lobby.ts`.
 */
import { MAX_ROGUES, type RogueId } from "@rogues/engine";
import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import { useGame } from "../game/store.ts";
import { keyHint } from "../input/keys.ts";
import { announceName, useOnline } from "../net/online.ts";
import {
  allRogues,
  canMove,
  chooseScenario,
  giveBack,
  notReady,
  openBook,
  poolOpen,
  pressRogue,
  startChosen,
  tableOf,
  takeRogue,
  teamOf,
  toGame,
  turnPage,
} from "../ui/lobby.ts";
import { leaveGame } from "../ui/rooms.ts";
import { useUi } from "../ui/store.ts";
import { pageIndex, STORYBOOK } from "../ui/storybook.ts";
import { Details, OnlineBanner, ProfileCorner } from "./Connected.tsx";
import {
  LobbyView,
  type LobbyZone,
  type RogueEvents,
  type RoguesData,
  SeatsView,
} from "./Lobby.tsx";

/** How far the pointer moves before a press is a drag, in pixels. */
const DRAG_PX = 6;
/** The table the lobby is laid out on, and how far it is scaled to fit the window. */
const TABLE = { width: 1280, height: 720 };
const FIT = { min: 0.5, max: 2 };

function useFit(): number {
  const measure = () =>
    Math.min(
      FIT.max,
      Math.max(FIT.min, Math.min(innerWidth / TABLE.width, innerHeight / TABLE.height)),
    );
  const [now, setNow] = useState(measure);
  useEffect(() => {
    const resized = () => setNow(measure());
    window.addEventListener("resize", resized);
    return () => window.removeEventListener("resize", resized);
  });
  return now;
}

/**
 * Where a rogue let go here would go: the player's own go back to the pool from
 * anywhere at its height, and one from the pool is taken anywhere under it but
 * in someone else's area.
 */
function zoneAt(mine: boolean, x: number, y: number): LobbyZone | null {
  const pool = document.querySelector(".r-pool")?.getBoundingClientRect();
  if (!pool) return null;
  if (mine) return y < pool.bottom ? "pool" : null;
  const under = document.elementFromPoint(x, y)?.closest(".r-area");
  if (under && under.getAttribute("data-you") !== "true") return null;
  return y > pool.bottom ? "area" : null;
}

/**
 * The table as the stores have it: who holds what, the rogue the player has in
 * hand, and what presses and drags on a rogue do.
 */
function useTable() {
  const online = useOnline();
  const lifted = useUi((s) => s.lifted);
  const device = useUi((s) => s.device);
  const [copied, setCopied] = useState(false);
  const [drag, setDrag] = useState<RoguesData["dragged"]>(null);
  const press = useRef<{ rogue: RogueId; mine: boolean; x: number; y: number } | null>(null);
  /** The press just ended was a drag, so the click that follows it is nothing. */
  const wasDrag = useRef(false);
  const fit = useFit();

  const release = () => {
    press.current = null;
    setDrag(null);
  };
  // Someone else may take the rogue being dragged. Their card leaves the pool, and
  // the pointer's events with it, so the drag has to be ended here.
  const lost = drag !== null && !canMove(drag.rogue, online);
  useEffect(() => {
    if (!lost) return;
    press.current = null;
    wasDrag.current = false;
    setDrag(null);
  }, [lost]);

  const rogueEvents: RogueEvents = (rogue) => ({
    onClick() {
      if (wasDrag.current) wasDrag.current = false;
      else pressRogue(rogue);
    },
    onPointerDown(e: ReactPointerEvent<HTMLElement>) {
      wasDrag.current = false;
      if (e.button !== 0) return;
      useUi.getState().setDevice(e.pointerType === "touch" ? "touch" : "mouse");
      if (!canMove(rogue, online)) return;
      const mine = online.seats.includes(rogue);
      press.current = { rogue, mine, x: e.clientX, y: e.clientY };
    },
    onPointerMove(e) {
      const p = press.current;
      if (!p) return;
      if (!wasDrag.current) {
        if (Math.hypot(e.clientX - p.x, e.clientY - p.y) <= DRAG_PX) return;
        wasDrag.current = true;
        useUi.getState().setLifted(null);
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }
      const { clientX: x, clientY: y } = e;
      setDrag({ rogue: p.rogue, x, y, over: zoneAt(p.mine, x, y) });
    },
    onPointerUp(e) {
      const p = press.current;
      release();
      if (!p || !wasDrag.current) return;
      const zone = zoneAt(p.mine, e.clientX, e.clientY);
      if (zone === "area") takeRogue(p.rogue);
      else if (zone === "pool") giveBack(p.rogue);
    },
    onPointerCancel: release,
  });

  return {
    online,
    data: {
      code: online.room ?? "",
      copied,
      areas: tableOf(online),
      closed: !poolOpen(online),
      lifted,
      dragged: lost ? null : drag,
      hint: keyHint("confirm", device),
    },
    props: {
      profile: <ProfileCorner />,
      fit,
      rogueEvents,
      onLeave: leaveGame,
      onCopy() {
        void navigator.clipboard?.writeText(location.href).then(() => setCopied(true));
      },
      onPutDown() {
        if (lifted) pressRogue(lifted);
      },
    },
  };
}

export function LobbyScreen() {
  const { online, data, props } = useTable();
  const { players, book, connection, tales } = online;
  const why = notReady(teamOf(players), book);
  return (
    <>
      <LobbyView
        {...props}
        lobby={{
          ...data,
          pages: STORYBOOK,
          page: pageIndex(book.page),
          bookOpen: book.open,
          tales,
          rogues: allRogues(),
          ready: connection === "online" && why === null,
          note: why === "many" ? `${MAX_ROGUES} rogues at most` : null,
        }}
        onTurn={turnPage}
        onChoose={chooseScenario}
        onOpenBook={openBook}
        onStart={startChosen}
      />
      <Details wide />
      <OnlineBanner />
    </>
  );
}

/** Players and seats, over the scenario being played. */
export function SeatsScreen() {
  const { data, props } = useTable();
  const rogues = useGame((s) => s.state.rogues);
  // The room hears a new name even when the screen goes with the profile still open.
  useEffect(() => announceName, []);
  return (
    <div className="r-seats">
      <SeatsView {...props} seats={{ ...data, rogues: rogues.map((r) => r.id) }} onPlay={toGame} />
      <Details wide />
      <OnlineBanner />
    </div>
  );
}
