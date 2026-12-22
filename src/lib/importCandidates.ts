import { Candidate, STAGES, Stage } from './types';
import { validateEmail, validateName, validatePhone, validatePosition } from './validation';

export type ImportField = 'name' | 'email' | 'phone' | 'position' | 'stage' | 'rating' | 'experienceLevel' | 'source' | 'linkedIn';

export interface ImportRow {
  id: string;
  values: Record<ImportField, string>;
  issues: string[];
  duplicateCandidateId?: string;
  duplicateBy?: 'email' | 'phone';
  action: 'add' | 'skip' | 'merge';
  mergeTargetId?: string;
}

export function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') {
        value += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (char === ',' && !quoted) {
      row.push(value);
      value = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(value);
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
      value = '';
    } else {
      value += char;
    }
  }
  row.push(value);
  if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  return rows;
}

export async function parseSpreadsheet(file: File): Promise<{ headers: string[]; rows: string[][] }> {
  const XLSX = await import('xlsx');
  const bytes = await file.arrayBuffer();
  const workbook = XLSX.read(bytes, { type: 'array' });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const matrix = XLSX.utils.sheet_to_json<(string | number | boolean | null)[]>(sheet, { header: 1, defval: '' });
  const [headers = [], ...data] = matrix;
  return {
    headers: headers.map((header) => String(header).trim()),
    rows: data.map((row) => row.map((cell) => String(cell ?? '').trim())),
  };
}

export function normalizeStage(value: string): Stage {
  const normalized = value.trim().toLowerCase();
  const match = STAGES.find((stage) => stage === normalized || stageLabel(stage).toLowerCase() === normalized);
  return match ?? 'applied';
}

function stageLabel(stage: Stage): string {
  return stage.charAt(0).toUpperCase() + stage.slice(1);
}

export function findLikelyDuplicate(row: ImportRow, candidates: Candidate[]): Candidate | undefined {
  const email = row.values.email.trim().toLowerCase();
  if (email) {
    const byEmail = candidates.find((candidate) => candidate.email.toLowerCase() === email);
    if (byEmail) return byEmail;
  }
  const phone = row.values.phone.replace(/[^+\d]/g, '');
  if (phone) {
    const byPhone = candidates.find((candidate) => candidate.phone.replace(/[^+\d]/g, '') === phone);
    if (byPhone) return byPhone;
  }
  return undefined;
}

export function validateImportRow(row: ImportRow, candidates: Candidate[] = []): ImportRow {
  const issues: string[] = [];
  const name = validateName(row.values.name);
  const email = validateEmail(row.values.email);
  const phone = validatePhone(row.values.phone);
  const position = validatePosition(row.values.position);
  if (!name.isValid) issues.push(name.error || 'Invalid name');
  if (!email.isValid) issues.push(email.error || 'Invalid email');
  if (!phone.isValid) issues.push(phone.error || 'Invalid phone');
  if (!position.isValid) issues.push(position.error || 'Invalid position');

  const duplicate = findLikelyDuplicate(row, candidates);
  if (duplicate) {
    issues.push(`Likely duplicate: ${duplicate.name}`);
  }
  return {
    ...row,
    issues,
    duplicateCandidateId: duplicate?.id,
    duplicateBy: row.values.email.trim() && duplicate?.email.toLowerCase() === row.values.email.trim().toLowerCase() ? 'email' : duplicate ? 'phone' : undefined,
  };
}

export function escapeCSVFormula(value: unknown): string {
  let text = value == null ? '' : String(value);
  if (/^[=+@-]/.test(text) || /^\t/.test(text) || /^\r/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

export function candidatesToCSV(candidates: Candidate[]): string {
  const headers = ['Name', 'Email', 'Phone', 'Position', 'Stage', 'Rating', 'Experience Level', 'Source', 'LinkedIn'];
  const lines = [headers.map(escapeCSVFormula).join(',')];
  candidates.forEach((candidate) => lines.push([
    candidate.name,
    candidate.email,
    candidate.phone,
    candidate.position,
    candidate.stage,
    candidate.rating,
    candidate.experienceLevel,
    candidate.source,
    candidate.linkedIn,
  ].map(escapeCSVFormula).join(',')));
  return lines.join('\r\n');
}

export function downloadTemplate() {
  const csv = ['Name', 'Email', 'Phone', 'Position', 'Stage', 'Rating', 'Experience Level', 'Source', 'LinkedIn']
    .map(escapeCSVFormula).join(',') + '\r\n' +
    ['Jane Smith', 'jane@example.com', '+1 555 123 4567', 'Senior Engineer', 'Applied', '4', 'senior', 'job-board', 'https://linkedin.com/in/janesmith']
    .map(escapeCSVFormula).join(',');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'candid-candidate-template.csv';
  anchor.click();
  URL.revokeObjectURL(url);
}
