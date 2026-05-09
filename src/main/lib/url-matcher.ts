import type { UrlMatchType, UrlRuleInput } from '../../shared/types/project';

export function matchesRule(
  url: string,
  rule: { pattern: string; matchType: UrlMatchType },
): boolean {
  const { pattern, matchType } = rule;
  switch (matchType) {
    case 'exact':
      return url === pattern;
    case 'prefix':
      return url.startsWith(pattern);
    case 'contains':
      return url.includes(pattern);
    case 'regex':
      try {
        return new RegExp(pattern).test(url);
      } catch {
        return false;
      }
    case 'domain': {
      try {
        const host = new URL(url).hostname;
        return host === pattern || host.endsWith('.' + pattern);
      } catch {
        return false;
      }
    }
  }
}

export function makeUrlPredicate(
  rules: UrlRuleInput[] | undefined,
): ((url: string) => boolean) | null {
  if (!rules || rules.length === 0) return null;
  const active = rules
    .filter((r) => r.pattern.trim().length > 0)
    .map((r) => ({ pattern: r.pattern.trim(), matchType: r.matchType }));
  if (active.length === 0) return null;
  return (url) => active.some((rule) => matchesRule(url, rule));
}
