/**
 * Dev only: one view alone, in one example state, for review and screenshots.
 *
 *   /?render=<Component>&example=<name>   that view, in that example
 *   /?render                              every component and its examples, as links
 *
 * Optional: `&skin=<id>`, `&caption=<text>` (a note across the top of the
 * window, drawn as dev chrome so it can't be taken for part of the game),
 * `&width=` and `&height=` (a fixed frame, in pixels).
 *
 * The dev server sends any `/?render` request here (`vite.config.ts`), so the
 * game and its stores are never loaded, and no room is made or joined. Nothing
 * here reaches a production build.
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { DEFAULT_SKIN, SKINS, skinExists } from "../skins/index.ts";
import { COMPONENTS } from "./components.tsx";
import { type ComponentName, EXAMPLES, findExample, runExample } from "./examples.ts";
import "./isolate.css";

const params = new URLSearchParams(window.location.search);

function px(value: string | null): number | undefined {
  const n = value ? Number.parseInt(value, 10) : Number.NaN;
  return Number.isNaN(n) || n <= 0 ? undefined : n;
}

function link(component: string, example: string): string {
  const query = new URLSearchParams({ render: component, example });
  const skin = params.get("skin");
  if (skin) query.set("skin", skin);
  return `/?${query}`;
}

/** Every component and its examples, as links. */
function Index() {
  return (
    <div className="r-isolate-index r-panel">
      <h1>Components in isolation</h1>
      <p>
        <code>/?render=&lt;Component&gt;&amp;example=&lt;name&gt;</code>, plus optional{" "}
        <code>&amp;skin=</code> ({SKINS.map((s) => s.id).join(", ")}), <code>&amp;caption=</code>,{" "}
        <code>&amp;width=</code>, <code>&amp;height=</code>. Examples are in{" "}
        <code>apps/web/src/dev/examples.ts</code>.
      </p>
      {(Object.keys(EXAMPLES) as ComponentName[]).map((name) => {
        const { about, viewport } = COMPONENTS[name];
        return (
          <section key={name}>
            <h2>
              {name} <span className="r-muted">{about}</span>
            </h2>
            <p className="r-muted">
              Reads well at {viewport.width} × {viewport.height}
            </p>
            <ul>
              {EXAMPLES[name].map((e) => (
                <li key={e.name}>
                  <a href={link(name, e.name)}>{e.name}</a>{" "}
                  <span className="r-muted">{e.about}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function Problem({ text }: { text: string }) {
  return (
    <div className="r-isolate-index r-panel" role="alert">
      <p>{text}</p>
      <p>
        <a href="/?render">All components</a>
      </p>
    </div>
  );
}

function Isolated({ component, name }: { component: string; name: string }) {
  const entry = (COMPONENTS as Record<string, (typeof COMPONENTS)[ComponentName]>)[component];
  const example = findExample(component, name);
  if (!entry || !example) return <Problem text={`No example "${name}" for "${component}".`} />;
  let run: ReturnType<typeof runExample>;
  try {
    run = runExample(example);
  } catch (e) {
    return <Problem text={e instanceof Error ? e.message : String(e)} />;
  }
  const problem = entry.problem(run.scene, example);
  if (problem) return <Problem text={`${component} / ${name}: ${problem}`} />;
  const width = px(params.get("width"));
  const height = px(params.get("height"));
  return (
    <div
      className="r-isolate-frame"
      data-component={component}
      data-peek={entry.peek?.(run.scene) ?? undefined}
      data-fixed={width !== undefined || height !== undefined}
      style={{ width, height }}
    >
      <div className="r-isolate-subject">{entry.render(run.scene, example)}</div>
    </div>
  );
}

function Page() {
  const component = params.get("render") ?? "";
  const example = params.get("example");
  const skin = params.get("skin") ?? DEFAULT_SKIN;
  const caption = component && example ? params.get("caption") : null;
  return (
    <div className="r-app" data-skin={skinExists(skin) ? skin : DEFAULT_SKIN}>
      {caption && (
        <div className="r-isolate-caption">
          <span className="r-isolate-caption-tag">Note</span>
          {caption}
        </div>
      )}
      <div className="r-isolate">
        {component === "" ? (
          <Index />
        ) : example ? (
          <Isolated component={component} name={example} />
        ) : (
          <Problem text={`Name an example: /?render=${component}&example=<name>`} />
        )}
      </div>
    </div>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");
createRoot(root).render(
  <StrictMode>
    <Page />
  </StrictMode>,
);
