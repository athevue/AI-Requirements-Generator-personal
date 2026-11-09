import type { RequirementRow } from './requirements-export';

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid requirements object.');
  }
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Invalid requirements text.');
  return value;
}

function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error('Invalid requirements list.');
  return value;
}

function estimate(value: unknown, min: number, max: number): string {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new Error('Invalid requirements estimate.');
  }
  return String(value);
}

function row(value: unknown, type: 'feature' | 'backlog item' | 'task'): RequirementRow {
  const item = object(value);
  const metrics: Record<string, string> = { Priority: estimate(item['priority'], 1, 4) };
  if (type === 'task') {
    metrics['Remaining Work'] = estimate(item['remainingWork'], 0, 168);
  } else {
    metrics['Effort'] = estimate(item['effort'], 1, 21);
    if (![1, 2, 3, 5, 8, 13, 21].includes(Number(metrics['Effort']))) {
      throw new Error('Invalid requirements effort.');
    }
    metrics['Business Value'] = estimate(item['businessValue'], 1, 100);
    metrics['Time Criticality'] = estimate(item['timeCriticality'], 1, 100);
  }
  return {
    type,
    label: type === 'feature' ? 'Feature' : type === 'task' ? 'Task' : 'Backlog item',
    title: text(item['title']),
    description: text(item['description']),
    metrics,
  };
}

// Convert structured data directly: punctuation and multiline descriptions are never parsed as delimiters.
export function structuredRequirementRows(value: unknown): RequirementRow[] {
  const document = object(value);
  if (document['schemaVersion'] !== 1) throw new Error('Unsupported requirements version.');
  text(document['title']);
  const description = text(document['description']);
  const features = list(document['features']);
  if (!features.length) {
    return [{ type: 'text', label: '', title: '', description, metrics: {} }];
  }
  const rows: RequirementRow[] = [];
  const pbiTitles = new Map<string, string>();
  for (const feature of features) {
    for (const value of list(object(feature)['pbis'])) {
      const pbi = object(value);
      const id = text(pbi['id']);
      if (!/^PBI-[1-9][0-9]*$/.test(id) || pbiTitles.has(id)) {
        throw new Error('Invalid requirements PBI ID.');
      }
      pbiTitles.set(id, text(pbi['title']));
    }
  }
  for (const value of features) {
    const feature = object(value);
    const featureRow = row(feature, 'feature');
    rows.push(featureRow);
    const pbis = list(feature['pbis']);
    if (!pbis.length) throw new Error('Feature has no PBIs.');
    for (const value of pbis) {
      const pbi = object(value);
      const pbiRow = row(pbi, 'backlog item');
      const dependencies = list(pbi['dependsOn']).map(text);
      if (dependencies.some((id) => !pbiTitles.has(id) || id === pbi['id'])) {
        throw new Error('Invalid requirements dependency.');
      }
      pbiRow.description += dependencies.length
        ? `\nDepends on: ${dependencies.map((id) => `${id} (${pbiTitles.get(id)})`).join(', ')}.`
        : '\nDependencies: none; can be planned concurrently where resources allow.';
      rows.push(pbiRow);
      const tasks = list(pbi['tasks']);
      if (!tasks.length) throw new Error('PBI has no tasks.');
      rows.push(...tasks.map((task) => row(task, 'task')));
    }
  }
  return rows;
}

export function normalizeGeneratedSummary(value: unknown): string {
  // Older API fixtures and saved generations retain their original text format.
  if (typeof value === 'string') return value;
  structuredRequirementRows(value);
  return JSON.stringify(value);
}
