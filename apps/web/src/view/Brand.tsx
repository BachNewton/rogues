/**
 * The game's branding as the UI draws it: the mark (a keyhole in a gold pip),
 * and the wordmark, drawn in the text colour so every skin colours it.
 */
import markUrl from "../assets/branding/mark.svg";

/** The mark alone. Decorative wherever the wordmark or the game's name sits beside it. */
export function Mark({ className }: { className?: string }) {
  return <img className={className} src={markUrl} alt="" />;
}

/** The wordmark's letters, as in `assets/branding/link-preview.svg`: where each starts, and its strokes. */
const LETTERS: readonly (readonly [number, string])[] = [
  [0, "M0,100 V0 H42 A28,28 0 0 1 42,56 H0 M38,56 L70,100"],
  [98, "M35,0 A35,35 0 0 1 70,35 V65 A35,35 0 0 1 0,65 V35 A35,35 0 0 1 35,0 Z"],
  [191, "M66.7,20.2 A35,35 0 0 0 0,35 V65 A35,35 0 0 0 70,65 V54 H40"],
  [287, "M0,0 V65 A35,35 0 0 0 70,65 V0"],
  [387, "M68,0 H0 V100 H68 M0,50 H54"],
  [
    470,
    "M63.6,12.5 A33,25 0 0 0 35,0 A33,25 0 0 0 35,50 A33,25 0 0 1 35,100 A33,25 0 0 1 6.4,87.5",
  ],
];

/** "ROGUES" in the game's own letters. It is the game's name wherever it's shown, so it carries the name. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="-9 -9 558 118"
      role="img"
      aria-label="Rogues"
      fill="none"
      stroke="currentColor"
      strokeWidth={18}
    >
      {LETTERS.map(([x, d]) => (
        <path key={x} transform={`translate(${x} 0)`} d={d} />
      ))}
    </svg>
  );
}
