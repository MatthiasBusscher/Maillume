// Compact homoglyph handling for brand-lookalike checks (#233). The table is a
// small hand-picked subset of Cyrillic and Greek letters that render like
// Latin ones; it is not a copy of Unicode's confusables.txt.

const SCRIPT_CONFUSABLES: Record<string, string> = {
  // Cyrillic
  "а": "a", "в": "b", "е": "e", "ё": "e", "к": "k", "м": "m", "н": "h",
  "о": "o", "р": "p", "с": "c", "т": "t", "у": "y", "х": "x", "і": "i",
  "ї": "i", "ј": "j", "ѕ": "s", "ԁ": "d", "ԛ": "q", "ԝ": "w", "һ": "h",
  "ӏ": "l", "ү": "y",
  // Greek
  "α": "a", "β": "b", "ε": "e", "ι": "i", "κ": "k", "ν": "v", "ο": "o",
  "ρ": "p", "τ": "t", "υ": "u", "χ": "x",
};

const DIGIT_CONFUSABLES: Record<string, string> = {
  "0": "o", "1": "l", "3": "e", "4": "a", "5": "s", "7": "t",
};

/** Maps lookalike Cyrillic and Greek letters to Latin; used for message text. */
export function toLatinLookalikes(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[Ͱ-ϿЀ-ӿԀ-ԯ]/g, (char) => {
      const lower = char.toLowerCase();
      const mapped = SCRIPT_CONFUSABLES[lower];
      if (!mapped) return char;
      return char === lower ? mapped : mapped.toUpperCase();
    });
}

/** The visual skeleton of a domain token, for comparison with brand names. */
export function domainTokenSkeleton(token: string): string {
  return toLatinLookalikes(token.toLowerCase())
    .toLowerCase()
    .replace(/[013457]/g, (digit) => DIGIT_CONFUSABLES[digit] ?? digit)
    .replace(/rn/g, "m")
    .replace(/vv/g, "w");
}

// Unit symbols such as "μg" or "kΩ" mix scripts legitimately.
const UNIT_LETTERS = /[μµΩΩω]/gu;

/** True when a word mixes Latin letters with Cyrillic or Greek letters. */
export function hasMixedScriptWord(text: string): boolean {
  for (const word of text.replace(UNIT_LETTERS, "").match(/[\p{L}\p{M}]+/gu) ?? []) {
    if (/\p{Script=Latin}/u.test(word) && /[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(word)) {
      return true;
    }
  }
  return false;
}

// Letter pairs that look alike at a glance; one such substitution in a long
// brand name counts as a lookalike, an arbitrary substitution does not.
const VISUAL_PAIRS = new Set(["mn", "nm", "il", "li", "uv", "vu", "ce", "ec", "oa", "ao"]);

export function isVisualSubstitution(a: string, b: string): boolean {
  return VISUAL_PAIRS.has(a + b);
}

/** Decodes punycode ("xn--") labels; returns the label unchanged on failure. */
export function decodePunycodeLabel(label: string): string {
  if (!label.startsWith("xn--")) return label;
  try {
    return decodePunycode(label.slice(4));
  } catch {
    return label;
  }
}

// RFC 3492 decoder (bootstring parameters for punycode).
function decodePunycode(input: string): string {
  const base = 36, tMin = 1, tMax = 26, skew = 38, damp = 700;
  const output: number[] = [];
  let n = 128, i = 0, bias = 72;
  const delimiter = input.lastIndexOf("-");
  for (let j = 0; j < Math.max(delimiter, 0); j += 1) {
    output.push(input.charCodeAt(j));
  }
  for (let index = delimiter > 0 ? delimiter + 1 : 0; index < input.length;) {
    const oldI = i;
    for (let w = 1, k = base; ; k += base) {
      if (index >= input.length) throw new Error("invalid punycode");
      const code = input.charCodeAt(index++);
      const digit = code - 48 < 10 ? code - 22 : code - 65 < 26 ? code - 65 : code - 97 < 26 ? code - 97 : base;
      if (digit >= base) throw new Error("invalid punycode");
      i += digit * w;
      const t = k <= bias ? tMin : k >= bias + tMax ? tMax : k - bias;
      if (digit < t) break;
      w *= base - t;
    }
    const length = output.length + 1;
    let delta = oldI === 0 ? Math.floor((i - oldI) / damp) : (i - oldI) >> 1;
    delta += Math.floor(delta / length);
    let k = 0;
    while (delta > ((base - tMin) * tMax) >> 1) {
      delta = Math.floor(delta / (base - tMin));
      k += base;
    }
    bias = k + Math.floor(((base - tMin + 1) * delta) / (delta + skew));
    n += Math.floor(i / length);
    i %= length;
    output.splice(i, 0, n);
    i += 1;
  }
  return String.fromCodePoint(...output);
}
