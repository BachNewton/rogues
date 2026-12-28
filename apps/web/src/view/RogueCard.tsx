/**
 * A rogue as a card, in the lobby: their token on a flat dark ground, with the
 * card's edge in the colours of their two classes. Full, it has everything there is to
 * choose them by, which is all the engine's content: title, classes, health,
 * stats and ability. Mini, once they're taken, it has their name and health,
 * and their full card is their details card.
 */
import { getRogueDef, type RogueId, STATS } from "@rogues/engine";
import { Glyph } from "./Glyph.tsx";
import { RogueToken } from "./RogueBadge.tsx";
import { classLabel, STAT_NAMES } from "./RogueMenu.tsx";

export function RogueCard({ rogue, size }: { rogue: RogueId; size: "full" | "mini" }) {
  const def = getRogueDef(rogue);
  const [first, second] = def.classes;
  return (
    <span className="r-roguecard" data-size={size}>
      <span className="r-roguecard-edge" data-class={first} aria-hidden="true" />
      <span className="r-roguecard-edge" data-class={second} aria-hidden="true" />
      <span className="r-roguecard-art">
        <RogueToken who={{ defId: def.id, name: def.name }} size="stage" />
      </span>
      <span className="r-roguecard-name">
        {size === "full" ? `${def.name}, ${def.title}` : def.name}
      </span>
      <span className="r-roguecard-line">
        {size === "full" && <span>{def.classes.map(classLabel).join(" / ")}</span>}
        <span className="r-roguecard-health" role="img" aria-label={`${def.health} health`}>
          <Glyph name="damage" />
          <span aria-hidden="true">{def.health}</span>
        </span>
      </span>
      {size === "full" && (
        <span className="r-roguecard-text">
          <span className="r-roguecard-stats">
            {STATS.map((stat) => (
              <span key={stat}>
                <b>{def.stats[stat]}</b>
                {STAT_NAMES[stat]}
              </span>
            ))}
          </span>
          <span>{def.ability}</span>
        </span>
      )}
    </span>
  );
}
