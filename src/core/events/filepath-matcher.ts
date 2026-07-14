import type { FilePathFilter } from '../../shared/types/filters';

const GLOB_META = /[*?[\]]/;

export function normalizeFilepath(path: string): string {
  return path.replace(/\\/g, '/').toLowerCase();
}

function globToRegex(glob: string): RegExp {
  let re = '';
  let i = 0;
  while (i < glob.length) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        re += '.*';
        i += 2;
        continue;
      }
      re += '[^/]*';
      i++;
      continue;
    }
    if (c === '?') {
      re += '[^/]';
      i++;
      continue;
    }
    if (c === '[') {
      const end = glob.indexOf(']', i + 1);
      if (end === -1) {
        re += '\\[';
        i++;
        continue;
      }
      const characterClass = glob.substring(i + 1, end);
      re += characterClass.startsWith('!')
        ? `[^${characterClass.substring(1)}]`
        : `[${characterClass}]`;
      i = end + 1;
      continue;
    }
    if (/[.+^${}()|\\/]/.test(c)) {
      re += '\\' + c;
    } else {
      re += c;
    }
    i++;
  }
  return new RegExp(re);
}

function buildMatcher(rawPattern: string): ((path: string) => boolean) | null {
  const pattern = rawPattern.trim().toLowerCase();
  if (pattern.length === 0) return null;
  if (GLOB_META.test(pattern)) {
    const re = globToRegex(pattern);
    return (p) => re.test(p);
  }
  return (p) => p.includes(pattern);
}

function buildMatchers(patterns: string[] | undefined): ((path: string) => boolean)[] {
  if (!patterns) return [];
  const out: ((path: string) => boolean)[] = [];
  for (const p of patterns) {
    const m = buildMatcher(p);
    if (m) out.push(m);
  }
  return out;
}

export function makeFilePathPredicate(
  filter: FilePathFilter,
): ((normalizedPath: string) => boolean) | null {
  const includes = buildMatchers(filter.include);
  const excludes = buildMatchers(filter.exclude);
  if (includes.length === 0 && excludes.length === 0) return null;

  return (path) => {
    if (includes.length > 0 && !includes.some((m) => m(path))) return false;
    if (excludes.some((m) => m(path))) return false;
    return true;
  };
}

// Escape characters that have special meaning in SQL LIKE: %, _, and the escape
// char itself (\). Combine with `ESCAPE '\'` at the call site.
function escapeLikeLiteral(s: string): string {
  return s.replace(/[\\%_]/g, (c) => '\\' + c);
}

// For SQL prefiltering: build an OR'd LIKE clause over filepath_norm that is a
// *superset* of the rows passing the include filter. Returns null if a safe
// superset can't be computed (e.g. any include pattern has no literal anchor),
// meaning the caller should skip prefiltering and do all work in JS.
export function buildFilePathIncludePrefilter(
  include: string[] | undefined,
  column: string,
): { clause: string; params: string[] } | null {
  if (!include || include.length === 0) return null;

  const clauses: string[] = [];
  const params: string[] = [];
  for (const raw of include) {
    const pattern = raw.trim().toLowerCase();
    if (pattern.length === 0) continue;
    const literal = GLOB_META.test(pattern) ? longestLiteralRun(pattern) : pattern;
    if (literal.length === 0) {
      // One include pattern matches arbitrary paths — can't safely narrow.
      return null;
    }
    clauses.push(`${column} LIKE ? ESCAPE '\\'`);
    params.push(`%${escapeLikeLiteral(literal)}%`);
  }

  if (clauses.length === 0) return null;
  return { clause: `(${clauses.join(' OR ')})`, params };
}

function longestLiteralRun(pattern: string): string {
  let best = '';
  let current = '';
  let i = 0;
  while (i < pattern.length) {
    const c = pattern[i];
    if (c === '*' || c === '?') {
      if (current.length > best.length) best = current;
      current = '';
      i++;
      continue;
    }
    if (c === '[') {
      const end = pattern.indexOf(']', i + 1);
      if (end === -1) {
        current += c;
        i++;
        continue;
      }
      if (current.length > best.length) best = current;
      current = '';
      i = end + 1;
      continue;
    }
    current += c;
    i++;
  }
  if (current.length > best.length) best = current;
  return best;
}
