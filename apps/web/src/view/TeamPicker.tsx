/**
 * Choosing the rogues for a new game, on the title screen: a tile per rogue,
 * which pressing adds to the team or takes out of it, and Start. Everything a
 * tile says comes from the engine's content. A pure view (`TeamPickerView`).
 */
import { type CardClass, getRogueDef, MAX_ROGUES, type RogueId, type Stat } from "@rogues/engine";
import { Glyph } from "./Glyph.tsx";
import { Button, Panel } from "./kit.tsx";
import { type RogueBadge, RogueToken } from "./RogueBadge.tsx";
import { classLabel, StatsView } from "./RogueMenu.tsx";

/** What a rogue's tile shows: who they are and what they bring. */
export interface TeamChoice {
  badge: RogueBadge;
  title: string;
  classes: readonly [CardClass, CardClass];
  stats: Record<Stat, number>;
  health: number;
  ability: string;
}

export function teamChoice(id: RogueId): TeamChoice {
  const def = getRogueDef(id);
  return {
    badge: { id: def.id, defId: def.id, name: def.name, classes: def.classes },
    title: def.title,
    classes: def.classes,
    stats: def.stats,
    health: def.health,
    ability: def.ability,
  };
}

export interface TeamPickerProps {
  rogues: readonly TeamChoice[];
  /** The rogues chosen, in the order they were chosen. */
  team: readonly RogueId[];
  /** Where the keyboard and gamepad cursor is: a rogue's tile by its index, or Start after them; null when hidden. */
  focused: number | null;
  /** A line beside Start, such as "Making a game…" or why it couldn't be made. */
  notice: string | null;
  onToggle?: (rogue: RogueId) => void;
  onStart?: () => void;
  onBack?: () => void;
  /** The pointer or Tab reached the tile or Start at this index. */
  onHover?: (index: number) => void;
}

export function TeamPickerView({
  rogues,
  team,
  focused,
  notice,
  onToggle,
  onStart,
  onBack,
  onHover,
}: TeamPickerProps) {
  const start = rogues.length;
  const canStart = team.length > 0;
  const full = team.length >= MAX_ROGUES;
  return (
    <Panel
      className="r-team"
      label="Choose your rogues"
      title="Choose your rogues"
      leave={{ label: "Back", onPress: onBack }}
      note={notice}
      actions={
        <Button
          kind="primary"
          disabled={!canStart}
          focused={focused === start}
          onPress={onStart}
          onPointerEnter={() => onHover?.(start)}
          onFocus={() => onHover?.(start)}
        >
          Start
        </Button>
      }
      bodyClassName="r-team-rogues"
    >
      {rogues.map((r, i) => {
        const picked = team.includes(r.badge.id);
        return (
          <button
            key={r.badge.id}
            type="button"
            className="r-team-rogue"
            aria-pressed={picked}
            data-picked={picked}
            aria-disabled={full && !picked}
            data-focused={focused === i}
            onClick={() => onToggle?.(r.badge.id)}
            onPointerEnter={() => onHover?.(i)}
            onFocus={() => onHover?.(i)}
          >
            <span className="r-team-check" aria-hidden="true">
              <Glyph name="success" />
            </span>
            <span className="r-team-head">
              <RogueToken who={r.badge} size="pick" />
              <span className="r-team-who">
                <span className="r-team-name">{r.badge.name}</span>
                <span className="r-team-title">{r.title}</span>
              </span>
              <span className="r-team-classes">
                {r.classes.map((c) => (
                  <span key={c} className="r-team-class" data-class={c}>
                    {classLabel(c)}
                  </span>
                ))}
                <span className="r-team-health" role="img" aria-label={`${r.health} health`}>
                  <Glyph name="damage" />
                  <span aria-hidden="true">{r.health}</span>
                </span>
              </span>
            </span>
            <StatsView stats={r.stats} />
            <span className="r-team-ability">{r.ability}</span>
          </button>
        );
      })}
    </Panel>
  );
}
