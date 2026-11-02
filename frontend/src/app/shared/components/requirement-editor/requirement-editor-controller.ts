import { Injectable, computed, signal } from '@angular/core';
import {
  parseRequirementRows,
  type RequirementRow,
} from '../../../features/requirements-export/requirements-export';

export const REQUIREMENT_TYPES = [
  { value: 'feature', label: 'Feature' },
  { value: 'backlog item', label: 'Backlog item' },
  { value: 'task', label: 'Task' },
];

export interface EditorItem {
  id: string;
  parentId: string | null;
  originalParentId: string | null;
  originalType: string;
  isNew: boolean;
  row: RequirementRow;
}

interface Snapshot {
  items: EditorItem[];
  selectedId: string | null;
}

export interface EditorValidation {
  id: string;
  message: string;
}

export type DropPosition = 'before' | 'after' | 'inside';

const labels: Record<string, string> = {
  feature: 'Feature',
  'backlog item': 'Backlog item',
  task: 'Task',
  text: 'Note',
};

/** A component-scoped controller: each editor has its own draft and undo history. */
@Injectable()
export class RequirementEditorController {
  readonly items = signal<EditorItem[]>([]);
  readonly selectedId = signal<string | null>(null);
  readonly error = signal('');
  readonly status = signal('');
  readonly lastMove = signal<{ id: string } | null>(null);
  readonly validationAttempted = signal(false);
  private readonly history = signal<Snapshot[]>([]);
  private baseline = '';
  private sequence = 0;
  private editGroup = '';

  readonly selected = computed(
    () => this.items().find((item) => item.id === this.selectedId()) ?? null,
  );
  readonly canUndo = computed(() => this.history().length > 0);
  readonly dirty = computed(() => this.snapshotRows(this.items()) !== this.baseline);
  readonly tree = computed(() => {
    const items = this.items();
    const byId = new Map(items.map((item) => [item.id, item]));
    return items.map((item) => {
      let depth = 0;
      let parent = item.parentId;
      while (parent && byId.has(parent) && depth < items.length) {
        depth++;
        parent = byId.get(parent)!.parentId;
      }
      return { ...item, depth, name: this.name(item) };
    });
  });

  load(summary: string): void {
    this.lastMove.set(null);
    this.validationAttempted.set(false);
    this.sequence = 0;
    let feature: string | null = null;
    let backlog: string | null = null;
    let task: string | null = null;
    const items = parseRequirementRows(summary).map((row): EditorItem => {
      const id = this.nextId();
      const parentId =
        row.type === 'feature'
          ? null
          : row.type === 'backlog item'
            ? feature
            : row.type === 'task'
              ? (backlog ?? feature)
              : (task ?? backlog ?? feature);
      if (row.type === 'feature') {
        feature = id;
        backlog = null;
        task = null;
      } else if (row.type === 'backlog item') {
        backlog = id;
        task = null;
      } else if (row.type === 'task') {
        task = id;
      }
      return {
        id,
        parentId,
        originalParentId: parentId,
        originalType: row.type,
        isNew: false,
        row: { ...row, metrics: { ...row.metrics } },
      };
    });
    this.items.set(items);
    this.selectedId.set(items[0]?.id ?? null);
    this.baseline = this.snapshotRows(items);
    this.history.set([]);
    this.error.set('');
    this.status.set('');
    this.endEditGroup();
  }

  select(id: string | null): void {
    this.selectedId.set(id);
    this.error.set('');
    this.endEditGroup();
  }

  name(item: EditorItem): string {
    if (!item.row.type) return 'New requirement';
    return `${labels[item.row.type] ?? item.row.type}: ${
      item.row.type === 'text'
        ? item.row.description.split('\n')[0].slice(0, 80) || 'Untitled note'
        : item.row.title || 'Untitled requirement'
    }`;
  }

  updateField(field: 'title' | 'description' | 'type', value: string): void {
    const item = this.selected();
    if (!item || item.row[field] === value) return;
    this.remember(`${item.id}:${field}`);
    this.items.update((items) =>
      items.map((entry) =>
        entry.id === item.id
          ? {
              ...entry,
              row: {
                ...entry.row,
                [field]: value,
                label: field === 'type' ? (labels[value] ?? '') : entry.row.label,
              },
            }
          : entry,
      ),
    );
    this.error.set('');
    this.status.set('');
  }

  updateMetric(name: string, value: string): void {
    const item = this.selected();
    if (!item || (item.row.metrics[name] ?? '') === value) return;
    this.remember();
    this.items.update((items) =>
      items.map((entry) =>
        entry.id === item.id
          ? { ...entry, row: { ...entry.row, metrics: { ...entry.row.metrics, [name]: value } } }
          : entry,
      ),
    );
    this.error.set('');
    this.status.set('');
  }

  endEditGroup(): void {
    this.editGroup = '';
  }

  add(): void {
    this.remember();
    const items = this.items();
    const parentId = null;
    const id = this.nextId();
    const item: EditorItem = {
      id,
      parentId,
      originalParentId: parentId,
      originalType: '',
      isNew: true,
      row: { type: '', label: '', title: '', description: '', metrics: {} },
    };
    this.items.set([...items, item]);
    this.selectedId.set(id);
    this.error.set('');
    this.status.set('New requirement added. Select its type, title, and description.');
  }

  descendantIds(id: string): Set<string> {
    const descendants = new Set<string>();
    for (const item of this.items()) {
      if (item.parentId === id || (item.parentId && descendants.has(item.parentId))) {
        descendants.add(item.id);
      }
    }
    return descendants;
  }

  deleteSelected(): void {
    const selected = this.selected();
    if (!selected) return;
    this.remember();
    const descendants = this.descendantIds(selected.id);
    const index = this.items().findIndex((item) => item.id === selected.id);
    const remaining = this.items().filter(
      (item) => item.id !== selected.id && !descendants.has(item.id),
    );
    this.items.set(remaining);
    this.selectedId.set(remaining[Math.min(index, remaining.length - 1)]?.id ?? null);
    this.error.set('');
    this.status.set(
      `Deleted ${descendants.size + 1} ${descendants.size ? 'items' : 'item'}. Undo restores the complete group.`,
    );
  }

  parentOptions(): EditorItem[] {
    const selected = this.selected();
    if (!selected) return [];
    const descendants = this.descendantIds(selected.id);
    const parentType =
      selected.row.type === 'backlog item'
        ? 'feature'
        : selected.row.type === 'task'
          ? 'backlog item'
          : null;
    return this.items().filter(
      (item) =>
        item.id !== selected.id && !descendants.has(item.id) && item.row.type === parentType,
    );
  }

  moveTo(parentId: string | null): void {
    const selected = this.selected();
    if (!selected || selected.parentId === parentId) return;
    const descendants = this.descendantIds(selected.id);
    if (parentId === selected.id || (parentId && descendants.has(parentId))) {
      this.error.set('A requirement cannot be placed inside itself or one of its children.');
      return;
    }
    if (parentId && !this.parentOptions().some((item) => item.id === parentId)) {
      this.error.set('Choose a parent that matches this requirement type.');
      return;
    }
    this.remember();
    const moving = this.items()
      .filter((item) => item.id === selected.id || descendants.has(item.id))
      .map((item) => (item.id === selected.id ? { ...item, parentId } : item));
    const remaining = this.items().filter(
      (item) => item.id !== selected.id && !descendants.has(item.id),
    );
    let insertAt = remaining.length;
    if (parentId) {
      const parentDescendants = this.descendantIds(parentId);
      insertAt = remaining.reduce(
        (last, item, index) =>
          item.id === parentId || parentDescendants.has(item.id) ? index + 1 : last,
        0,
      );
    }
    this.items.set([...remaining.slice(0, insertAt), ...moving, ...remaining.slice(insertAt)]);
    this.error.set('');
    this.lastMove.set({ id: selected.id });
    this.status.set('Requirement and its children moved.');
  }

  canDrop(id: string, targetId: string, position: DropPosition): boolean {
    return this.dropItems(id, targetId, position) !== null;
  }

  drop(id: string, targetId: string, position: DropPosition): void {
    const items = this.dropItems(id, targetId, position);
    if (!items || this.snapshotRows(items) === this.snapshotRows(this.items())) return;
    this.remember();
    this.items.set(items);
    this.error.set('');
    this.selectedId.set(id);
    this.lastMove.set({ id });
    this.status.set('Requirement and its children moved.');
  }

  private dropItems(id: string, targetId: string, position: DropPosition): EditorItem[] | null {
    const source = this.items().find((item) => item.id === id);
    const target = this.items().find((item) => item.id === targetId);
    const descendants = this.descendantIds(id);
    if (!source || !target || id === targetId || descendants.has(targetId)) return null;
    const parentId = position === 'inside' ? target.id : target.parentId;
    const parent = this.items().find((item) => item.id === parentId);
    if (parentId !== source.parentId) {
      const expected =
        source.row.type === 'backlog item'
          ? 'feature'
          : source.row.type === 'task'
            ? 'backlog item'
            : null;
      if (
        source.row.type === 'text' ||
        (expected ? parent?.row.type !== expected : parentId !== null)
      ) {
        return null;
      }
    }
    const moving = this.items()
      .filter((item) => item.id === id || descendants.has(item.id))
      .map((item) => (item.id === id ? { ...item, parentId } : item));
    const remaining = this.items().filter((item) => item.id !== id && !descendants.has(item.id));
    const targetDescendants = this.descendantIds(targetId);
    const insertAt =
      position === 'before'
        ? remaining.findIndex((item) => item.id === targetId)
        : remaining.reduce(
            (last, item, index) =>
              item.id === targetId || targetDescendants.has(item.id) ? index + 1 : last,
            0,
          );
    const result = [...remaining.slice(0, insertAt), ...moving, ...remaining.slice(insertAt)];
    // Saved documents infer their hierarchy from row order. Never silently
    // change another item's parent when the reordered document is reopened.
    let feature: string | null = null;
    let backlog: string | null = null;
    let task: string | null = null;
    for (const item of result) {
      const inferred =
        item.row.type === 'feature'
          ? null
          : item.row.type === 'backlog item'
            ? feature
            : item.row.type === 'task'
              ? (backlog ?? feature)
              : (task ?? backlog ?? feature);
      if (item.row.type && inferred !== item.parentId) return null;
      if (item.row.type === 'feature') {
        feature = item.id;
        backlog = null;
        task = null;
      } else if (item.row.type === 'backlog item') {
        backlog = item.id;
        task = null;
      } else if (item.row.type === 'task') task = item.id;
    }
    return result;
  }

  placementError(item: EditorItem): string {
    if (item.row.type === 'text' || !item.row.type) return '';
    const parent = this.items().find((entry) => entry.id === item.parentId);
    const originalPlacement =
      !item.isNew &&
      item.row.type === item.originalType &&
      item.parentId === item.originalParentId &&
      (!parent || parent.row.type === parent.originalType);
    if (originalPlacement) return '';
    if (item.row.type === 'feature') {
      return item.parentId === null
        ? ''
        : 'Features belong at the top level. Choose Top level for Parent.';
    }
    if (item.row.type === 'backlog item') {
      return parent?.row.type === 'feature'
        ? ''
        : 'Backlog items need a Feature parent. Choose a Feature in Parent.';
    }
    if (item.row.type === 'task') {
      return parent?.row.type === 'backlog item'
        ? ''
        : 'Tasks need a Backlog item parent. Choose a Backlog item in Parent.';
    }
    return 'Select a requirement type.';
  }

  requiresParent(item: EditorItem): boolean {
    return item.row.type === 'backlog item' || item.row.type === 'task';
  }

  requiredFieldErrors(
    item: EditorItem,
  ): Partial<Record<'type' | 'title' | 'description' | 'parent', string>> {
    const errors: Partial<Record<'type' | 'title' | 'description' | 'parent', string>> = {};
    if (!['feature', 'backlog item', 'task', 'text'].includes(item.row.type)) {
      errors.type = 'Select a type.';
    }
    if (item.row.type !== 'text' && !item.row.title.trim()) errors.title = 'Enter a title.';
    if ((item.isNew || item.row.type === 'text') && !item.row.description.trim()) {
      errors.description =
        item.row.type === 'text'
          ? 'Enter text for this note.'
          : 'Enter a description for this new requirement.';
    }
    const placement = this.placementError(item);
    if (placement) errors.parent = placement;
    return errors;
  }

  fieldError(item: EditorItem, field: 'type' | 'title' | 'description' | 'parent'): string {
    return this.validationAttempted() ? (this.requiredFieldErrors(item)[field] ?? '') : '';
  }

  validate(): EditorValidation | null {
    this.validationAttempted.set(true);
    // The persistence format stores the ordered rows. Check that reopening those
    // rows will infer the same parents, including around legacy standalone items.
    const inferredParents = new Map<string, string | null>();
    let feature: string | null = null;
    let backlog: string | null = null;
    for (const item of this.items()) {
      if (item.row.type === 'feature') {
        inferredParents.set(item.id, null);
        feature = item.id;
        backlog = null;
      } else if (item.row.type === 'backlog item') {
        inferredParents.set(item.id, feature);
        backlog = item.id;
      } else if (item.row.type === 'task') {
        inferredParents.set(item.id, backlog ?? feature);
      }
    }
    for (const item of this.items()) {
      let message = Object.values(this.requiredFieldErrors(item)).join(' ');
      if (
        !message &&
        inferredParents.has(item.id) &&
        inferredParents.get(item.id) !== item.parentId
      ) {
        message =
          'This position no longer matches the requirement’s parent. Add or choose a compatible Parent to keep it in the correct group.';
      }
      if (!message) {
        for (const name of this.editableMetrics(item.row.type)) {
          const value = item.row.metrics[name]?.trim();
          if (!value) continue;
          const number = Number(value);
          const valid =
            /^\d+$/.test(value) &&
            Number.isSafeInteger(number) &&
            (name === 'Priority'
              ? number >= 1 && number <= 4
              : name === 'Effort'
                ? [1, 2, 3, 5, 8, 13, 21].includes(number)
                : name === 'Remaining Work'
                  ? number >= 0
                  : number >= 1 && number <= 100);
          if (!valid) {
            message = `Check ${name}. Choose a valid value or Not set.`;
            break;
          }
        }
      }
      if (message) {
        this.selectedId.set(item.id);
        this.error.set(message);
        this.endEditGroup();
        return { id: item.id, message };
      }
    }
    this.error.set('');
    return null;
  }

  rowsForSave(): RequirementRow[] {
    return this.items().map(({ row }) => ({
      type: row.type,
      label: row.type === 'text' ? '' : (labels[row.type] ?? ''),
      title: row.title,
      description: row.description,
      metrics: Object.fromEntries(
        Object.entries(row.metrics).filter(
          ([name, value]) => this.editableMetrics(row.type).includes(name) && value.trim(),
        ),
      ),
    }));
  }

  undo(): void {
    const history = this.history();
    if (!history.length) return;
    const snapshot = history[history.length - 1];
    this.items.set(snapshot.items);
    this.selectedId.set(snapshot.selectedId);
    this.history.set(history.slice(0, -1));
    this.error.set('');
    this.status.set('Last change undone.');
    this.endEditGroup();
  }

  editableMetrics(type: string): string[] {
    if (type === 'text' || !type) return [];
    return type === 'task'
      ? ['Priority', 'Remaining Work']
      : ['Priority', 'Effort', 'Business Value', 'Time Criticality'];
  }

  metricOptions(name: string, current = ''): string[] {
    const values =
      name === 'Priority'
        ? [1, 2, 3, 4]
        : name === 'Effort'
          ? [1, 2, 3, 5, 8, 13, 21]
          : name === 'Remaining Work'
            ? Array.from({ length: 169 }, (_, index) => index)
            : Array.from({ length: 100 }, (_, index) => index + 1);
    const options = values.map(String);
    return current && !options.includes(current) ? [current, ...options] : options;
  }

  private nextId(): string {
    return `requirement-${++this.sequence}`;
  }

  private remember(group = ''): void {
    if (!group || group !== this.editGroup) {
      this.history.update((history) => [
        ...history.slice(-99),
        { items: this.items(), selectedId: this.selectedId() },
      ]);
    }
    this.editGroup = group;
  }

  private snapshotRows(items: EditorItem[]): string {
    return JSON.stringify(
      items.map(({ row, parentId }) => ({
        ...row,
        parentId,
        metrics: Object.fromEntries(
          Object.entries(row.metrics)
            .filter(([, value]) => value !== '')
            .sort(),
        ),
      })),
    );
  }
}
