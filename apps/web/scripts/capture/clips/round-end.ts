import { clip } from "../clip.ts";
import { reaches, stands } from "../waits.ts";

export default clip({
  about: "The end of a round with an enemy and Varick's arrival: what passes by itself, what waits",
  start: {
    example: "Now/step-enemy-attacks",
    drop: 1,
    more: [{ op: "setAlarm", value: 9 }],
  },
  async play(d) {
    d.caption("Lydia ends the round's last turn, with the Alarm at 9 and a guard next door.");
    await d.hold(2800);
    await d.click("button:End turn", { after: 500 });
    await d.click("button:End anyway?", { after: 0 });
    await d.away();
    await reaches(d, "move");
    d.caption("The guard moves. The map shows it, so there is no box.");
    await reaches(d, "attack");
    d.caption("It attacks Spider, then Lydia. By itself.");
    await reaches(d, "alarm");
    d.caption("The Alarm rises to its threshold. By itself.");
    await stands(d, "Varick, the Prison Warden");
    d.caption("What that brought in waits, for Spider: they draw the first encounter.");
    await d.hold(4600);
    await d.click("button:Continue", { after: 0 });
    d.caption("Spider's encounter waits for Spider.");
    await d.away();
    await d.hold(5200);
    await d.click("button:Continue", { after: 0 });
    d.caption("Lydia's waits for Lydia.");
    await d.away();
    await d.hold(4600);
    await d.click("button:Continue", { after: 0 });
    d.caption("Refresh. By itself.");
    await d.away();
    await reaches(d, "turns");
    d.caption("Spider's turn.");
    await d.hold(2200);
  },
});
