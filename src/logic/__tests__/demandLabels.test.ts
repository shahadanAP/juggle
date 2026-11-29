import { describe, expect, it } from 'vitest';
import { applicationLabel } from '../demand';

describe('application block titles', () => {
  it('names the company, or the placeholder, never "TBD"', () => {
    expect(applicationLabel({ company: 'ATB Financial', role: 'Analyst' })).toBe('ATB Financial application');
    expect(applicationLabel({ company: 'TBD', role: 'Application 3 of 10' })).toBe('Internship application 3 of 10');
    expect(applicationLabel({ company: ' ', role: 'Data analyst' })).toBe('Data analyst application');
    expect(applicationLabel({ company: 'tbd', role: '' })).toBe('Internship application');
  });
});
