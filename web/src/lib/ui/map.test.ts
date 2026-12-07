import { describe, expect, it } from 'vitest';
import { clusterHtml, clusterPhoto, clusterPoints, pinHtml } from './map.ts';

describe('clusterPoints', () => {
  it('gathers points close to each other and keeps the rest apart', () => {
    const clusters = clusterPoints(
      [
        { item: 'a', x: 10, y: 10 },
        { item: 'b', x: 30, y: 25 },
        { item: 'c', x: 200, y: 10 },
        { item: 'd', x: 43, y: 10 }
      ],
      44
    );
    expect(clusters).toEqual([
      { items: ['a', 'd', 'b'], x: 83 / 3, y: 15 },
      { items: ['c'], x: 200, y: 10 }
    ]);
  });

  it('gathers clusters that still overlap', () => {
    // b is too far from a, but the middle of a and c is close to b.
    const clusters = clusterPoints(
      [
        { item: 'a', x: 0, y: 0 },
        { item: 'c', x: 40, y: 0 },
        { item: 'b', x: 60, y: 0 }
      ],
      44
    );
    expect(clusters).toEqual([{ items: ['a', 'c', 'b'], x: 100 / 3, y: 0 }]);
  });

  it('gives the same clusters for the same points', () => {
    const points = [
      { item: 1, x: 5, y: 5 },
      { item: 2, x: 30, y: 5 },
      { item: 3, x: 90, y: 90 }
    ];
    expect(clusterPoints(points, 44)).toEqual(clusterPoints(points, 44));
    expect(clusterPoints(points, 44).map((c) => c.items)).toEqual([[1, 2], [3]]);
  });
});

describe('pinHtml', () => {
  it('escapes the text and shows the count from two', () => {
    expect(pinHtml({ id: '1', lat: 0, lng: 0, label: 'x', text: '<b>', hue: 10 }, false)).toBe(
      '<span class="pin round" style="--h:10">&lt;b&gt;</span>'
    );
    expect(
      pinHtml({ id: '1', lat: 0, lng: 0, label: 'x', text: 'MH', count: 2, shape: 'square' }, true)
    ).toBe(
      '<span class="pin square selected" style="--h:230">MH<span class="count">2</span></span>'
    );
  });

  it('uses the photo when there is one', () => {
    expect(
      pinHtml({ id: '1', lat: 0, lng: 0, label: 'x', text: 'A', src: '/a"b.jpg' }, false)
    ).toContain('<img src="/a&quot;b.jpg" alt="">');
    expect(clusterHtml(7)).toBe('<span class="pin cluster">7</span>');
  });

  it('shows the first photo of a cluster of photos, with the count', () => {
    const photo = (id: string, src: string) =>
      ({ id, lat: 0, lng: 0, label: id, text: '', src, shape: 'photo' }) as const;
    const home = { id: 'a1', lat: 0, lng: 0, label: 'a1', text: 'MH' };
    expect(clusterPhoto([photo('p1', '/1.jpg'), photo('p2', '/2.jpg')])).toBe('/1.jpg');
    expect(clusterPhoto([photo('p1', '/1.jpg'), home])).toBeNull();
    expect(clusterHtml(2, '/1.jpg')).toBe(
      '<span class="pin photo stack"><img src="/1.jpg" alt=""><span class="count">2</span></span>'
    );
  });
});
