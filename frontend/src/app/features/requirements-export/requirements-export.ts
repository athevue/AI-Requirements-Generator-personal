import { structuredRequirementRows } from './structured-requirements';

export const METRIC_COLUMNS = [
  'Priority',
  'Effort',
  'Business Value',
  'Time Criticality',
  'Remaining Work',
];

export interface RequirementRow {
  type: string;
  label: string;
  title: string;
  description: string;
  metrics: Record<string, string>;
}

export interface RequirementsCsv {
  fileName: string;
  content: string;
}

export function parseRequirementRows(summary: string): RequirementRow[] {
  // Read both saved editor rows and nested AI output before the legacy text format.
  if (summary.trimStart().startsWith('{')) {
    let structured = false;
    try {
      const document: unknown = JSON.parse(summary);
      if (document && typeof document === 'object') {
        if ('format' in document && document.format === 'requirements-v1') {
          structured = true;
          if (
            'rows' in document &&
            Array.isArray(document.rows) &&
            document.rows.every(isRequirementRow)
          ) {
            return document.rows.map((row) => ({ ...row, metrics: { ...row.metrics } }));
          }
          throw new Error('Invalid saved editor rows');
        }
        if ('schemaVersion' in document) {
          structured = true;
          return structuredRequirementRows(document);
        }
      }
    } catch {
      if (structured) {
        return [
          {
            type: 'text',
            label: '',
            title: '',
            metrics: {},
            description: 'Saved requirements could not be read. Please generate them again.',
          },
        ];
      }
      // Legacy generated text may start with a brace; keep the original parser.
    }
  }
  const rows: RequirementRow[] = [];
  for (const line of summary.split(/\r?\n/)) {
    const text = line.trim();
    if (text === '') continue;

    const match = text.match(/^(?:[-*•]\s+)?(Feature|Backlog Item|Task):\s*(.+)$/i);
    if (!match) {
      rows.push({ type: 'text', label: '', title: '', description: line, metrics: {} });
      continue;
    }

    const type = match[1].toLowerCase();
    const label =
      type === 'feature' ? 'Feature' : type === 'backlog item' ? 'Backlog item' : 'Task';
    const metrics: Record<string, string> = {};
    const metricPattern =
      /\s*[|;,(]?\s*\b(Priority|Effort|Business Value|Time Criticality|Remaining Work)\s*[:=]\s*(\d+)(?:\s*hours?|\s*h|\s*pts?|\s*points?)?\)?/gi;
    const content = match[2]
      .replace(metricPattern, (_all, name: string, value: string) => {
        const known = METRIC_COLUMNS.find((column) => column.toLowerCase() === name.toLowerCase());
        if (known) metrics[known] = value;
        return '';
      })
      .replace(/\s*\|\s*$/, '')
      .trim();

    const separator = content.match(/\s+[-–—]\s+/);
    let title = content;
    let description = '';
    if (separator?.index !== undefined) {
      title = content.slice(0, separator.index);
      description = content.slice(separator.index + separator[0].length);
    }

    rows.push({ type, label, title, description, metrics });
  }
  return rows;
}

function isRequirementRow(value: unknown): value is RequirementRow {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<RequirementRow>;
  return (
    ['feature', 'backlog item', 'task', 'text'].includes(row.type ?? '') &&
    typeof row.label === 'string' &&
    typeof row.title === 'string' &&
    typeof row.description === 'string' &&
    !!row.metrics &&
    typeof row.metrics === 'object' &&
    !Array.isArray(row.metrics) &&
    Object.values(row.metrics).every((metric) => typeof metric === 'string')
  );
}

export function buildRequirementsCsv(
  source: string | readonly RequirementRow[],
  date = new Date(),
): RequirementsCsv | null {
  const levels: Record<string, { level: number; workItemType: string }> = {
    feature: { level: 1, workItemType: 'Feature' },
    'backlog item': { level: 2, workItemType: 'Product Backlog Item' },
    task: { level: 3, workItemType: 'Task' },
  };
  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;
  const lines = [
    ['Work Item Type', 'Title 1', 'Title 2', 'Title 3', 'Description', ...METRIC_COLUMNS].join(','),
  ];
  const rows = typeof source === 'string' ? parseRequirementRows(source) : source;

  for (const row of rows) {
    const info = levels[row.type];
    if (!info) continue;
    const titles = ['', '', ''];
    titles[info.level - 1] = row.title.trim();
    const metrics = METRIC_COLUMNS.map((name) =>
      name === 'Priority' ? row.metrics[name]?.trim() || '2' : (row.metrics[name] ?? ''),
    );
    lines.push(
      [info.workItemType, ...titles, row.description.trim(), ...metrics].map(escape).join(','),
    );
  }

  if (lines.length === 1) return null;

  const firstFeature = rows.find((row) => row.type === 'feature');
  const slug = (firstFeature?.title ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/, '');
  return {
    fileName: slug
      ? `${slug}-requirements.csv`
      : `requirements-${date.toISOString().slice(0, 10)}.csv`,
    content: '\uFEFF' + lines.join('\r\n'),
  };
}

export function downloadRequirementsCsv(file: RequirementsCsv): void {
  const blob = new Blob([file.content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.fileName;
  link.click();
  URL.revokeObjectURL(url);
}
