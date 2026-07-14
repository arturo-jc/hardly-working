import { describe, expect, it } from 'vitest';

import type { UrlMatchType } from '../../shared/types/project';
import { makeUrlPredicate, matchesRule } from './url-matcher';

function matches(url: string, pattern: string, matchType: UrlMatchType): boolean {
  return matchesRule(url, { pattern, matchType });
}

describe('URL matching', () => {
  it.each([
    ['exact', 'https://example.com/path', 'https://example.com/path', true],
    ['exact', 'https://example.com/path/', 'https://example.com/path', false],
    ['prefix', 'https://example.com/docs/page', 'https://example.com/docs', true],
    ['prefix', 'https://other.test/docs', 'https://example.com/docs', false],
    ['contains', 'https://example.com/issues/123', '/issues/', true],
    ['contains', 'https://example.com/pulls/123', '/issues/', false],
    ['regex', 'https://example.com/tickets/123', '/tickets/\\d+$', true],
    ['regex', 'https://example.com/tickets/new', '/tickets/\\d+$', false],
  ] satisfies [UrlMatchType, string, string, boolean][])('%s rules match as specified', (type, url, pattern, expected) => {
    expect(matches(url, pattern, type)).toBe(expected);
  });

  it('keeps exact, prefix, contains, and regex matching case-sensitive', () => {
    expect(matches('https://example.com/Docs', '/docs', 'contains')).toBe(false);
    expect(matches('HTTPS://example.com', 'https://', 'prefix')).toBe(false);
    expect(matches('ABC', 'abc', 'regex')).toBe(false);
  });

  it('matches a domain itself and its subdomains without crossing label boundaries', () => {
    expect(matches('https://example.com/path', 'example.com', 'domain')).toBe(true);
    expect(matches('https://api.example.com/path', 'example.com', 'domain')).toBe(true);
    expect(matches('https://deep.api.example.com/path', 'example.com', 'domain')).toBe(true);
    expect(matches('https://notexample.com/path', 'example.com', 'domain')).toBe(false);
    expect(matches('https://example.com.evil.test/path', 'example.com', 'domain')).toBe(false);
  });

  it('ignores ports when matching domains', () => {
    expect(matches('http://example.com:8080/path', 'example.com', 'domain')).toBe(true);
    expect(matches('http://api.example.com:3000/path', 'example.com', 'domain')).toBe(true);
  });

  it('uses URL hostname case normalization but does not normalize the rule', () => {
    expect(matches('https://EXAMPLE.COM/path', 'example.com', 'domain')).toBe(true);
    expect(matches('https://example.com/path', 'EXAMPLE.COM', 'domain')).toBe(false);
  });

  it('rejects malformed URLs for domain rules and invalid regular expressions', () => {
    expect(matches('not a URL', 'example.com', 'domain')).toBe(false);
    expect(matches('https://example.com', '[unterminated', 'regex')).toBe(false);
  });

  it('trims rules, ignores blanks, and ORs active rules', () => {
    const predicate = makeUrlPredicate([
      { pattern: '   ', matchType: 'contains' },
      { pattern: ' example.com ', matchType: 'domain' },
      { pattern: '/tickets/', matchType: 'contains' },
    ]);
    expect(predicate?.('https://example.com/home')).toBe(true);
    expect(predicate?.('https://other.test/tickets/1')).toBe(true);
    expect(predicate?.('https://other.test/home')).toBe(false);
    expect(makeUrlPredicate([])).toBeNull();
    expect(makeUrlPredicate([{ pattern: ' ', matchType: 'exact' }])).toBeNull();
  });
});
