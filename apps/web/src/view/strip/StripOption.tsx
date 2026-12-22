/** One of the options for the strip across the top, drawn from the same scene as today's (`Round.tsx`). */
import type { RogueId } from "@rogues/engine";
import type { Scene } from "../scene.ts";
import { stripData } from "./data.ts";
import { OptionA } from "./OptionA.tsx";
import { OptionB } from "./OptionB.tsx";
import { OptionC } from "./OptionC.tsx";
import type { StripProps } from "./parts.tsx";
import type { StripVariant } from "./variant.ts";

const OPTIONS = { a: OptionA, b: OptionB, c: OptionC };

export function StripOption({
  variant,
  scene,
  viewed,
  ...rest
}: {
  variant: Exclude<StripVariant, "today">;
  scene: Scene;
  /** The rogue on screen, who is ringed. */
  viewed: RogueId | null;
} & Omit<StripProps, "strip">) {
  const Option = OPTIONS[variant];
  return <Option strip={stripData(scene, viewed)} {...rest} />;
}
