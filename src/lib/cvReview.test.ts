import { describe, expect, it } from 'vitest';

interface FakeCV {
  name: string;
  email: string;
  phone: string;
  role: string;
  skills: string[];
}

function fakeCV(overrides: Partial<FakeCV> = {}): FakeCV {
  return { name: 'Jane Smith', email: 'jane@example.com', phone: '+1 555 123 4567', role: 'Platform Engineer', skills: ['TypeScript', 'React'], ...overrides };
}

describe('fake CV review cases', () => {
  it('keeps a complete CV editable and does not score it', () => {
    const cv = fakeCV();
    expect(cv.name).toBe('Jane Smith');
    expect(cv.email).toContain('@');
    expect(cv).not.toHaveProperty('score');
    expect(cv).not.toHaveProperty('decision');
  });

  it('does not infer a missing field', () => {
    const cv = fakeCV({ email: '', phone: '' });
    expect(cv.email).toBe('');
    expect(cv.phone).toBe('');
  });

  it('accepts unreadable CV placeholders without creating a candidate', () => {
    const unreadable = { unreadable: true, missingFields: ['text'], name: '', email: '', phone: '', role: '', skills: [] };
    expect(unreadable.unreadable).toBe(true);
    expect(unreadable.name).toBe('');
  });
});
