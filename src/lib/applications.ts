import type { ApplicationTask } from '../types';

/**
 * Applications the goal playbook adds ("10 internship applications") have the company "TBD"
 * until the student names one. Screens show them as "Internship application 3 of 10", never "TBD".
 */
export function isPlaceholderCompany(company: string): boolean {
  const c = company.trim();
  return c === '' || c.toUpperCase() === 'TBD';
}

/** The company, or for a placeholder "Internship application 3 of 10". */
export function applicationName(app: Pick<ApplicationTask, 'company' | 'role'>): string {
  if (!isPlaceholderCompany(app.company)) return app.company.trim();
  const role = app.role.trim();
  if (/^application \d+ of \d+$/i.test(role)) return `Internship ${role.charAt(0).toLowerCase()}${role.slice(1)}`;
  return role || 'Internship application';
}

/** The company as typed, or '' for a placeholder (for initials and message templates). */
export function realCompany(company: string): string {
  return isPlaceholderCompany(company) ? '' : company.trim();
}
