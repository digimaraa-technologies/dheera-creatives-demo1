import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const LINE_KEY = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/;

function parseValue(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return '';

  const quote = trimmed[0];
  if (quote === '"' || quote === "'") {
    let end = -1;
    for (let i = 1; i < trimmed.length; i += 1) {
      if (quote === '"' && trimmed[i] === '\\') {
        i += 1;
        continue;
      }
      if (trimmed[i] === quote) {
        end = i;
        break;
      }
    }
    const inner = end === -1 ? trimmed.slice(1) : trimmed.slice(1, end);
    if (quote === "'") return inner;
    return inner
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '\r')
      .replace(/\\t/g, '\t')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
  }

  const commentIndex = trimmed.search(/\s+#/);
  return (commentIndex === -1 ? trimmed : trimmed.slice(0, commentIndex)).trim();
}

/**
 * Loads variables from `.env` into `target` only when a key is `undefined`,
 * so explicitly provided shell/process environment variables always win.
 */
export function loadEnvFile(
  filePath: string = join(process.cwd(), '.env'),
  target: Record<string, string | undefined> = process.env,
): void {
  let content: string;
  try {
    content = readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }

  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const match = LINE_KEY.exec(trimmed);
    if (!match) continue;

    const [, key, rawValue] = match;
    if (target[key] !== undefined) continue;
    target[key] = parseValue(rawValue);
  }
}
