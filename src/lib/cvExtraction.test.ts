import { describe, expect, it } from 'vitest';
import { parseExtractedCV } from './cvExtraction';

describe('Groq CV extraction response', () => {
  it('parses candidate fields without inventing missing values', () => {
    expect(parseExtractedCV('{"name":"Jane Smith","email":"","phone":"","role":"Engineer","skills":["TypeScript"]}'))
      .toEqual({
        name: 'Jane Smith',
        email: '',
        phone: '',
        role: 'Engineer',
        skills: ['TypeScript'],
      });
  });

  it('rejects empty or incomplete JSON instead of treating it as a CV parsing failure', () => {
    expect(() => parseExtractedCV('')).toThrow('empty extraction');
    expect(() => parseExtractedCV('{"name":')).toThrow();
  });

  it('rejects non-object JSON responses', () => {
    expect(() => parseExtractedCV('[]')).toThrow('invalid extraction format');
    expect(() => parseExtractedCV(null)).toThrow('empty extraction');
  });
});
