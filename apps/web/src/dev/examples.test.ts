import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COMPONENTS } from "./components.tsx";
import { type ComponentName, EXAMPLES, runExample } from "./examples.ts";

const all = (Object.keys(EXAMPLES) as ComponentName[]).flatMap((component) =>
  EXAMPLES[component].map((example) => ({ component, example })),
);

describe("isolation examples", () => {
  it("have unique names within each component", () => {
    for (const component of Object.keys(EXAMPLES) as ComponentName[]) {
      const names = EXAMPLES[component].map((e) => e.name);
      expect(new Set(names).size, component).toBe(names.length);
    }
  });

  it.each(all.map((a) => [`${a.component} / ${a.example.name}`, a] as const))(
    "%s runs through the engine and renders",
    (_, { component, example }) => {
      // Throws, naming the step, if the engine refuses any of the example's commands.
      const { scene } = runExample(example);
      const entry = COMPONENTS[component];
      expect(entry.problem(scene, example)).toBeNull();
      const html = renderToStaticMarkup(entry.render(scene, example));
      expect(html).not.toBe("");
      // No browser tooltips: what a thing says on hover is on its details card.
      expect(html).not.toMatch(/<[^>]*\stitle=|<title\b/);
    },
  );
});
