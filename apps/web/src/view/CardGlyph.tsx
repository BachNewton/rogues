/** A card's own icon drawn as a glyph: in the colour of the text around it, at the size a glyph has there. */
import { cardIcon } from "./cardArt.ts";

export function CardGlyph({ defId }: { defId: string }) {
  const image = `url("${cardIcon(defId)}")`;
  return (
    <span className="r-glyph r-card-glyph" style={{ maskImage: image, WebkitMaskImage: image }} />
  );
}
