/**
 * CP-325 · "Find your clinic" by name, the way people type it: any word order, "med spa" for "medical spa",
 * no spaces, and small misspellings ("Dreamscapes" finds Dermscapes). Pure, so it can be tested.
 */
const GENERIC = new Set(["med", "medical", "medi", "spa", "medspa", "medispa", "aesthetic", "aesthetics", "clinic", "center", "centre", "laser", "skin", "wellness", "beauty", "the", "and", "of", "by", "at", "in"]);

export const words = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").split(/[^a-z0-9]+/).filter(Boolean);

/** Edits between two words, a swapped pair of letters counting as one. Stops early past `max`. */
export function editDistance(a: string, b: string, max = 3): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let two: number[] = [], prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + same);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, two[j - 2] + 1);
      cur.push(v);
    }
    if (Math.min(...cur) > max) return max + 1;
    two = prev; prev = cur;
  }
  return prev[b.length];
}

/** 0 = no match; higher is better. */
export function matchScore(query: string, name: string): number {
  const q = words(query), n = words(name);
  if (!q.length || !n.length) return 0;
  const qs = q.join(""), ns = n.join("");
  if (ns === qs) return 100;
  if (ns.startsWith(qs)) return 90;
  if (qs.length >= 2 && ns.includes(qs)) return 80;
  // The words that tell clinics apart must all match; "med spa" and the like don't have to.
  const telling = q.filter((w) => !GENERIC.has(w));
  if (!telling.length) return q.every((w) => n.some((x) => x.startsWith(w))) ? 40 : 0;
  if (telling.every((w) => n.some((x) => x.startsWith(w)))) return 70;
  const near = (w: string, x: string) => w.length >= 5 && w[0] === x[0] && editDistance(w, x, 2) <= (w.length >= 8 ? 2 : 1);
  if (telling.every((w) => n.some((x) => !GENERIC.has(x) && (x.startsWith(w) || near(w, x))))) return 50;
  // Typed with a space in the wrong place ("derm scapes med spa").
  const joined = telling.join("");
  return joined.length >= 5 && n.some((x) => !GENERIC.has(x) && (x.startsWith(joined) || near(joined, x))) ? 45 : 0;
}
