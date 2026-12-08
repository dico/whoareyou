import { describe, expect, it } from 'vitest';
import { carriesPicture, droppedUrl } from './drop.ts';

const data = (items: Record<string, string>) => ({ getData: (type: string) => items[type] ?? '' });

describe('droppedUrl', () => {
  it('takes the picture in the HTML before the link around it', () => {
    expect(
      droppedUrl(
        data({
          'text/html':
            '<a href="https://www.facebook.com/photo/?fbid=1"><img src="https://scontent.fbcdn.net/a.jpg?a=1&amp;b=2"></a>',
          'text/uri-list': 'https://www.facebook.com/photo/?fbid=1'
        })
      )
    ).toBe('https://scontent.fbcdn.net/a.jpg?a=1&b=2');
  });

  it('falls back to the link, skipping comments, then to plain text', () => {
    expect(droppedUrl(data({ 'text/uri-list': '# from\r\nhttps://example.com/b.png' }))).toBe(
      'https://example.com/b.png'
    );
    expect(droppedUrl(data({ 'text/plain': ' https://example.com/c.webp ' }))).toBe(
      'https://example.com/c.webp'
    );
  });

  it('is null for anything that is not a web address', () => {
    expect(droppedUrl(data({ 'text/plain': 'Ola Nordmann' }))).toBeNull();
    expect(droppedUrl(data({ 'text/html': '<img src="data:image/png;base64,AAAA">' }))).toBeNull();
    expect(droppedUrl(data({ 'text/uri-list': 'file:///C:/a.jpg' }))).toBeNull();
    expect(droppedUrl(null)).toBeNull();
  });
});

describe('carriesPicture', () => {
  it('takes files always, and links only when it can fetch them', () => {
    expect(carriesPicture(['Files'], false)).toBe(true);
    expect(carriesPicture(['text/uri-list', 'text/html'], false)).toBe(false);
    expect(carriesPicture(['text/html'], true)).toBe(true);
    expect(carriesPicture(['text/plain'], true)).toBe(false);
  });
});
