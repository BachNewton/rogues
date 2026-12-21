/**
 * Choosing the rogues for a new game, on the title screen: a tile per rogue,
 * which pressing adds to the team or takes out of it, and Start. Everything a
 * tile says comes from the engine's content. A pure view (`TeamPickerView`)
 * with a thin wrapper that reads the UI store.
 */
import { type CardClass, getRogueDef, type RogueId, type Stat } from "@rogues/engine";
import { useMemo } from "react";
import { useUi } from "../ui/store.ts";
import { startTeam, teamChoices, toggleTeamRogue } from "../ui/team.ts";
import { Glyph } from "./Glyph.tsx";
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
    badge: { id: def.id, name: def.name, classes: def.classes },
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
  return (
    <div className="r-team r-panel">
      <div className="r-menu-head r-system-head">
        <span className="r-menu-title">Choose your rogues</span>
        <button type="button" className="r-button" onClick={() => onBack?.()}>
          Back
        </button>
      </div>
      <div className="r-team-rogues">
        {rogues.map((r, i) => {
          const picked = team.includes(r.badge.id);
          return (
            <button
              key={r.badge.id}
              type="button"
              className="r-team-rogue"
              aria-pressed={picked}
              data-picked={picked}
              data-focused={focused === i}
              onClick={() => onToggle?.(r.badge.id)}
              onPointerEnter={() => onHover?.(i)}
              onFocus={() => onHover?.(i)}
            >
              <span className="r-team-check" aria-hidden="true">
                <Glyph name="success" />
              </span>
              <RogueToken who={r.badge} size="pick" />
              <span className="r-team-name">{r.badge.name}</span>
              <span className="r-team-title">{r.title}</span>
              <span className="r-team-classes">
                {r.classes.map((c) => (
                  <span key={c} className="r-team-class" data-class={c}>
                    {classLabel(c)}
                  </span>
                ))}
                <span
                  className="r-team-health"
                  role="img"
                  title={`${r.health} health`}
                  aria-label={`${r.health} health`}
                >
                  <Glyph name="damage" />
                  <span aria-hidden="true">{r.health}</span>
                </span>
              </span>
              <StatsView stats={r.stats} />
              <span className="r-team-ability">{r.ability}</span>
            </button>
          );
        })}
      </div>
      <div className="r-team-foot">
        {notice && (
          <span className="r-muted" role="status">
            {notice}
          </span>
        )}
        <button
          type="button"
          className="r-button r-team-start"
          aria-disabled={!canStart}
          data-focused={focused === start}
          onClick={() => {
            if (canStart) onStart?.();
          }}
          onPointerEnter={() => onHover?.(start)}
          onFocus={() => onHover?.(start)}
        >
          Start
        </button>
      </div>
    </div>
  );
}

export function TeamPicker() {
  const team = useUi((s) => s.team);
  const index = useUi((s) => s.titleIndex);
  const notice = useUi((s) => s.titleNotice);
  const cursorVisible = useUi((s) => s.cursorVisible);
  const rogues = useMemo(() => teamChoices().map(teamChoice), []);
  return (
    <TeamPickerView
      rogues={rogues}
      team={team}
      focused={cursorVisible ? index : null}
      notice={notice}
      onToggle={toggleTeamRogue}
      onStart={startTeam}
      onBack={() => useUi.getState().setTitle("menu")}
      onHover={(i) => useUi.getState().setTitleIndex(i)}
    />
  );
}
