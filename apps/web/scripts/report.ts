/**
 * `pnpm report <file>`: replays a bug report through the engine and prints what
 * the game looked like as text: the report, the build comparison, the board,
 * the pending prompt and the recent log. Runs on Node's own TypeScript support.
 *
 * It lives in apps/web so `@rogues/engine` resolves from here and the client's
 * plain-language helpers can be shared.
 */
import { existsSync, readFileSync } from "node:fs";
import { basename, isAbsolute, join, resolve } from "node:path";
import {
  actionsLeftText,
  type GameState,
  getCardDef,
  type Prompt,
  rebuildGame,
} from "@rogues/engine";
import { cardDef, location, rogueName, shownSide } from "../src/game/describe.ts";
import { describeEvent } from "../src/game/events.ts";
import { buildComparison, parseReport, type Report } from "../src/report/format.ts";
import { buildInfo, ROOT } from "./git.ts";

const LOG_LINES = 30;

function findFile(arg: string): string | null {
  if (isAbsolute(arg)) return existsSync(arg) ? arg : null;
  const bases = [process.env.INIT_CWD, process.cwd(), ROOT, join(ROOT, "reports")];
  for (const base of bases) {
    if (!base) continue;
    const path = resolve(base, arg);
    if (existsSync(path)) return path;
  }
  return null;
}

function heading(text: string): string {
  return `\n${text}\n${"-".repeat(text.length)}`;
}

function cardName(state: GameState, uid: number): string {
  try {
    return cardDef(state, uid).name;
  } catch {
    return `card ${uid}`;
  }
}

function place(state: GameState, cell: string | null): string {
  if (!cell) return "off the map";
  try {
    return `${cell} ${shownSide(location(state, cell)).name}`;
  } catch {
    return cell;
  }
}

function promptLines(prompt: Prompt): string[] {
  const trigger = prompt.trigger ? ` (trigger: ${prompt.trigger.kind})` : "";
  return [
    `${prompt.kind}: ${prompt.message}${trigger}`,
    ...prompt.options.map((o) => `  ${o.player}: ${o.label}  [${o.id}]`),
  ];
}

function buildSection(report: Report, file: string): string[] {
  const running = buildInfo();
  const cmp = buildComparison(report.build, running);
  const dirty = (d: boolean) => (d ? " (uncommitted changes)" : "");
  const lines = [
    heading(`Build: ${cmp.label}`),
    `Report:  ${report.build.commit}${dirty(report.build.dirty)}`,
    `Current: ${running.commit}${dirty(running.dirty)}`,
  ];
  if (cmp.detail) lines.push(cmp.detail);
  if (cmp.label === "different build" && report.build.commit !== "unknown") {
    const short = report.build.commit.slice(0, 7);
    const folder = resolve(ROOT, "..", `rogues-${short}`);
    lines.push(
      "",
      "To replay it on the report's own code:",
      `  git -C "${ROOT}" worktree add "${folder}" ${report.build.commit}`,
      `  cd "${folder}"`,
      "  pnpm install",
      `  pnpm report "${file}"`,
      `When done: git -C "${ROOT}" worktree remove "${folder}"`,
    );
  }
  if (report.build.dirty) {
    lines.push(
      "The report's build had uncommitted changes, which git doesn't have: even its own commit may not replay it exactly.",
    );
  }
  return lines;
}

function main(): number {
  const arg = process.argv[2];
  if (!arg) {
    console.error("Usage: pnpm report <report.json>   (a path, or a file name in reports/)");
    return 2;
  }
  const file = findFile(arg);
  if (!file) {
    console.error(`No such report: ${arg}`);
    return 2;
  }

  let report: Report;
  try {
    report = parseReport(JSON.parse(readFileSync(file, "utf8")));
  } catch (e) {
    console.error(`Couldn't read ${file}: ${e instanceof Error ? e.message : String(e)}`);
    return 1;
  }

  const out: string[] = [];
  out.push(
    `${report.kind === "bug" ? "Bug report" : "Feedback"}: ${basename(file)}`,
    `Filed ${report.filedAt}`,
    "",
    report.text || "(no text)",
  );
  out.push(...buildSection(report, file));

  const { game, applied, divergence } = rebuildGame(report.replay);
  const state = game.state;
  const total = report.replay.commands.length;
  out.push(heading("Replay"));
  out.push(`Seed ${report.replay.setup.seed}, rogues ${report.replay.setup.rogues.join(", ")}`);
  out.push(`Applied ${applied} of ${total} commands.`);
  if (divergence) {
    out.push(
      `${divergence.message}`,
      `  Command ${divergence.at}: ${JSON.stringify(divergence.command)}`,
      "  The engine offered instead:",
      ...(divergence.offered
        ? promptLines(divergence.offered).map((l) => `    ${l}`)
        : ["    nothing: the game was over"]),
      "Everything below is the game as far as the replay agreed.",
    );
  }

  out.push(heading("Game"));
  const active = state.rogues.find((r) => r.id === state.activeRogue);
  out.push(
    `Round ${state.round}, ${state.phase} phase, Alarm ${state.alarm}` +
      (active ? `, ${rogueName(state, active.id)}'s turn (${actionsLeftText(active)})` : ""),
  );
  if (state.result) {
    out.push(
      `Game over: escaped ${state.result.escaped.join(", ") || "nobody"}, dead ${state.result.dead.join(", ") || "nobody"}, ${state.result.xp} XP`,
    );
  }

  for (const r of state.rogues) {
    out.push(heading(`${rogueName(state, r.id)} (${r.id})`));
    out.push(
      `${r.status}, at ${place(state, r.location)}`,
      `Health ${r.health}/${r.maxHealth}, gear ${r.gear}${r.hidden ? ", hidden" : ""}`,
      `Hand: ${r.hand.map((u) => cardName(state, u)).join(", ") || "empty"}`,
      `In play: ${
        r.inPlay
          .map(
            (c) =>
              cardName(state, c.uid) +
              (c.usesLeft !== null ? ` (${c.usesLeft} uses)` : "") +
              (c.exhausted ? " (exhausted)" : ""),
          )
          .join(", ") || "nothing"
      }`,
      `Deck ${r.deck.length}, discard ${r.discard.length}`,
    );
  }

  out.push(heading("Enemies"));
  if (state.enemies.length === 0) out.push("None");
  for (const e of state.enemies) {
    const def = getCardDef(e.defId);
    const health = def.category === "enemy" ? def.health(state) : 0;
    out.push(`${def.name} at ${place(state, e.location)}, ${health - e.damage}/${health} health`);
  }

  out.push(heading("Locations"));
  for (const l of state.locations) {
    const side = shownSide(l).name;
    const facts = [
      l.revealed || l.back === null ? "face up" : "face down",
      l.locks > 0 ? `${l.locks} lock${l.locks === 1 ? "" : "s"}` : null,
      l.attachments.length > 0
        ? `attached: ${l.attachments.map((u) => cardName(state, u)).join(", ")}`
        : null,
    ].filter(Boolean);
    out.push(`${l.cell} ${side}: ${facts.join(", ")}`);
  }

  out.push(heading("Waiting on"));
  out.push(...(state.pending ? promptLines(state.pending) : ["Nothing: the game is over"]));

  const c = report.client;
  out.push(heading("What the player's screen showed"));
  out.push(
    `${c.device}, ${Math.round(c.viewport.width)}x${Math.round(c.viewport.height)}`,
    `Open: ${
      [
        c.open.menu
          ? c.open.menu.kind === "cell"
            ? `menu for ${place(state, c.open.menu.cell)}`
            : c.open.menu.kind === "rogue"
              ? `menu for ${c.open.menu.rogue}`
              : `menu for ${cardName(state, c.open.menu.uid)}`
          : null,
        c.open.prompt ? `prompt "${c.open.prompt.message}"` : null,
        c.open.debug ? "debug panel" : null,
        c.open.left,
        c.open.gameOver ? "game over screen" : null,
      ]
        .filter(Boolean)
        .join(", ") || "nothing"
    }`,
  );
  if (c.error) out.push(`Refused command on screen: ${c.error}`);

  out.push(heading(`Last ${LOG_LINES} log lines`));
  const lines = state.log
    .map((e) => describeEvent(state, e))
    .filter((t): t is string => t !== null)
    .slice(-LOG_LINES);
  out.push(...(lines.length > 0 ? lines : ["(empty)"]));

  console.log(out.join("\n"));
  return 0;
}

process.exitCode = main();
