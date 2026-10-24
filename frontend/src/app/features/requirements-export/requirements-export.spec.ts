import { buildRequirementsCsv, parseRequirementRows } from './requirements-export';

describe('requirements CSV export', () => {
  it('parses requirement hierarchy and labeled estimates for display and export', () => {
    const rows = parseRequirementRows(
      '- Feature: Room Search - Find "available" rooms | Priority: 1 | Effort: 5',
    );
    expect(rows).toEqual([
      {
        type: 'feature',
        label: 'Feature',
        title: 'Room Search',
        description: 'Find "available" rooms',
        metrics: { Priority: '1', Effort: '5' },
      },
    ]);
  });

  it('builds the Azure DevOps hierarchy CSV with the same defaults and filename', () => {
    const file = buildRequirementsCsv(
      [
        '- Feature: Room Search - Find rooms | Priority: 1 | Business Value: 80',
        '- Backlog Item: Capacity - Filter by capacity',
        '- Task: Empty state - Explain when no rooms match | Remaining Work: 3',
        'Extra context is not an Azure DevOps work item.',
      ].join('\n'),
    );

    expect(file?.fileName).toBe('room-search-requirements.csv');
    expect(file?.content).toBe(
      '\uFEFF' +
        [
          'Work Item Type,Title 1,Title 2,Title 3,Description,Priority,Effort,Business Value,Time Criticality,Remaining Work',
          '"Feature","Room Search","","","Find rooms","1","","80","",""',
          '"Product Backlog Item","","Capacity","","Filter by capacity","2","","","",""',
          '"Task","","","Empty state","Explain when no rooms match","2","","","","3"',
        ].join('\r\n'),
    );
  });

  it('returns no export for summaries without requirement rows', () => {
    expect(buildRequirementsCsv('No requirements in the source.')).toBeNull();
  });
});
