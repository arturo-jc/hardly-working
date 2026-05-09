import { readdir } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join } from 'node:path';

import type { ProjectPathSuggestionsResponse } from '../../shared/types/project';

function parsePathSuggestionQuery(
  query: string,
): { parentDir: string; partialSegment: string } | null {
  if (!query || !isAbsolute(query)) return null;

  if (query.endsWith('/')) {
    const trimmed = query.replace(/\/+$/, '');
    return {
      parentDir: trimmed === '' ? '/' : trimmed,
      partialSegment: '',
    };
  }

  return {
    parentDir: dirname(query),
    partialSegment: basename(query),
  };
}

export async function suggestProjectPaths(
  query: string,
): Promise<ProjectPathSuggestionsResponse> {
  const parsed = parsePathSuggestionQuery(query);
  if (!parsed) return { paths: [] };

  try {
    const partialSegmentLower = parsed.partialSegment.toLocaleLowerCase();
    const entries = await readdir(parsed.parentDir, { withFileTypes: true });
    const paths = entries
      .filter((entry) => entry.isDirectory())
      .filter((entry) => entry.name.toLocaleLowerCase().startsWith(partialSegmentLower))
      .map((entry) => join(parsed.parentDir, entry.name))
      .sort(
        (a, b) =>
          a.localeCompare(b, undefined, { sensitivity: 'base' }) ||
          a.localeCompare(b),
      );
    return { paths };
  } catch {
    return { paths: [] };
  }
}
