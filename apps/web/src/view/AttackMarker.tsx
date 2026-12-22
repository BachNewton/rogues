/**
 * An attack in a room the player can't see: the camera is theirs and never
 * goes to it, so a marker at the edge of the map's free area points the way,
 * on the side the room is, for as long as the attack is on screen. It shows
 * the attacker's icon, the rogue it attacks and the damage, as the map would;
 * pressing it is Show on map for the rogue attacked: the player chose it.
 * The "now" box says the same in words.
 */
import { getCardDef, getRogueDef } from "@rogues/engine";
import { useLayoutEffect, useState } from "react";
import { attackOn } from "../game/attack.ts";
import { anchor } from "../game/motions.ts";
import { freeArea } from "../ui/freeArea.ts";
import { runRogueAction } from "../ui/rogueActions.ts";
import { useUi } from "../ui/store.ts";
import { cardIcon } from "./cardArt.ts";
import { type RogueBadge, RogueToken, rogueBadge } from "./RogueBadge.tsx";
import type { Scene } from "./scene.ts";

export interface AttackMarkerData {
  /** The room the attack happens in. */
  cell: string;
  enemy: { name: string; icon: string | null };
  rogue: RogueBadge;
  /** "−2", or null while the blow hasn't landed. */
  amount: string | null;
}

/** The attack on screen, for its marker; null when there is none. */
export function attackMarkerData({ state, step }: Scene): AttackMarkerData | null {
  const attack = attackOn(state, step?.events ?? null);
  if (!attack) return null;
  const enemy = state.enemies.find((e) => e.uid === attack.enemy);
  const rogue = state.rogues.find((r) => r.id === attack.rogue);
  const cell = enemy?.location ?? rogue?.location;
  if (!rogue || !cell) return null;
  const defId = enemy?.defId ?? state.cards[attack.enemy]?.defId ?? "";
  return {
    cell,
    enemy: { name: defId ? getCardDef(defId).name : "An enemy", icon: cardIcon(defId) },
    rogue: rogueBadge(rogue),
    amount: attack.amount === null ? null : `−${attack.amount}`,
  };
}

/** The marker itself, at a point on the map's edge. */
export function AttackMarkerView({
  data,
  at,
  onPress,
}: {
  data: AttackMarkerData;
  at: { x: number; y: number };
  onPress?: () => void;
}) {
  const label = `${data.enemy.name} attacks ${getRogueDef(data.rogue.id).name}${data.amount ? ` for ${data.amount.slice(1)}` : ""}, out of view. Show on map`;
  const mask = data.enemy.icon ? `url("${data.enemy.icon}")` : undefined;
  return (
    <button
      type="button"
      className="r-attack-marker"
      style={{ left: at.x, top: at.y }}
      aria-label={label}
      title={label}
      onClick={onPress}
    >
      <span className="r-token" data-kind="enemy" data-attacking="true">
        <span className="r-token-icon" style={{ maskImage: mask, WebkitMaskImage: mask }} />
      </span>
      <RogueToken who={data.rogue} size="thumb" />
      {data.amount && <span className="r-attack-marker-amount">{data.amount}</span>}
    </button>
  );
}

/** How far inside the free area's edges the marker's centre sits, in pixels: it is wider than it is tall. */
const INSET = { x: 72, y: 30 };

/** The marker in the live game: where the room is off the free area, it sits on that edge. */
export function AttackMarker({ scene }: { scene: Scene }) {
  const data = attackMarkerData(scene);
  // Placed again when the map comes to rest, the window changes, or the attack does.
  const camera = useUi((s) => s.camera);
  const viewport = useUi((s) => s.viewport);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const cell = data?.cell ?? null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: placed again when the camera rests
  useLayoutEffect(() => {
    const room = cell && document.querySelector(`[data-motion="${anchor.room(cell)}"]`);
    const map = document.querySelector(".r-map")?.getBoundingClientRect();
    if (!room || !map) {
      setAt(null);
      return;
    }
    const r = room.getBoundingClientRect();
    const area = freeArea(viewport);
    const left = r.left - map.left;
    const top = r.top - map.top;
    const inView =
      left + r.width > area.x &&
      left < area.x + area.width &&
      top + r.height > area.y &&
      top < area.y + area.height;
    if (inView) {
      setAt(null);
      return;
    }
    const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
    setAt({
      x: clamp(left + r.width / 2, area.x + INSET.x, area.x + area.width - INSET.x),
      y: clamp(top + r.height / 2, area.y + INSET.y, area.y + area.height - INSET.y),
    });
  }, [cell, camera, viewport, scene.state]);
  if (!data || !at) return null;
  return (
    // The rogue attacked is in the room: Show on map for them goes there.
    <AttackMarkerView
      data={data}
      at={at}
      onPress={() => runRogueAction(data.rogue.id, "showOnMap")}
    />
  );
}
