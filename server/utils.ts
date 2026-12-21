import fs from 'node:fs';
import path from 'node:path';
import type { EventConfig } from '../src/types.ts';

let cachedConfig: EventConfig | null = null;

export function loadEventConfig(): EventConfig {
  if (cachedConfig) return cachedConfig;
  const configPath = path.resolve(process.cwd(), 'event.config.json');
  const raw = fs.readFileSync(configPath, 'utf-8');
  cachedConfig = JSON.parse(raw) as EventConfig;
  return cachedConfig;
}

export function safeJsonParse<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback;
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    // Attempt extracting JSON block from markdown fences
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) {
      try {
        return JSON.parse(fenced[1].trim()) as T;
      } catch {
        // continue
      }
    }
    const startObj = trimmed.indexOf('{');
    const endObj = trimmed.lastIndexOf('}');
    if (startObj >= 0 && endObj > startObj) {
      try {
        return JSON.parse(trimmed.slice(startObj, endObj + 1)) as T;
      } catch {
        // continue
      }
    }
    return fallback;
  }
}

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
  ];

  for (const { re, label } of patterns) {
    out = out.replace(re, () => {
      spans.push(label);
      return '[REDACTED]';
    });
  }

  return { text: out, spans };
}

export function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function escapeHtml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function readEnvDotFileIfNeeded(): void {
  if (fs.existsSync('.env')) process.loadEnvFile('.env');
}
