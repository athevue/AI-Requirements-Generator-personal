import { RequirementEditorController } from './requirement-editor-controller';

describe('Requirement editor controller', () => {
  let controller: RequirementEditorController;
  const summary = [
    '- Feature: Search - Find rooms | Priority: 1 | Effort: 5',
    '- Backlog Item: Filters - Filter by capacity | Business Value: 80',
    '- Task: Capacity control - Add an accessible input | Remaining Work: 4',
    '- Backlog Item: Sort - Sort search results',
    '- Feature: Booking - Reserve rooms',
  ].join('\n');

  beforeEach(() => {
    controller = new RequirementEditorController();
    controller.load(summary);
  });

  it('infers a tree, preserves estimates and starts clean', () => {
    expect(controller.tree().map((item) => item.depth)).toEqual([0, 1, 2, 1, 0]);
    expect(controller.selected()?.row.metrics).toEqual({ Priority: '1', Effort: '5' });
    expect(controller.dirty()).toBe(false);
    expect(controller.canUndo()).toBe(false);
  });

  it('reorders a complete subtree and restores it with Undo', () => {
    const original = controller.items();
    controller.drop(original[1].id, original[3].id, 'after');
    expect(controller.items().map((item) => item.row.title)).toEqual([
      'Search',
      'Sort',
      'Filters',
      'Capacity control',
      'Booking',
    ]);
    expect(controller.dirty()).toBe(true);
    expect(controller.validate()).toBeNull();
    controller.undo();
    expect(controller.items()).toEqual(original);
    expect(controller.dirty()).toBe(false);
  });

  it('drops a backlog and its tasks inside another feature and preserves placement on reopen', () => {
    const [feature, backlog, task, , destination] = controller.items();
    controller.drop(backlog.id, destination.id, 'inside');
    expect(controller.items().find((item) => item.id === backlog.id)?.parentId).toBe(
      destination.id,
    );
    expect(controller.items().find((item) => item.id === task.id)?.parentId).toBe(backlog.id);
    expect(controller.validate()).toBeNull();
    const reopened = new RequirementEditorController();
    reopened.load(JSON.stringify({ format: 'requirements-v1', rows: controller.rowsForSave() }));
    expect(reopened.tree().map((item) => [item.row.title, item.depth])).toEqual(
      controller.tree().map((item) => [item.row.title, item.depth]),
    );
    expect(controller.items()[0].id).toBe(feature.id);
  });

  it('rejects cycles, incompatible parents and positions that would change another parent', () => {
    const original = controller.items();
    expect(controller.canDrop(original[0].id, original[2].id, 'inside')).toBe(false);
    expect(controller.canDrop(original[2].id, original[4].id, 'inside')).toBe(false);
    expect(controller.canDrop(original[1].id, original[0].id, 'before')).toBe(false);
    controller.drop(original[0].id, original[2].id, 'inside');
    expect(controller.items()).toEqual(original);
    expect(controller.canUndo()).toBe(false);
  });

  it('undo restores the original generated or unset value instead of a midpoint', () => {
    controller.updateMetric('Priority', '4');
    controller.undo();
    expect(controller.selected()?.row.metrics['Priority']).toBe('1');
    controller.updateMetric('Time Criticality', '75');
    controller.undo();
    expect(controller.selected()?.row.metrics['Time Criticality']).toBeUndefined();
    expect(controller.dirty()).toBe(false);
  });

  it('groups typing into a single undo action without changing the baseline', () => {
    controller.updateField('title', 'Search n');
    controller.updateField('title', 'Search new');
    controller.updateField('title', 'Search new title');
    controller.undo();
    expect(controller.selected()?.row.title).toBe('Search');
    expect(controller.canUndo()).toBe(false);
    expect(controller.dirty()).toBe(false);
  });

  it('requires explicit type, title, and description for an added item', () => {
    controller.add();
    expect(controller.selected()?.row.type).toBe('');
    expect(controller.validate()?.message).toBe('Select a type. Enter a title. Enter a description for this new requirement.');
    controller.updateField('type', 'backlog item');
    controller.updateField('title', '   ');
    expect(controller.validate()?.message).toContain('Enter a title. Enter a description for this new requirement.');
    controller.updateField('title', 'Availability');
    controller.updateField('description', ' \n ');
    expect(controller.validate()?.message).toContain('Enter a description for this new requirement.');
    controller.updateField('description', 'Display live availability');
    controller.moveTo(controller.items()[0].id);
    expect(controller.validate()).toBeNull();
    expect(controller.selected()?.parentId).toBe(controller.items()[0].id);
  });

  it('appends a requirement at the top level and can undo the addition', () => {
    const original = controller.items();
    controller.add();
    expect(controller.items()).toHaveLength(original.length + 1);
    expect(controller.items().at(-1)?.id).toBe(controller.selectedId());
    expect(controller.selected()?.parentId).toBeNull();
    controller.undo();
    expect(controller.items()).toEqual(original);
    expect(controller.dirty()).toBe(false);
  });

  it('deletes a complete subtree and restores its order and selection with undo', () => {
    const selectedId = controller.items()[1].id;
    controller.select(selectedId);
    controller.deleteSelected();
    expect(controller.items().map((item) => item.row.title)).toEqual(['Search', 'Sort', 'Booking']);
    controller.undo();
    expect(controller.items().map((item) => item.row.title)).toEqual([
      'Search',
      'Filters',
      'Capacity control',
      'Sort',
      'Booking',
    ]);
    expect(controller.selectedId()).toBe(selectedId);
  });

  it('allows conversion to a different type once the user chooses a compatible parent', () => {
    const taskId = controller.items()[2].id;
    controller.select(taskId);
    controller.updateField('type', 'backlog item');
    expect(controller.validate()?.message).toContain('Feature parent');
    controller.moveTo(controller.items()[0].id);
    expect(controller.validate()).toBeNull();
    expect(controller.items().map((item) => item.row.title)).toEqual([
      'Search',
      'Filters',
      'Sort',
      'Capacity control',
      'Booking',
    ]);
    expect(
      controller.rowsForSave().find((row) => row.title === 'Capacity control')?.metrics,
    ).toEqual({});
  });

  it('allows promoting a task to a top-level feature and undoing the move', () => {
    controller.select(controller.items()[2].id);
    controller.updateField('type', 'feature');
    expect(controller.validate()?.message).toContain('top level');
    controller.moveTo(null);
    expect(controller.validate()).toBeNull();
    expect(controller.items().at(-1)?.row.title).toBe('Capacity control');
    controller.undo();
    expect(controller.selected()?.parentId).toBe(controller.items()[1].id);
  });

  it('checks descendants when changing the parent type and never creates a cycle', () => {
    const featureId = controller.items()[0].id;
    const backlogId = controller.items()[1].id;
    controller.moveTo(backlogId);
    expect(controller.error()).toContain('inside itself');
    expect(controller.selected()?.parentId).toBeNull();
    controller.updateField('type', 'task');
    expect(controller.parentOptions().map((item) => item.id)).not.toContain(backlogId);
    controller.updateField('type', 'feature');
    expect(controller.validate()).toBeNull();
    controller.select(backlogId);
    controller.updateField('type', 'feature');
    controller.moveTo(null);
    expect(controller.validate()?.message).toContain('Backlog item parent');
    expect(controller.items().some((item) => item.id === featureId)).toBe(true);
  });

  it('preserves existing standalone tasks, backlog items and notes gracefully', () => {
    controller.load(
      'Introduction\n- Task: Existing task\n- Backlog Item: Standalone backlog\n- Feature: Feature\n- Task: Legacy task directly under feature',
    );
    expect(controller.validate()).toBeNull();
    controller.select(controller.items()[1].id);
    controller.updateField('title', 'Updated standalone task');
    expect(controller.validate()).toBeNull();
    expect(controller.rowsForSave()[0].description).toBe('Introduction');
  });

  it('retains multiline and metric-like text without changing whitespace', () => {
    const description = '  First line\nPriority: 99 belongs to the description\n  Last line  ';
    controller.updateField('description', description);
    expect(controller.rowsForSave()[0].description).toBe(description);
  });

  it('shows existing unusual estimates and rejects invalid numbers before saving', () => {
    controller.load('- Feature: Existing - Details | Effort: 34');
    expect(controller.metricOptions('Effort', '34')).toContain('34');
    expect(controller.validate()?.message).toContain('Effort');
    controller.updateMetric('Effort', '');
    controller.updateMetric('Business Value', '0');
    expect(controller.validate()?.message).toContain('Business Value');
    controller.updateMetric('Business Value', '100');
    expect(controller.validate()).toBeNull();
  });

  it('uses a separate draft and undo history for each reusable controller', () => {
    const other = new RequirementEditorController();
    other.load(summary);
    controller.updateField('title', 'Edited');
    expect(other.selected()?.row.title).toBe('Search');
    expect(other.dirty()).toBe(false);
    expect(other.canUndo()).toBe(false);
  });
});
