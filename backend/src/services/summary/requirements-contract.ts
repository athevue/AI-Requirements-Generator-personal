import { Ajv } from 'ajv';

export interface WorkItem {
  title: string;
  description: string;
  priority: number;
}

export interface EstimatedItem extends WorkItem {
  effort: number;
  businessValue: number;
  timeCriticality: number;
}

export interface ProductBacklogItem extends EstimatedItem {
  id: string;
  dependsOn: string[];
  tasks: Array<WorkItem & { remainingWork: number }>;
}

export interface RequirementsDocument {
  schemaVersion: 1;
  title: string;
  description: string;
  features: Array<EstimatedItem & { pbis: ProductBacklogItem[] }>;
}

const text = { type: 'string', minLength: 1, pattern: '\\S' };
const title = { ...text, maxLength: 160 };
const integer = (minimum: number, maximum: number) => ({
  type: 'integer',
  minimum,
  maximum,
});
const object = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const workItem = { title, description: text, priority: integer(1, 4) };
const estimatedItem = {
  ...workItem,
  effort: { type: 'integer', enum: [1, 2, 3, 5, 8, 13, 21] },
  businessValue: integer(1, 100),
  timeCriticality: integer(1, 100),
};

// The full schema is compiled once for server validation.
export const REQUIREMENTS_SCHEMA = object({
  schemaVersion: { type: 'integer', enum: [1] },
  title,
  description: text,
  features: {
    type: 'array',
    maxItems: 1,
    items: object({
      ...estimatedItem,
      pbis: {
        type: 'array',
        minItems: 1,
        maxItems: 100,
        items: object({
          ...estimatedItem,
          id: { type: 'string', pattern: '^PBI-[1-9][0-9]*$' },
          dependsOn: {
            type: 'array',
            maxItems: 100,
            uniqueItems: true,
            items: { type: 'string', pattern: '^PBI-[1-9][0-9]*$' },
          },
          tasks: {
            type: 'array',
            minItems: 1,
            maxItems: 100,
            items: object({ ...workItem, remainingWork: integer(0, 168) }),
          },
        }),
      },
    }),
  },
});

// Providers accept different JSON Schema subsets. Keep structural constraints
// portable; the full schema above still enforces every bound after generation.
function providerSchema(
  schema: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of ['type', 'enum', 'required', 'additionalProperties']) {
    if (key in schema) result[key] = schema[key];
  }
  if (schema.properties) {
    result.properties = Object.fromEntries(
      Object.entries(
        schema.properties as Record<string, Record<string, unknown>>,
      ).map(([name, value]) => [name, providerSchema(value)]),
    );
  }
  if (schema.items)
    result.items = providerSchema(schema.items as Record<string, unknown>);
  return result;
}

export const PROVIDER_REQUIREMENTS_SCHEMA = providerSchema(REQUIREMENTS_SCHEMA);

const ajv = new Ajv({ allErrors: true });
const validate = ajv.compile<RequirementsDocument>(REQUIREMENTS_SCHEMA);

export function parseRequirementsDocument(
  content: string,
): RequirementsDocument {
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    throw new Error('Response must be a JSON object without Markdown fences.');
  }
  if (!validate(value)) {
    // Paths and schema messages only: never echo document content into errors/logs.
    throw new Error(
      (validate.errors ?? [])
        .slice(0, 12)
        .map((error) => `${error.instancePath || '/'} ${error.message}`)
        .join('; '),
    );
  }
  const pbis = value.features.flatMap((feature) => feature.pbis);
  const byId = new Map(pbis.map((pbi) => [pbi.id, pbi]));
  if (byId.size !== pbis.length)
    throw new Error('PBI IDs must be globally unique.');
  for (const pbi of pbis) {
    if (pbi.dependsOn.some((id) => id === pbi.id || !byId.has(id))) {
      throw new Error(
        'PBI dependencies must reference other existing PBI IDs.',
      );
    }
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string): void => {
    if (visiting.has(id))
      throw new Error('PBI dependencies must not contain cycles.');
    if (visited.has(id)) return;
    visiting.add(id);
    for (const dependency of byId.get(id)!.dependsOn) visit(dependency);
    visiting.delete(id);
    visited.add(id);
  };
  for (const id of byId.keys()) visit(id);
  return value;
}
