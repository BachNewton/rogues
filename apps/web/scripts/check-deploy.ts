/**
 * Runs before every deploy, so each live build maps to an exact commit: refuses
 * to deploy uncommitted changes that would reach the build, and warns (without
 * stopping) when the commit isn't pushed yet.
 */
import { git, uncommittedChanges } from "./git.ts";

function main(): number {
  const changes = uncommittedChanges();
  if (changes === null) {
    console.error("Deploy stopped: git couldn't report the working tree's status.");
    return 1;
  }
  if (changes.length > 0) {
    console.error(
      [
        "Deploy stopped: there are uncommitted changes that would reach the build.",
        "Every live build must match a commit, so bug reports can be traced to their code.",
        "Commit or stash these first:",
        ...changes.map((line) => `  ${line}`),
      ].join("\n"),
    );
    return 1;
  }
  const commit = git("rev-parse", "--short", "HEAD") ?? "unknown";
  const upstream = git("rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}");
  if (upstream === null) {
    console.warn(`Warning: deploying ${commit}, but this branch has no upstream to push it to.`);
  } else {
    const ahead = Number(git("rev-list", "--count", `${upstream}..HEAD`) ?? "0");
    if (ahead > 0) {
      console.warn(
        `Warning: deploying ${commit}, which is ${ahead} commit${ahead === 1 ? "" : "s"} ahead of ${upstream}. Push it so reports from this build can be traced.`,
      );
    }
  }
  console.log(`Deploying commit ${commit}.`);
  return 0;
}

process.exitCode = main();
