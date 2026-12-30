/**
 * The threat deck, face down in the open, on screen only while the round's
 * threats are drawn: each card is pulled from it to its place beside the
 * "now" box. Between cards it is tucked behind that place, its edge showing.
 * What it holds, and how much of it is left, is never said. The motion layer
 * brings it on, pulls the cards and takes it away.
 */
import cardBackUrl from "../assets/branding/card-back.svg";
import { anchor } from "../game/motions.ts";
import { phaseNow } from "../game/round.ts";
import type { Scene } from "./scene.ts";

export function ThreatDeck({ state }: Pick<Scene, "state">) {
  const on = phaseNow(state) === "threats";
  return (
    <div
      className="r-threat-site"
      aria-hidden="true"
      {...(on && { "data-motion": anchor.threatDeck })}
    >
      <div className="r-threat-deck" data-on={on}>
        <img src={cardBackUrl} alt="" draggable={false} />
        <img src={cardBackUrl} alt="" draggable={false} />
        <img src={cardBackUrl} alt="" draggable={false} />
        <img src={cardBackUrl} alt="" draggable={false} />
      </div>
    </div>
  );
}
