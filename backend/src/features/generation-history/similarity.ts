// Finds saved generations whose requirements read like a new one. Each
// generation becomes a TF-IDF word vector (words shared by every generation
// count for little, distinctive words count for a lot) and vectors are
// compared with cosine similarity, from 0 (unrelated) to 1 (identical).

export interface SimilarityCandidate {
  id: string;
  title: string;
  updatedAt: Date;
  summary: string | null;
}

export interface SimilarityMatch {
  id: string;
  title: string;
  updatedAt: Date;
  score: number;
}

// Scores at or above this are shown to the user as possible matches
export const MATCH_THRESHOLD = 0.5;
const MAX_MATCHES = 5;

// Structure fields that are not requirement wording
const IGNORED_KEYS = new Set([
  'format',
  'type',
  'label',
  'id',
  'dependsOn',
  'metrics',
  'schemaVersion',
]);

// Common English words plus words every generation contains because of the
// Feature, Backlog Item, and Task format
const STOP_WORDS = new Set(
  `the and for with that this from into are was were will shall should can could
  must may might has have had not but all any each its their they them then than
  when where which who whom what how use used using via per also only such more most
  other some our your you able allow allows new add adds added make makes provide
  provides user users system feature features backlog item items task tasks
  requirement requirements priority effort business value time criticality
  remaining work story points description title`.split(/\s+/),
);

/** The requirement wording in a stored summary, whichever format it was saved in. */
export function extractText(summary: string): string {
  if (!summary.trimStart().startsWith('{')) return summary;
  try {
    const parts: string[] = [];
    const collect = (value: unknown): void => {
      if (typeof value === 'string') parts.push(value);
      else if (Array.isArray(value)) value.forEach(collect);
      else if (value && typeof value === 'object') {
        for (const [key, child] of Object.entries(value)) {
          if (!IGNORED_KEYS.has(key)) collect(child);
        }
      }
    };
    collect(JSON.parse(summary));
    return parts.join(' ');
  } catch {
    return summary;
  }
}

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z][a-z0-9]+/g) ?? []).filter(
    (word) => word.length > 2 && !STOP_WORDS.has(word),
  );
}

function termCounts(words: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  return counts;
}

/** Saved generations similar to the new summary, best match first. */
export function findSimilar(
  summary: string,
  candidates: SimilarityCandidate[],
  threshold = MATCH_THRESHOLD,
): SimilarityMatch[] {
  const saved = candidates.filter((candidate) => candidate.summary);
  const documents = [
    summary,
    ...saved.map((candidate) => candidate.summary!),
  ].map((text) => termCounts(tokenize(extractText(text))));

  // Inverse document frequency across the new generation and the saved ones
  const documentFrequency = new Map<string, number>();
  for (const counts of documents) {
    for (const word of counts.keys()) {
      documentFrequency.set(word, (documentFrequency.get(word) ?? 0) + 1);
    }
  }
  const total = documents.length;
  const vectors = documents.map((counts) => {
    const vector = new Map<string, number>();
    let length = 0;
    for (const [word, count] of counts) {
      const idf =
        Math.log((1 + total) / (1 + documentFrequency.get(word)!)) + 1;
      const weight = (1 + Math.log(count)) * idf;
      vector.set(word, weight);
      length += weight * weight;
    }
    return { vector, length: Math.sqrt(length) };
  });

  const [fresh, ...others] = vectors;
  if (!fresh.length) return [];
  return others
    .map(({ vector, length }, index) => {
      let dot = 0;
      for (const [word, weight] of fresh.vector) {
        dot += weight * (vector.get(word) ?? 0);
      }
      const score = length ? dot / (fresh.length * length) : 0;
      const { id, title, updatedAt } = saved[index];
      return { id, title, updatedAt, score: Math.round(score * 100) / 100 };
    })
    .filter((match) => match.score >= threshold)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_MATCHES);
}
