import { describe, expect, it } from 'vitest';
import { inGroup, readTitle, titleLikeness } from '../titles';

describe('titleLikeness', () => {
  it('sees one item behind different spellings', () => {
    expect(titleLikeness('Assignment Four', 'Assignment #4')).toBe(1);
    expect(titleLikeness('HW 3', 'Homework 3')).toBe(1);
    expect(titleLikeness('FNCE 341 Mid-term', 'Midterm Exam', 'FNCE 341')).toBe(1);
    expect(titleLikeness('Quiz 1: Chapters 1-3', 'Quiz 1')).toBeGreaterThan(0.9);
  });

  it('keeps different items apart', () => {
    expect(titleLikeness('Quiz 1', 'Quiz 10')).toBe(0);
    expect(titleLikeness('Final', 'Final Project')).toBeLessThan(0.6);
    expect(titleLikeness('Project - Report', 'Project - Presentation')).toBeLessThan(0.6);
    expect(titleLikeness('constructor', 'toString')).toBe(0);
  });

  it('knows a numbered item belongs to its group', () => {
    expect(inGroup(readTitle('Quiz 3'), readTitle('Quizzes'))).toBe(true);
    expect(inGroup(readTitle('Lab Quiz 3'), readTitle('Quizzes'))).toBe(false);
    expect(inGroup(readTitle('Quiz'), readTitle('Quizzes'))).toBe(false);
  });
});
