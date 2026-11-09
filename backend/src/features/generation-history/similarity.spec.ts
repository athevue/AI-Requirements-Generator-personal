import { extractText, findSimilar, tokenize } from './similarity.js';

function generated(title: string, items: string[]) {
  return JSON.stringify({
    schemaVersion: 1,
    title,
    description: `${title} project`,
    features: [
      {
        title,
        description: items[0],
        priority: 1,
        effort: 5,
        businessValue: 80,
        timeCriticality: 60,
        pbis: items.slice(1).map((item, index) => ({
          id: `PBI-${index + 1}`,
          title: item,
          description: item,
          priority: 2,
          effort: 3,
          businessValue: 50,
          timeCriticality: 40,
          dependsOn: [],
          tasks: [],
        })),
      },
    ],
  });
}

const booking = generated('Room Booking Portal', [
  'Staff reserve meeting rooms online and see room availability by floor',
  'Calendar shows room availability for each building floor',
  'Reservation confirmation email sent to the organizer',
  'Cancel a room reservation before the meeting starts',
]);
const bookingAgain = generated('Meeting Room Reservations', [
  'Employees reserve meeting rooms online and check availability per floor',
  'Availability calendar for every floor of each building',
  'Organizer receives a reservation confirmation email',
  'Organizer can cancel the reservation before the meeting',
]);
const payroll = generated('Payroll Processing', [
  'Calculate employee salaries, overtime, and tax deductions each pay period',
  'Generate payslips as PDF for every employee',
  'Direct deposit file exported to the bank',
  'Year end tax forms for payroll records',
]);
const saved = (id: string, summary: string | null) => ({
  id,
  title: id,
  updatedAt: new Date('2026-11-01T00:00:00Z'),
  summary,
});

describe('generation similarity', () => {
  it('finds a reworded generation of the same project', () => {
    const matches = findSimilar(bookingAgain, [
      saved('booking', booking),
      saved('payroll', payroll),
    ]);
    expect(matches.map((match) => match.id)).toEqual(['booking']);
    expect(matches[0].score).toBeGreaterThanOrEqual(0.5);
    expect(matches[0].score).toBeLessThan(1);
  });

  it('scores an exact copy as 1', () => {
    expect(findSimilar(booking, [saved('booking', booking)])[0].score).toBe(1);
  });

  it('ignores unrelated projects even though they share the requirements format', () => {
    expect(findSimilar(payroll, [saved('booking', booking)])).toEqual([]);
  });

  it('skips generations without requirements and returns nothing when there are none', () => {
    expect(findSimilar(booking, [saved('empty', null)])).toEqual([]);
    expect(findSimilar(booking, [])).toEqual([]);
  });

  it('returns at most five matches, best first', () => {
    const many = Array.from({ length: 7 }, (_, index) =>
      saved(`copy-${index}`, index === 3 ? booking : bookingAgain),
    );
    const matches = findSimilar(booking, many);
    expect(matches).toHaveLength(5);
    expect(matches[0].id).toBe('copy-3');
  });

  it('reads editor rows, AI output, and plain text, skipping structure fields', () => {
    const rows = JSON.stringify({
      format: 'requirements-v1',
      rows: [
        {
          type: 'feature',
          label: 'Feature',
          title: 'Room booking',
          description: 'Reserve rooms',
          metrics: { Priority: '1' },
        },
      ],
    });
    expect(extractText(rows)).toBe('Room booking Reserve rooms');
    expect(extractText(booking)).not.toContain('PBI-1');
    expect(extractText('Plain legacy text')).toBe('Plain legacy text');
  });

  it('drops common words and format words when tokenizing', () => {
    expect(tokenize('The user shall reserve a Feature room, Task 12')).toEqual([
      'reserve',
      'room',
    ]);
  });
});
