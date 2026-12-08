import { describe, expect, it } from 'vitest';
import { safeHref } from './safe-href.ts';

describe('safeHref', () => {
  it('keeps web addresses', () => {
    expect(safeHref('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(safeHref('  HTTP://example.com ')).toBe('HTTP://example.com');
  });

  it('refuses script and data addresses, however they are written', () => {
    for (const bad of [
      'javascript:alert(1)',
      'JavaScript:alert(1)',
      ' javascript:alert(1)',
      'java\tscript:alert(1)',
      'java\nscript:alert(1)',
      '\u0001javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)'
    ]) {
      expect(safeHref(bad), bad).toBeNull();
    }
  });

  it('is no link without a scheme, and for nothing', () => {
    expect(safeHref('example.com')).toBeNull();
    expect(safeHref('/v2/contacts')).toBeNull();
    expect(safeHref('https://')).toBeNull();
    expect(safeHref('')).toBeNull();
    expect(safeHref(null)).toBeNull();
    expect(safeHref(undefined)).toBeNull();
  });

  it('allows mailto, tel and sms only where asked for', () => {
    expect(safeHref('mailto:a@b.no')).toBeNull();
    expect(safeHref('mailto:a@b.no', ['mailto'])).toBe('mailto:a@b.no');
    expect(safeHref('tel:+4790000000', ['tel'])).toBe('tel:+4790000000');
    expect(safeHref('tel:+4790000000', ['mailto'])).toBeNull();
    expect(safeHref('javascript:alert(1)', ['mailto', 'tel', 'sms'])).toBeNull();
  });
});
