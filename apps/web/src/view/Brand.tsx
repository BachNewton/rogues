/**
 * The game's branding as the UI draws it: the mark (a keyhole in a gold pip),
 * and the wordmark, the game's name in the brand's face (`--r-font-brand`,
 * Bebas Neue) and the text colour, so every skin colours it.
 */
import markUrl from "../assets/branding/mark.svg";

/** The mark alone. Decorative wherever the wordmark or the game's name sits beside it. */
export function Mark({ className }: { className?: string }) {
  return <img className={className} src={markUrl} alt="" />;
}

/** The game's name as its wordmark. The part that styles it (`r-title-wordmark`) sets it in capitals. */
export function Wordmark({ className }: { className?: string }) {
  return <span className={className}>Rogues</span>;
}
