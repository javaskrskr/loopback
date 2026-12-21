export function redactPiiDeterministic(text: string): {
  text: string;
  spans: string[];
} {
  const spans: string[] = [];
  let out = text;

  const patterns: Array<{ re: RegExp; label: string }> = [
    {
      re: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
      label: 'email',
    },
    {
      re: /(?:\+?81[-.\s]?\d{1,4}[-.\s]?\d{1,4}[-.\s]?\d{4}|0\d{1,4}[-.\s]?\d{1,4}[-.\s]?\d{3,4})/g,
      label: 'phone-jp',
    },
    {
      re: /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}/g,
      label: 'phone',
    },
    {
      re: /\b(?:sk-|AIza)[A-Za-z0-9_-]{12,}\b/g,
      label: 'api-key',
    },
    {
      re: /\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}\b/g,
      label: 'card-number',
    },
    { re: /\b(?:re_|ghp_|AKIA)[\w-]{16,}\b/g, label: 'secret' },
    { re: /〒\s*\d{3}-?\d{4}[^\n。，]{0,65}/g, label: 'postal-address' },
    {
      re: /\b\d{1,5}\s+(?:[a-z.-]+\s+){1,4}(?:street|st|road|rd|avenue|ave|lane|ln|drive|blvd)\b/gi,
      label: 'street-address',
    },
  ];

  for (const { re, label } of patterns) {
    out = out.replace(re, () => {
      spans.push(label);
      return '[REDACTED]';
    });
  }

  return { text: out, spans };
}

export const cleanText = (s: string) => redactPiiDeterministic(s).text;
export function cleanFields<T>(input: T): T {
  if (typeof input === 'string') return cleanText(input) as T;
  if (Array.isArray(input)) return input.map(cleanFields) as T;
  if (input && typeof input === 'object')
    return Object.fromEntries(Object.entries(input).map(([k, v]) => [k, cleanFields(v)])) as T;
  return input;
}
