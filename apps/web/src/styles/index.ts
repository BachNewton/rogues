/**
 * The game's styles. Layout lives in `base/`, a stylesheet per part of the UI,
 * which base.css imports in cascade order, and uses only `--r-*` tokens. The
 * look (`look.css`) sets those tokens and how each part looks: colours,
 * type, borders and shadows live there and nowhere else.
 */
// Card titles' face, bundled: free, under the SIL Open Font License (Barlow).
import "@fontsource/barlow-condensed/latin-600.css";
import "./base.css";
import "./look.css";
