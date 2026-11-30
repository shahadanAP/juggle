import { describe, expect, it } from 'vitest';
import { groundDrafts, readCommitments } from '..';

const today = '2026-11-29';
const read = (text: string) => readCommitments(text, today).items.map((i) => [i.category, i.days.join(','), i.start, i.end, i.level]);

describe('a start and a length make the times', () => {
  it('reads "10 hours from 8 am" on several days, and "cannot be adjusted" as a must', () => {
    expect(read('i need to work 10 hours from 8 am on monday tue wed, and work cannot be adjusted')).toEqual([['work', 'MON,TUE,WED', '08:00', '18:00', 'must']]);
  });
  it('reads "for an hour", "for 2.5 hours" and "an hour and a half"', () => {
    expect(read('gym at 6pm for an hour on friday')).toEqual([['exercise', 'FRI', '18:00', '19:00', 'optional']]);
    expect(read('meeting thursday starting at 2 for 2.5 hours')).toEqual([['custom', 'THU', '14:00', '16:30', 'need']]);
    expect(read('dentist friday 2pm for an hour and a half')).toEqual([['health', 'FRI', '14:00', '15:30', 'need']]);
  });
  it('keeps a stated end over a length', () => {
    expect(read('work saturday 9 to 5 for 8 hours')).toEqual([['work', 'SAT', '09:00', '17:00', 'need']]);
  });
  it('accepts the AI’s times when the student gave a start and a length', () => {
    const quote = 'work 10 hours from 8 am on monday';
    const out = groundDrafts(quote, [{ quote, title: 'Work', category: 'work', days: ['MON'], dates: [], start: '08:00', end: '18:00', level: 'need', inPerson: true }], today);
    expect(out.items.map((i) => [i.start, i.end])).toEqual([['08:00', '18:00']]);
  });

  it('reads "after 3" as when it starts', () => {
    const read = (t: string) => readCommitments(t, today).items.map((i) => [i.days.join(), i.start, i.end]);
    expect(read('put a 4 hour shift on tuesday after 3')).toEqual([['TUE', '15:00', '19:00']]);
    expect(read('work tuesday after 3 for 4 hours')).toEqual([['TUE', '15:00', '19:00']]);
  });
});
