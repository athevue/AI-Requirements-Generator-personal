import { BadRequestException } from '@nestjs/common';

export interface RequirementRow {
  type: 'feature' | 'backlog item' | 'task' | 'text';
  label: string;
  title: string;
  description: string;
  metrics: Record<string, string>;
}

const labels = {
  feature: 'Feature',
  'backlog item': 'Backlog item',
  task: 'Task',
  text: '',
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function invalid(message: string): never {
  throw new BadRequestException(message);
}

/** Validate editor input before constructing the versioned, lossless storage format. */
export function parseEditedRequirements(body: unknown): {
  rows: RequirementRow[];
  sourceName: string;
} {
  if (!isRecord(body) || !Array.isArray(body.rows)) {
    invalid('rows must be an array');
  }
  if (body.rows.length > 2_000) invalid('A maximum of 2,000 items is allowed');
  if (body.sourceName !== undefined && typeof body.sourceName !== 'string') {
    invalid('sourceName must be text');
  }

  let words = 0;
  const rows: RequirementRow[] = [];
  for (const [index, row] of body.rows.entries()) {
    const item = `Item ${index + 1}`;
    if (
      !isRecord(row) ||
      typeof row.type !== 'string' ||
      !Object.hasOwn(labels, row.type)
    ) {
      invalid(`${item}: select a valid requirement type`);
    }
    const type = row.type as RequirementRow['type'];
    if (typeof row.title !== 'string' || row.title.length > 500) {
      invalid(`${item}: title must be text of at most 500 characters`);
    }
    if (type !== 'text' && !row.title.trim()) {
      invalid(`${item}: enter a title`);
    }
    if (
      typeof row.description !== 'string' ||
      row.description.length > 200_000
    ) {
      invalid(
        `${item}: description must be text of at most 200,000 characters`,
      );
    }
    if (!isRecord(row.metrics)) invalid(`${item}: metrics must be an object`);

    const allowed =
      type === 'text'
        ? []
        : type === 'task'
          ? ['Priority', 'Remaining Work']
          : ['Priority', 'Effort', 'Business Value', 'Time Criticality'];
    const metrics: Record<string, string> = {};
    for (const [name, value] of Object.entries(row.metrics)) {
      if (!allowed.includes(name) || typeof value !== 'string') {
        invalid(`${item}: invalid ${name} estimate`);
      }
      const trimmed = value.trim();
      if (!trimmed) continue;
      const number = Number(trimmed);
      const valid =
        /^\d+$/.test(trimmed) &&
        Number.isSafeInteger(number) &&
        (name === 'Priority'
          ? number >= 1 && number <= 4
          : name === 'Effort'
            ? [1, 2, 3, 5, 8, 13, 21].includes(number)
            : name === 'Remaining Work'
              ? number >= 0
              : number >= 1 && number <= 100);
      if (!valid) invalid(`${item}: check ${name}`);
      metrics[name] = value;
    }
    words +=
      (row.title.match(/\S+/g)?.length ?? 0) +
      (row.description.match(/\S+/g)?.length ?? 0);
    if (words > 20_000) invalid('Requirements must be 20,000 words or less');
    rows.push({
      type,
      label: labels[type],
      title: row.title,
      description: row.description,
      metrics,
    });
  }

  if (Buffer.byteLength(serializeRequirementRows(rows), 'utf8') > 1_048_576) {
    invalid('Requirements must fit within 1 MB');
  }
  return {
    rows,
    sourceName:
      (typeof body.sourceName === 'string' ? body.sourceName.trim() : '').slice(
        0,
        255,
      ) || 'Edited requirements',
  };
}

export function serializeRequirementRows(rows: RequirementRow[]): string {
  return JSON.stringify({ format: 'requirements-v1', rows });
}
