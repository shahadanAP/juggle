import { describe, expect, it } from 'vitest';
import { applicationName, isPlaceholderCompany, realCompany } from '../applications';

describe('placeholder applications from the goal playbook', () => {
  it('never shows "TBD" as a name', () => {
    expect(isPlaceholderCompany('TBD')).toBe(true);
    expect(isPlaceholderCompany(' tbd ')).toBe(true);
    expect(isPlaceholderCompany('')).toBe(true);
    expect(applicationName({ company: 'TBD', role: 'Application 3 of 10' })).toBe('Internship application 3 of 10');
    expect(applicationName({ company: 'TBD', role: 'Data analyst' })).toBe('Data analyst');
    expect(applicationName({ company: '', role: '' })).toBe('Internship application');
    expect(realCompany('TBD')).toBe('');
  });

  it('keeps real company names as typed', () => {
    expect(isPlaceholderCompany('ATB Financial')).toBe(false);
    expect(applicationName({ company: ' ATB Financial ', role: 'Intern' })).toBe('ATB Financial');
    expect(realCompany('TD Bank')).toBe('TD Bank');
  });
});
