import { buildRequirementsCsv, parseRequirementRows } from './requirements-export';

describe('requirements CSV export', () => {
  it('reads edited documents losslessly and handles an intentionally empty document', () => {
    const rows = [
      {
        type: 'feature',
        label: 'Feature',
        title: 'Room - booking',
        description: 'Keep Priority: 2 | text\nand <script>literal</script>',
        metrics: { Priority: '3' },
      },
    ];
    const parsed = parseRequirementRows(JSON.stringify({ format: 'requirements-v1', rows }));
    expect(parsed).toEqual(rows);
    expect(buildRequirementsCsv(parsed)?.content).toContain(
      'Keep Priority: 2 | text\nand <script>literal</script>',
    );
    expect(parseRequirementRows(JSON.stringify({ format: 'requirements-v1', rows: [] }))).toEqual(
      [],
    );
    expect(parseRequirementRows('{This remains plain text}')[0].description).toBe(
      '{This remains plain text}',
    );
    expect(
      parseRequirementRows(JSON.stringify({ format: 'requirements-v1', rows: [null] }))[0].type,
    ).toBe('text');
  });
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

  it('builds the Azure DevOps hierarchy CSV with default priority and the feature filename', () => {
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

  it('exports edited rows directly, preserving multiline text and defaulting an unset priority', () => {
    const file = buildRequirementsCsv(
      [
        {
          type: 'task',
          label: 'Task',
          title: 'Approve - booking',
          description: 'Check Priority: 2\nthen approve "booking"',
          metrics: {},
        },
      ],
      new Date('2026-10-26T00:00:00Z'),
    );
    expect(file?.fileName).toBe('requirements-2026-10-26.csv');
    expect(file?.content).toContain(
      '"Task","","","Approve - booking","Check Priority: 2\nthen approve ""booking""","2","","","",""',
    );
    expect(buildRequirementsCsv([])).toBeNull();
  });
});
