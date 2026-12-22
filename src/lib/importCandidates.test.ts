import { describe, expect, it } from 'vitest';
import { Candidate } from './types';
import {
  escapeCSVFormula,
  findLikelyDuplicate,
  normalizeStage,
  parseCSV,
  validateImportRow,
  candidatesToCSV,
  ImportRow,
} from './importCandidates';

describe('candidate import helpers', () => {
  it('parses quoted and messy CSV rows', () => {
    const matrix = parseCSV('Name,Email,Position,Stage\r\n"Doe, Jane",jane@example.com,"Engineer, Platform",offer\r\n');
    expect(matrix[1]).toEqual(['Doe, Jane', 'jane@example.com', 'Engineer, Platform', 'offer']);
  });

  it('defaults invalid stages to applied', () => {
    expect(normalizeStage('made up')).toBe('applied');
    expect(normalizeStage('Interview')).toBe('interview');
  });

  it('flags missing fields and duplicate email or phone', () => {
    const existing = {
      id: '1', name: 'Jane Smith', email: 'jane@example.com', phone: '+1 555 123 4567',
      position: 'Engineer', stage: 'applied', rating: 0, experienceLevel: '', source: '',
      linkedIn: '', notes: [], createdAt: '', updatedAt: '',
    } satisfies Candidate;
    const row: ImportRow = {
      id: 'row-1',
      values: { name: '', email: 'jane@example.com', phone: '', position: '', stage: 'applied', rating: '', experienceLevel: '', source: '', linkedIn: '' },
      issues: [],
      action: 'add',
    };
    expect(validateImportRow(row, [existing]).issues.join(' ')).toContain('Likely duplicate');
    expect(findLikelyDuplicate(row, [existing])?.id).toBe('1');
  });

  it('protects CSV exports against formula injection', () => {
    expect(escapeCSVFormula('=SUM(A1:A2)')).toBe('"\'=SUM(A1:A2)"');
    expect(escapeCSVFormula('+1 555')).toBe('"\'+1 555"');
  });

  it('exports a usable pipeline CSV', () => {
    const csv = candidatesToCSV([{
      id: '1', name: 'Jane', email: 'jane@example.com', phone: '', position: 'Engineer',
      stage: 'applied', rating: 4, experienceLevel: 'senior', source: 'referral',
      linkedIn: '', notes: [], createdAt: '', updatedAt: '',
    }]);
    expect(csv).toContain('"Name","Email","Phone","Position","Stage"');
    expect(csv).toContain('"Jane","jane@example.com"');
  });
});
