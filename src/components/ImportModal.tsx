'use client';

import { useMemo, useState } from 'react';
import { useApp } from '@/lib/AppContext';
import { Candidate, STAGES, STAGE_LABELS } from '@/lib/types';
import {
  ImportField,
  ImportRow,
  downloadTemplate,
  normalizeStage,
  parseCSV,
  parseSpreadsheet,
  validateImportRow,
} from '@/lib/importCandidates';
import Icon from './Icon';

interface ImportModalProps {
  onClose: () => void;
  onImported: (count: number) => void;
}

const IMPORT_FIELDS: { value: ImportField; label: string }[] = [
  { value: 'name', label: 'Full name' },
  { value: 'email', label: 'Email' },
  { value: 'phone', label: 'Phone' },
  { value: 'position', label: 'Position / role' },
  { value: 'stage', label: 'Pipeline stage' },
  { value: 'rating', label: 'Rating' },
  { value: 'experienceLevel', label: 'Experience level' },
  { value: 'source', label: 'Source' },
  { value: 'linkedIn', label: 'LinkedIn' },
];

export default function ImportModal({ onClose, onImported }: ImportModalProps) {
  const { candidates, addCandidates, updateCandidate } = useApp();
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<string, ImportField | ''>>({});
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');

  const loadFile = async (file: File) => {
    setError('');
    setFileName(file.name);
    try {
      let parsedHeaders: string[];
      let parsedRows: string[][];
      if (file.name.toLowerCase().endsWith('.xlsx')) {
        const parsed = await parseSpreadsheet(file);
        parsedHeaders = parsed.headers;
        parsedRows = parsed.rows;
      } else if (file.name.toLowerCase().endsWith('.csv')) {
        const matrix = parseCSV(await file.text());
        [parsedHeaders = [], ...parsedRows] = matrix;
      } else {
        throw new Error('Choose a CSV or .xlsx file.');
      }
      setHeaders(parsedHeaders);
      setRawRows(parsedRows);

      const nextMapping: Record<string, ImportField | ''> = {};
      parsedHeaders.forEach((header) => {
        const normalized = header.toLowerCase().replace(/[^a-z]/g, '');
        const match = IMPORT_FIELDS.find((field) => field.label.toLowerCase().replace(/[^a-z]/g, '') === normalized ||
          field.value.toLowerCase() === normalized ||
          (normalized === 'role' && field.value === 'position') ||
          (normalized === 'fullname' && field.value === 'name'));
        nextMapping[header] = match?.value || '';
      });
      setMapping(nextMapping);
      buildPreview(parsedHeaders, parsedRows, nextMapping);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not read this file.');
    }
  };

  const buildPreview = (currentHeaders: string[], currentRows: string[][], currentMapping: Record<string, ImportField | ''>) => {
    const previewRows: ImportRow[] = [];
    const preview = currentRows.filter((row) => row.some((cell) => cell.trim())).map((row, index) => {
      const values = {} as Record<ImportField, string>;
      IMPORT_FIELDS.forEach(({ value }) => { values[value] = ''; });
      currentHeaders.forEach((header, columnIndex) => {
        const field = currentMapping[header];
        if (field) values[field] = row[columnIndex] ?? '';
      });
      if (!values.stage) values.stage = 'Applied';
      if (values.stage) values.stage = normalizeStage(values.stage);
      values.name = values.name?.trim() || '';
      values.email = values.email?.trim() || '';
      values.phone = values.phone?.trim() || '';
      values.position = values.position?.trim() || '';
      const base: ImportRow = { id: `row-${index}`, values, issues: [], action: 'add' };
      const validated = validateImportRow(base, candidates);
      const earlier = previewRows.find((prior) =>
        (values.email && prior.values.email.toLowerCase() === values.email.toLowerCase()) ||
        (values.phone && prior.values.phone.replace(/[^+\d]/g, '') === values.phone.replace(/[^+\d]/g, ''))
      );
      if (earlier) {
        validated.issues.push(`Likely duplicate within file: row ${Number(earlier.id.replace('row-', '')) + 1}`);
      }
      previewRows.push(validated);
      return validated;
    });
    setRows(preview);
  };

  const updateMapping = (header: string, field: ImportField | '') => {
    const next = { ...mapping, [header]: field };
    setMapping(next);
    buildPreview(headers, rawRows, next);
  };

  const updateRow = (id: string, patch: Partial<ImportRow>) => {
    setRows((current) => current.map((row) => row.id === id ? validateImportRow({ ...row, ...patch }, candidates) : row));
  };

  const updateRowValue = (id: string, field: ImportField, value: string) => {
    setRows((current) => current.map((row) => {
      if (row.id !== id) return row;
      const next = { ...row, values: { ...row.values, [field]: value } };
      return validateImportRow(next, candidates);
    }));
  };

  const canImport = useMemo(() => rows.some((row) => row.action === 'add' && row.issues.filter((issue) => !issue.startsWith('Likely duplicate')).length === 0), [rows]);

  const handleConfirm = () => {
    const additions = rows
      .filter((row) => row.action === 'add')
      .filter((row) => row.issues.filter((issue) => !issue.startsWith('Likely duplicate')).length === 0)
      .map((row) => ({
        name: row.values.name,
        email: row.values.email,
        phone: row.values.phone,
        position: row.values.position,
        stage: normalizeStage(row.values.stage),
        rating: Number(row.values.rating) >= 1 && Number(row.values.rating) <= 5 ? Number(row.values.rating) : 0,
        experienceLevel: row.values.experienceLevel as Candidate['experienceLevel'],
        source: row.values.source as Candidate['source'],
        linkedIn: row.values.linkedIn,
      }));
    let merged = 0;
    rows.filter((row) => row.action === 'merge' && row.duplicateCandidateId).forEach((row) => {
      const existing = candidates.find((candidate) => candidate.id === row.duplicateCandidateId);
      if (!existing) return;
      const updates: Partial<Candidate> = {};
      (['phone', 'position', 'linkedIn'] as const).forEach((field) => {
        if (!existing[field] && row.values[field]) updates[field] = row.values[field];
      });
      if (updates.phone || updates.position || updates.linkedIn) {
        updateCandidate(existing.id, updates);
        merged++;
      }
    });
    const count = addCandidates(additions, 'bulk import');
    onImported(count + merged);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-surface rounded-xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-line">
          <div><h2 className="text-lg font-semibold text-ink">Bulk import candidates</h2><p className="text-xs text-muted">CSV or Excel (.xlsx)</p></div>
          <button onClick={onClose} className="p-1.5 text-muted hover:text-ink rounded-lg hover:bg-black/5" title="Close"><Icon name="close" className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <label className="px-4 py-2 text-sm font-medium text-white bg-accent rounded-md cursor-pointer hover:bg-accent-deep">
              Choose file
              <input type="file" accept=".csv,.xlsx,text/csv" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void loadFile(file); }} />
            </label>
            <button onClick={downloadTemplate} className="px-4 py-2 text-sm font-medium border border-line rounded-md hover:bg-canvas">Download template</button>
            {fileName && <span className="text-xs text-muted">{fileName} · {rawRows.length} rows</span>}
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          {headers.length > 0 && (
            <>
              <div>
                <h3 className="text-[11px] font-semibold text-muted uppercase tracking-[0.14em] mb-2">Match columns</h3>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {headers.map((header) => (
                    <label key={header} className="text-xs text-muted flex items-center justify-between gap-2 border border-line rounded-md px-3 py-2">
                      <span className="truncate">{header}</span>
                      <select value={mapping[header] || ''} onChange={(event) => updateMapping(header, event.target.value as ImportField | '')} className="max-w-36 px-2 py-1 border border-line rounded text-ink bg-white">
                        <option value="">Ignore</option>
                        {IMPORT_FIELDS.map((field) => <option key={field.value} value={field.value}>{field.label}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
              </div>
              <div className="overflow-x-auto border border-line rounded-lg">
                <table className="w-full min-w-[940px] text-sm">
                  <thead className="bg-canvas"><tr>{['Name', 'Email', 'Phone', 'Position', 'Stage', 'Flags', 'Action'].map((label) => <th key={label} className="px-3 py-2 text-left text-[11px] uppercase tracking-wider text-muted">{label}</th>)}</tr></thead>
                  <tbody className="divide-y divide-line">
                    {rows.map((row) => (
                      <tr key={row.id}>
                        {(['name', 'email', 'phone', 'position', 'stage'] as ImportField[]).map((field) => (
                          <td key={field} className="px-2 py-2">
                            {field === 'stage' ? (
                              <select value={normalizeStage(row.values.stage)} onChange={(event) => updateRowValue(row.id, field, event.target.value)} className="w-28 px-2 py-1 border border-line rounded">
                                {STAGES.map((stage) => <option key={stage} value={stage}>{STAGE_LABELS[stage]}</option>)}
                              </select>
                            ) : (
                              <input value={row.values[field]} onChange={(event) => updateRowValue(row.id, field, event.target.value)} className="w-36 px-2 py-1 border border-line rounded" />
                            )}
                          </td>
                        ))}
                        <td className="px-2 py-2 max-w-48 text-xs text-red-600">{row.issues.join('; ') || 'Looks valid'}</td>
                        <td className="px-2 py-2">
                          <select value={row.action} onChange={(event) => updateRow(row.id, { action: event.target.value as ImportRow['action'] })} className="px-2 py-1 border border-line rounded">
                            <option value="add">Add</option>
                            <option value="skip">Skip</option>
                            <option value="merge">Merge missing fields</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-line">
          <button onClick={onClose} className="px-4 py-2 text-sm border border-line rounded-md">Cancel</button>
          <button onClick={handleConfirm} disabled={rows.length === 0 || (!canImport && !rows.some((row) => row.action === 'merge'))} className="px-5 py-2 text-sm font-medium text-white bg-accent rounded-md disabled:bg-muted/30">Confirm import</button>
        </div>
      </div>
    </div>
  );
}
