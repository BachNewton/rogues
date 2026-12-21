/** Room codes: four characters, each room's unique, handed out from a counter. */
import { CODE_ALPHABET, type RoomCode } from "./protocol.ts";

/** How many four-character codes there are: 32^4 = 2^20. */
export const CODE_COUNT = CODE_ALPHABET.length ** 4;

// Multiplying by an odd number modulo a power of two is a bijection, so counters
// 0 … CODE_COUNT-1 map to every code exactly once, in an order that doesn't look
// sequential.
const SCRAMBLE = 747_797;
const OFFSET = 181_665;

/** The code for the `index`-th room made. Codes repeat only after CODE_COUNT rooms. */
export function codeFor(index: number): RoomCode {
  let x = (((index % CODE_COUNT) * SCRAMBLE + OFFSET) % CODE_COUNT) >>> 0;
  let code = "";
  for (let i = 0; i < 4; i++) {
    code = CODE_ALPHABET[x % 32] + code;
    x = Math.floor(x / 32);
  }
  return code;
}
