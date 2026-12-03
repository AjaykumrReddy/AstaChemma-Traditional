import { CODE_ALPHABET, CODE_LENGTH } from '@asta/protocol';

/** The rooms namespace, as far as picking a code needs it. */
interface RoomsNamespace {
  getByName(name: string): { exists(): Promise<boolean> };
}

function randomCode(): string {
  // 32-bit draws keep the modulo bias negligible for a 10-symbol alphabet.
  const words = new Uint32Array(CODE_LENGTH);
  crypto.getRandomValues(words);
  return [...words].map((w) => CODE_ALPHABET[w % CODE_ALPHABET.length]).join('');
}

/**
 * A room code that isn't in use. With 10^4 codes and short-lived rooms (they
 * clear themselves when done) a clash is rare; a few tries is plenty. Null if
 * every try was taken.
 */
export async function freshCode(rooms: RoomsNamespace): Promise<string | null> {
  for (let attempt = 0; attempt < 16; attempt++) {
    const code = randomCode();
    if (!(await rooms.getByName(code).exists())) return code;
  }
  return null;
}
