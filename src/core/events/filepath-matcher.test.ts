import { describe, expect, it } from 'vitest';

import {
  buildFilePathIncludePrefilter,
  makeFilePathPredicate,
  normalizeFilepath,
} from './filepath-matcher';

function matches(filter: Parameters<typeof makeFilePathPredicate>[0], path: string): boolean {
  return makeFilePathPredicate(filter)?.(normalizeFilepath(path)) ?? true;
}

function sqlLike(value: string, pattern: string): boolean {
  let source = '^';
  for (let i = 0; i < pattern.length; i++) {
    const char = pattern[i];
    if (char === '\\' && i + 1 < pattern.length) {
      source += escapeRegex(pattern[++i]);
    } else if (char === '%') {
      source += '.*';
    } else if (char === '_') {
      source += '.';
    } else {
      source += escapeRegex(char);
    }
  }
  return new RegExp(`${source}$`, 's').test(value);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

describe('filepath matching', () => {
  it('normalizes Windows and POSIX separators and case', () => {
    expect(normalizeFilepath('C:\\Work\\Src\\Index.TS')).toBe('c:/work/src/index.ts');
    expect(normalizeFilepath('/Work/Src/Index.TS')).toBe('/work/src/index.ts');
    expect(matches({ include: ['src/*.ts'] }, 'C:\\Work\\SRC\\index.TS')).toBe(true);
  });

  it.each([
    ['*.ts', '/project/src/index.ts', true],
    ['*.ts', '/project/src/deep/index.js', false],
    ['src/**/index.ts', '/project/src/deep/nested/index.ts', true],
    ['file?.ts', '/project/file1.ts', true],
    ['file?.ts', '/project/file12.ts', false],
    ['file[0-9].ts', '/project/file7.ts', true],
    ['file[!0-9].ts', '/project/filea.ts', true],
  ])('supports glob pattern %s', (pattern, path, expected) => {
    expect(matches({ include: [pattern] }, path)).toBe(expected);
  });

  it('treats an unterminated character class as literal text', () => {
    expect(matches({ include: ['report[final.txt'] }, '/tmp/report[final.txt')).toBe(true);
    expect(matches({ include: ['report[final.txt'] }, '/tmp/report-final.txt')).toBe(false);
  });

  it('does not let regex metacharacters in a glob become regex operators', () => {
    expect(matches({ include: ['src/(draft)+file.ts'] }, '/src/(draft)+file.ts')).toBe(true);
    expect(matches({ include: ['src/(draft)+file.ts'] }, '/src/draftfile.ts')).toBe(false);
  });

  it('requires an include match before applying excludes, with excludes winning', () => {
    const filter = { include: ['src/**'], exclude: ['**/*.test.ts', 'vendor'] };
    expect(matches(filter, '/repo/src/main.ts')).toBe(true);
    expect(matches(filter, '/repo/src/main.test.ts')).toBe(false);
    expect(matches(filter, '/repo/src/vendor/lib.ts')).toBe(false);
    expect(matches(filter, '/repo/docs/readme.md')).toBe(false);
  });

  it('matches paths and patterns case-insensitively', () => {
    expect(matches({ include: ['SRC/README.MD'] }, '/repo/src/readme.md')).toBe(true);
    expect(matches({ exclude: ['PRIVATE'] }, '/repo/Private/notes.txt')).toBe(false);
  });

  it('returns no predicate for empty filters and ignores blank patterns', () => {
    expect(makeFilePathPredicate({})).toBeNull();
    expect(makeFilePathPredicate({ include: ['  '], exclude: [] })).toBeNull();
  });
});

describe('filepath SQL include prefilter', () => {
  it('escapes SQL LIKE metacharacters and the escape character', () => {
    expect(buildFilePathIncludePrefilter(['100%_done\\file.ts'], 'filepath_norm')).toEqual({
      clause: "(filepath_norm LIKE ? ESCAPE '\\')",
      params: ['%100\\%\\_done\\\\file.ts%'],
    });
  });

  it('declines to narrow when an include has no literal anchor', () => {
    expect(buildFilePathIncludePrefilter(['**/*.ts', '*'], 'filepath_norm')).toBeNull();
    expect(buildFilePathIncludePrefilter(['', '  '], 'filepath_norm')).toBeNull();
  });

  it('is a superset of the JavaScript matcher', () => {
    const patterns = [
      'src/*.ts',
      '**/test?.[jt]s',
      '100%_done\\file.ts',
      'literal.+(name).md',
      'report[final.txt',
      '*',
    ];
    const paths = [
      '/repo/src/index.ts',
      'C:\\repo\\src\\INDEX.TS',
      '/repo/deep/test1.js',
      '/repo/100%_done/file.ts',
      '/repo/literal.+(name).md',
      '/repo/report[final.txt',
      '/unrelated/file.bin',
    ];

    for (const pattern of patterns) {
      const predicate = makeFilePathPredicate({ include: [pattern] });
      const prefilter = buildFilePathIncludePrefilter([pattern], 'filepath_norm');
      for (const rawPath of paths) {
        const path = normalizeFilepath(rawPath);
        if (predicate?.(path)) {
          expect(
            prefilter === null || prefilter.params.some((param) => sqlLike(path, param)),
            `${JSON.stringify(pattern)} prefilter rejected ${JSON.stringify(path)}`,
          ).toBe(true);
        }
      }
    }
  });
});
