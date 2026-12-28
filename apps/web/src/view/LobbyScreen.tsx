/**
 * The lobby, drawn from the stores, and dragging a rogue between the pool and
 * the player's own area. The view is `Lobby.tsx`; what each press does is in
 * `ui/lobby.ts`.
 */
import { MAX_ROGUES, type RogueId } from "@rogues/engine";
import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import { keyHint } from "../input/keys.ts";
import { useOnline } from "../net/online.ts";
import {
  allRogues,
  chooseScenario,
  giveBack,
  notReady,
  openBook,
  pressRogue,
  startChosen,
  tableOf,
  takeRogue,
  teamHasRoom,
  teamOf,
  turnPage,
} from "../ui/lobby.ts";
import { leaveGame } from "../ui/rooms.ts";
import { useUi } from "../ui/store.ts";
import { pageIndex, STORYBOOK } from "../ui/storybook.ts";
import { Details, OnlineBanner, ProfileCorner } from "./Connected.tsx";
import { type LobbyData, LobbyView, type LobbyZone, type RogueEvents } from "./Lobby.tsx";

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

export function LobbyScreen() {
  const online = useOnline();
  const lifted = useUi((s) => s.lifted);
  const device = useUi((s) => s.device);
  const [copied, setCopied] = useState(false);
  const [dragged, setDragged] = useState<LobbyData["dragged"]>(null);
  const press = useRef<{ rogue: RogueId; mine: boolean; x: number; y: number } | null>(null);
  /** The press just ended was a drag, so the click that follows it is nothing. */
  const wasDrag = useRef(false);
  const fit = useFit();

  const { players, book, connection } = online;
  const team = teamOf(players);
  const why = notReady(team, book);
  const areas = tableOf(online);

  const release = () => {
    press.current = null;
    setDragged(null);
  };
  const rogueEvents: RogueEvents = (rogue) => ({
    onClick() {
      if (wasDrag.current) wasDrag.current = false;
      else pressRogue(rogue);
    },
    onPointerDown(e: ReactPointerEvent<HTMLElement>) {
      wasDrag.current = false;
      if (e.button !== 0) return;
      useUi.getState().setDevice(e.pointerType === "touch" ? "touch" : "mouse");
      const mine = online.seats.includes(rogue);
      if (mine || teamHasRoom()) press.current = { rogue, mine, x: e.clientX, y: e.clientY };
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
      setDragged({ rogue: p.rogue, x, y, over: zoneAt(p.mine, x, y) });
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

  return (
    <>
      <LobbyView
        lobby={{
          code: online.room ?? "",
          copied,
          pages: STORYBOOK,
          page: pageIndex(book.page),
          bookOpen: book.open,
          tales: online.tales,
          rogues: allRogues(),
          areas,
          full: teamOf(areas).length >= MAX_ROGUES,
          ready: connection === "online" && why === null,
          note: why === "many" ? `${MAX_ROGUES} rogues at most` : null,
          lifted,
          dragged,
          hint: keyHint("confirm", device),
        }}
        profile={<ProfileCorner />}
        fit={fit}
        rogueEvents={rogueEvents}
        onLeave={leaveGame}
        onCopy={() => {
          void navigator.clipboard?.writeText(location.href).then(() => setCopied(true));
        }}
        onTurn={turnPage}
        onChoose={chooseScenario}
        onOpenBook={openBook}
        onPutDown={() => {
          if (lifted) pressRogue(lifted);
        }}
        onStart={startChosen}
      />
      <Details wide />
      <OnlineBanner />
    </>
  );
}
