/**
 * The scenario's objectives: a summary at the top left, above the log's
 * button, with a mark for each, and the panel it opens, which says each in
 * full. An objective looks the same wherever it is listed (`ObjectiveList`),
 * the game-over screen included. Pure views: they draw only their props, which
 * `objectivesData` derives from the game. Where an objective stands, and every
 * word and number about it, is the engine's (`missionScore`).
 */
import { type GameState, missionScore, type ObjectiveStatus, type Standing } from "@rogues/engine";
import { anchor } from "../game/motions.ts";
import { CardGlyph } from "./CardGlyph.tsx";
import { detailsKey } from "./detailsKey.ts";
import { Glyph, type GlyphName } from "./Glyph.tsx";
import { Button, Panel } from "./kit.tsx";

/** What each objective's mark shows, by its id; one about an enemy shows that enemy's own icon. */
const GLYPHS: Record<string, GlyphName> = {
  escape: "escaped",
  "escape-all": "everyone",
  "rescue-barlo": "ally",
  "value-of-life": "life",
  "value-of-justice": "justice",
  "no-other-humans": "life",
};

const STANDING_NAMES: Record<Standing, string> = { done: "Done", open: "Open", lost: "Lost" };

/** An objective as a row shows it. */
export interface ObjectiveData {
  id: string;
  glyph: GlyphName;
  /** The enemy it is about, whose icon stands in for the glyph. */
  enemy?: string;
  name: string;
  /** The key objective, rather than an optional one. */
  key: boolean;
  /** What it takes; null when its name says it all. */
  text: string | null;
  standing: Standing;
  /** How far along it is, or what settled it. */
  progress: string | null;
  xp: number;
  /** The card it also earns. */
  card: string | null;
}

export interface ObjectivesData {
  /** In the scenario's order. */
  all: ObjectiveData[];
  /** XP found along the way, which belongs to no objective; null until there is some. */
  found: ObjectiveData | null;
  /** The XP secured so far. */
  xp: number;
}

function objectiveData(o: ObjectiveStatus): ObjectiveData {
  return { ...o, glyph: GLYPHS[o.id] ?? "objective" };
}

export function objectivesData(state: GameState): ObjectivesData {
  const { objectives, foundXp, xp } = missionScore(state);
  return {
    all: objectives.map(objectiveData),
    found:
      foundXp > 0
        ? {
            id: "found",
            glyph: "objective",
            name: "XP found along the way",
            key: false,
            text: null,
            standing: "done",
            progress: null,
            xp: foundXp,
            card: null,
          }
        : null,
    xp,
  };
}

export function ObjectiveGlyph({ objective }: { objective: ObjectiveData }) {
  const { enemy, glyph } = objective;
  return enemy ? <CardGlyph defId={enemy} /> : <Glyph name={glyph} />;
}

/**
 * What an objective is, by its glyph, and where it stands: plain while open,
 * with a tick once done and a cross once lost. `details`: it stands alone, so
 * its objective is its details card; in a row, the row says it.
 */
function ObjectiveMark({
  objective,
  details = false,
}: {
  objective: ObjectiveData;
  details?: boolean;
}) {
  const { standing } = objective;
  return (
    <span
      className="r-objective-mark"
      data-standing={standing}
      data-details={details ? detailsKey.objective(objective.id) : undefined}
      data-motion={details ? anchor.objective(objective.id) : undefined}
      role="img"
      aria-label={STANDING_NAMES[standing]}
    >
      <ObjectiveGlyph objective={objective} />
      {standing !== "open" && (
        <span className="r-objective-badge">
          <Glyph name={standing === "done" ? "success" : "failure"} />
        </span>
      )}
    </span>
  );
}

/**
 * One objective: its mark, what it is and what it's worth, struck through once
 * lost. With `detail`, whether it's a key objective and where it stands in
 * words too.
 */
function ObjectiveRow({
  objective,
  detail = false,
}: {
  objective: ObjectiveData;
  detail?: boolean;
}) {
  const { standing, name, key, text, progress, xp, card } = objective;
  return (
    <li className="r-objective" data-standing={standing}>
      <ObjectiveMark objective={objective} />
      <span className="r-objective-main">
        <span className="r-objective-head">
          <span className="r-objective-name">
            {name}
            {detail && key && <span className="r-objective-key"> · key objective</span>}
          </span>
          <span className="r-objective-reward">
            {card && <span className="r-objective-card">{card} </span>}
            {standing === "done" && "+"}
            {xp} XP
          </span>
        </span>
        {text && <span className="r-objective-text">{text}</span>}
        {detail && progress && (
          <span>
            <span className="r-objective-standing">{STANDING_NAMES[standing]}:</span> {progress}
          </span>
        )}
      </span>
    </li>
  );
}

/** Every objective, a row each, then any XP found along the way. */
export function ObjectiveList({
  objectives: { all, found },
  detail = false,
}: {
  objectives: ObjectivesData;
  detail?: boolean;
}) {
  return (
    <ul className="r-objectives">
      {[...all, ...(found ? [found] : [])].map((o) => (
        <ObjectiveRow key={o.id} objective={o} detail={detail} />
      ))}
    </ul>
  );
}

/** The summary: a mark for each objective, always on screen. It is the one control that opens the panel, and closes it again. */
export function ObjectivesButton({
  objectives,
  open,
  hint,
  onToggle,
}: {
  objectives: ObjectivesData;
  open: boolean;
  hint: string | null;
  onToggle?: () => void;
}) {
  const { all } = objectives;
  const says = open ? "Close the objectives" : "Open the objectives";
  const said = all.map((o) => `${o.name}: ${STANDING_NAMES[o.standing].toLowerCase()}`);
  return (
    <Button
      className="r-left-button r-objectives-button"
      label={`${says}. ${said.join(", ")}`}
      says={says}
      hint={hint}
      expanded={open}
      onPress={onToggle}
    >
      {all.map((o) => (
        <ObjectiveMark key={o.id} objective={o} details />
      ))}
    </Button>
  );
}

/** One objective in full, as its row in the panel: a mark's details card. */
export function ObjectiveCardView({ objective }: { objective: ObjectiveData }) {
  return (
    <ul className="r-panel r-details-face r-objectives">
      <ObjectiveRow objective={objective} detail />
    </ul>
  );
}

/** Every objective in full, then the XP secured so far. The summary above it is its heading. */
export function ObjectivesPanelView({ objectives }: { objectives: ObjectivesData }) {
  return (
    <Panel
      as="section"
      className="r-objectives-panel"
      label="Objectives"
      bodyClassName="r-objectives-body"
    >
      <ObjectiveList objectives={objectives} detail />
      <p className="r-objectives-total">
        <span>Secured so far</span>
        <span>{objectives.xp} XP</span>
      </p>
    </Panel>
  );
}
