/**
 * The rogue's plate, beside their deck: their name, health, gear, a pip per
 * action (lit while they act) and their status marks, over what ends their
 * turn. It is no part of the row of cards: when another rogue comes on screen
 * the cards slide, and the plate stays where it is and becomes theirs.
 *
 * End turn asks to be pressed again while there are actions to lose, and is lit
 * once there are none. Hold is beside it for as long as the turn can still be
 * passed on.
 *
 * A pure view of `plateData`.
 */
import type { RogueState } from "@rogues/engine";
import { noneLeft } from "../game/held.ts";
import { anchor } from "../game/motions.ts";
import { keyHint } from "../input/keys.ts";
import { turnDone } from "../ui/acting.ts";
import { detailsKey } from "./detailsKey.ts";
import { Glyph } from "./Glyph.tsx";
import { Button } from "./kit.tsx";
import {
  ActionPips,
  actionWords,
  GearCount,
  gearWords,
  LOW_HEALTH,
  Marks,
  type PartyMember,
  partyData,
} from "./Party.tsx";
import type { Scene } from "./scene.ts";

export interface PlateData {
  /** The rogue, with the numbers and marks their frame in the round strip has too. */
  who: PartyMember;
  /** End turn can be pressed: it's their turn, with nothing waiting, and this player's to end. */
  end: boolean;
  /** Ending it loses nothing. */
  done: boolean;
  /** It was pressed, and is asking to be pressed again. */
  asking: boolean;
  /** The turn can still be held. */
  hold: boolean;
  hints: { end: string | null; hold: string | null };
}

export function plateData(scene: Scene, rogue: RogueState): PlateData {
  const { state, seats, ui } = scene;
  const who = partyData(scene, rogue.id).find((m) => m.id === rogue.id);
  if (!who) throw new Error(`No rogue ${rogue.id}`);
  const offered = (kind: "endTurn" | "hold") =>
    seats.includes(rogue.id) &&
    (state.pending?.options.some((o) => o.kind === kind && o.player === rogue.id) ?? false);
  const end = offered("endTurn");
  return {
    who,
    end,
    done: end && turnDone(state, rogue.id),
    asking: end && ui.ending,
    hold: offered("hold") && !ui.ending,
    hints: { end: keyHint("endTurn", ui.device), hold: keyHint("holdTurn", ui.device) },
  };
}

export function PlateView({
  plate,
  onEnd,
  onHold,
  onOverEnd,
}: {
  plate: PlateData;
  onEnd?: (() => void) | undefined;
  onHold?: (() => void) | undefined;
  /** The pointer came onto End turn, or left it: an injury can ask for a roll as the turn ends. */
  onOverEnd?: ((on: boolean) => void) | undefined;
}) {
  const m = plate.who;
  // The turn is theirs whether or not they have done anything with it yet.
  const acting = m.turn === "offered" || m.turn === "acting";
  return (
    <section
      className="r-plate"
      data-motion={anchor.plate(m.id)}
      data-low={m.health <= LOW_HEALTH}
      data-acting={acting}
      aria-label={`${m.name}: ${m.health} of ${m.maxHealth} health, ${gearWords(m)}${
        acting ? `, ${actionWords(m.actions)}` : ""
      }`}
    >
      <div className="r-plate-who" data-details={detailsKey.rogue(m.id)}>
        <span className="r-plate-name">{m.name}</span>
        <span className="r-plate-health" data-motion={anchor.health(m.id)}>
          <span className="r-plate-heart">
            <Glyph name="damage" />
          </span>
          <span className="r-plate-bar">
            {Array.from({ length: m.maxHealth }, (_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: segments are positional
              <span key={i} className="r-plate-seg" data-on={i < m.health} />
            ))}
          </span>
          <span className="r-plate-n">{m.health}</span>
        </span>
        <span className="r-plate-gear" data-motion={anchor.gear(m.id)}>
          <Glyph name="gear" />
          <GearCount gear={m.gear} held={m.heldGear} />
        </span>
        <span className="r-plate-marks">
          <Marks m={m} />
        </span>
        <span className="r-plate-pips" data-motion={anchor.actions(m.id)}>
          <ActionPips className="r-plate-pip" actions={acting ? m.actions : noneLeft(m.actions)} />
        </span>
      </div>
      <div className="r-plate-foot" data-asking={plate.asking}>
        {plate.hold && (
          <Button name="hold" says="Hold" hint={plate.hints.hold} onPress={onHold}>
            Hold
          </Button>
        )}
        <Button
          name="endTurn"
          says={plate.asking ? undefined : "End turn"}
          hint={plate.hints.end}
          kind={plate.done ? "primary" : "plain"}
          disabled={!plate.end}
          onPress={onEnd}
          onPointerEnter={() => onOverEnd?.(true)}
          onPointerLeave={() => onOverEnd?.(false)}
        >
          {plate.asking ? "End anyway?" : "End turn"}
        </Button>
      </div>
    </section>
  );
}
