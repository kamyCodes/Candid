'use client';

import { useState } from 'react';
import { useApp } from '@/lib/AppContext';
import { validateEmail, validatePhone, validateName, validatePosition } from '@/lib/validation';
import Icon from './Icon';

interface CVResult {
  fileName: string;
  unreadable: boolean;
  extractionError?: string;
  missingFields: string[];
  name: string;
  email: string;
  phone: string;
  role: string;
  skills: string[];
  action?: 'add' | 'skip';
  duplicateCandidateId?: string;
}

interface CVScreenModalProps {
  onClose: () => void;
  onImported: (count: number) => void;
}

export default function CVScreenModal({ onClose, onImported }: CVScreenModalProps) {
  const { candidates, addCandidates } = useApp();
  const [results, setResults] = useState<CVResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const scan = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setError('');
    const form = new FormData();
    Array.from(files).slice(0, 10).forEach((file) => form.append('files', file));
    try {
      const response = await fetch('/api/cv-screen', { method: 'POST', body: form });
      const body = await response.text();
      let payload: unknown;
      try {
        payload = JSON.parse(body);
      } catch {
        throw new Error(response.ok
          ? 'The screening service returned an invalid response. Try again.'
          : `CV screening failed (HTTP ${response.status}). Check the server logs and try again.`);
      }
      if (!payload || typeof payload !== 'object') {
        throw new Error('The screening service returned an invalid response. Try again.');
      }
      const responseData = payload as { error?: unknown; results?: unknown };
      if (!response.ok) {
        throw new Error(typeof responseData.error === 'string'
          ? responseData.error
          : `CV screening failed (HTTP ${response.status}).`);
      }
      if (!Array.isArray(responseData.results) || !responseData.results.every(isCVResult)) {
        throw new Error('The screening service returned incomplete results. Try again.');
      }
      const seenEmails = new Set<string>();
      const seenPhones = new Set<string>();
      const reviewed: CVResult[] = responseData.results.map((result) => {
        const duplicate = candidates.find((candidate) =>
          (result.email && candidate.email.toLowerCase() === result.email.toLowerCase()) ||
          (result.phone && candidate.phone.replace(/[^+\d]/g, '') === result.phone.replace(/[^+\d]/g, ''))
        );
        const missing = [...result.missingFields];
        if (result.name && !validateName(result.name).isValid) missing.push('name');
        if (result.email && !validateEmail(result.email).isValid) missing.push('email');
        if (result.phone && !validatePhone(result.phone).isValid) missing.push('phone');
        if (result.role && !validatePosition(result.role).isValid) missing.push('role');
        const emailKey = result.email.toLowerCase();
        const phoneKey = result.phone.replace(/[^+\d]/g, '');
        const withinFileDuplicate = (emailKey && seenEmails.has(emailKey)) || (phoneKey && seenPhones.has(phoneKey));
        if (emailKey) seenEmails.add(emailKey);
        if (phoneKey) seenPhones.add(phoneKey);
        if (withinFileDuplicate) missing.push('duplicate within upload');
        return { ...result, missingFields: [...new Set(missing)], duplicateCandidateId: duplicate?.id, action: result.unreadable || result.extractionError ? 'skip' : 'add' };
      });
      setResults(reviewed);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'CV screening failed.');
    } finally {
      setBusy(false);
    }
  };

  const updateResult = (index: number, field: 'name' | 'email' | 'phone' | 'role' | 'skills', value: string) => {
    setResults((current) => current.map((row, rowIndex) => rowIndex === index
      ? { ...row, [field]: field === 'skills' ? value.split(',').map((skill) => skill.trim()).filter(Boolean) : value }
      : row));
  };

  const setAction = (index: number, action: 'add' | 'skip') => {
    setResults((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, action } : row));
  };

  const confirm = () => {
    const additions = results.filter((row) => row.action === 'add' && !row.unreadable).map((row) => ({
      name: row.name.trim(),
      email: row.email.trim().toLowerCase(),
      phone: row.phone.trim(),
      position: row.role.trim(),
      stage: 'applied' as const,
      rating: 0,
      experienceLevel: '' as const,
      source: '' as const,
      linkedIn: '',
      skills: row.skills,
    })).filter((row) => row.name && row.email && validateName(row.name).isValid && validateEmail(row.email).isValid);
    const count = addCandidates(additions, 'CV');
    onImported(count);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-surface rounded-xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-line">
          <div><h2 className="text-lg font-semibold text-ink">Screen CVs</h2><p className="text-xs text-muted">PDF only · up to 10 files · 5 MB each</p></div>
          <button onClick={onClose} className="p-1.5 text-muted hover:text-ink rounded-lg hover:bg-black/5" title="Close"><Icon name="close" className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <label className="inline-flex px-4 py-2 text-sm font-medium text-white bg-accent rounded-md cursor-pointer hover:bg-accent-deep">
            {busy ? 'Screening...' : 'Upload CV PDFs'}
            <input type="file" accept="application/pdf,.pdf" multiple disabled={busy} className="hidden" onChange={(event) => void scan(event.target.files)} />
          </label>
          {error && <p className="text-sm text-red-600">{error}</p>}
          {results.length > 0 && (
            <div className="overflow-x-auto border border-line rounded-lg">
              <table className="w-full min-w-[1050px] text-sm">
                <thead className="bg-canvas"><tr>{['File', 'Name', 'Email', 'Phone', 'Role', 'Skills', 'Flags', 'Action'].map((label) => <th key={label} className="px-3 py-2 text-left text-[11px] uppercase tracking-wider text-muted">{label}</th>)}</tr></thead>
                <tbody className="divide-y divide-line">
                  {results.map((row, index) => (
                    <tr key={`${row.fileName}-${index}`}>
                      <td className="px-3 py-2 text-xs text-muted max-w-36 truncate" title={row.fileName}>{row.fileName}</td>
                      {(['name', 'email', 'phone', 'role'] as const).map((field) => (
                        <td key={field} className="px-2 py-2">
                          <input value={row[field]} onChange={(event) => updateResult(index, field, event.target.value)} className={`w-36 px-2 py-1 border rounded ${row.missingFields.includes(field === 'role' ? 'role' : field) ? 'border-amber-400' : 'border-line'}`} />
                        </td>
                      ))}
                      <td className="px-2 py-2"><input value={row.skills.join(', ')} onChange={(event) => updateResult(index, 'skills', event.target.value)} className="w-44 px-2 py-1 border border-line rounded" /></td>
                      <td className="px-3 py-2 max-w-52 text-xs text-amber-700">
                        {row.unreadable ? 'Unreadable file' : row.extractionError ? row.extractionError : row.missingFields.length ? `Missing: ${row.missingFields.join(', ')}` : 'No missing fields'}
                        {row.duplicateCandidateId && <span className="block text-red-600">Likely duplicate</span>}
                      </td>
                      <td className="px-2 py-2"><select value={row.action} onChange={(event) => setAction(index, event.target.value as 'add' | 'skip')} className="px-2 py-1 border border-line rounded"><option value="add">Add</option><option value="skip">Skip</option></select></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-line">
          <button onClick={onClose} className="px-4 py-2 text-sm border border-line rounded-md">Cancel</button>
          <button onClick={confirm} disabled={!results.some((row) => row.action === 'add' && !row.unreadable && !row.extractionError)} className="px-5 py-2 text-sm font-medium text-white bg-accent rounded-md disabled:bg-muted/30">Confirm candidates</button>
        </div>
      </div>
    </div>
  );
}

function isCVResult(value: unknown): value is CVResult {
  if (!value || typeof value !== 'object') return false;
  const result = value as Record<string, unknown>;
  return typeof result.fileName === 'string' &&
    typeof result.unreadable === 'boolean' &&
    Array.isArray(result.missingFields) &&
    result.missingFields.every((field) => typeof field === 'string') &&
    typeof result.name === 'string' &&
    typeof result.email === 'string' &&
    typeof result.phone === 'string' &&
    typeof result.role === 'string' &&
    Array.isArray(result.skills) &&
    result.skills.every((skill) => typeof skill === 'string') &&
    (result.extractionError === undefined || typeof result.extractionError === 'string');
}
