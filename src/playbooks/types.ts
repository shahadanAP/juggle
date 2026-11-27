// Types used only by src/playbooks/ (owner: Prajnya). Copied from docs/tasks/prajnya.md.
import type { GoalType } from '../types/index.js';

export interface GoalTemplate { key: string; type: GoalType; title: string; target: string;
  description: string; defaultPriority: 1 | 2 | 3 | 4; }
export interface Issue { field: string; severity: 'error' | 'warning' | 'info'; message: string; }
