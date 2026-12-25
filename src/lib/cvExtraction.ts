export interface ExtractedCV {
  name: string;
  email: string;
  phone: string;
  role: string;
  skills: string[];
}

export function parseExtractedCV(content: unknown): ExtractedCV {
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('The model returned an empty extraction.');
  }

  const parsed: unknown = JSON.parse(content);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('The model returned an invalid extraction format.');
  }

  const data = parsed as Record<string, unknown>;
  return {
    name: typeof data.name === 'string' ? data.name.trim() : '',
    email: typeof data.email === 'string' ? data.email.trim().toLowerCase() : '',
    phone: typeof data.phone === 'string' ? data.phone.trim() : '',
    role: typeof data.role === 'string' ? data.role.trim() : '',
    skills: Array.isArray(data.skills)
      ? data.skills.filter((skill): skill is string => typeof skill === 'string').map((skill) => skill.trim()).filter(Boolean)
      : [],
  };
}
