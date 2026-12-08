// A picture dragged in from another site (GET /api/media/remote-image): the server fetches it
// for v2, so it must never reach into the local network. Nothing here goes out: every address
// tried is refused before a connection is made, and the helpers are tested on their own.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { allowedUrl, isPublicAddress, pageImage, sniffImage } from '../../src/platform/remote-image.ts';
import { app, as, createFamily, db, type Member } from './helpers.ts';

let ola: Member;

beforeAll(async () => {
  [ola] = (await createFamily(['Ola'])).members as [Member];
});

afterAll(async () => {
  await db.destroy();
});

describe('GET /api/media/remote-image', () => {
  it('needs a login', async () => {
    await request(app).get('/api/media/remote-image?url=https://example.com/a.jpg').expect(401);
  });

  it('refuses anything that is not a public web address', async () => {
    for (const url of [
      'file:///etc/passwd',
      'ftp://example.com/a.jpg',
      'http://localhost:7600/api/health',
      'http://127.0.0.1/a.jpg',
      'http://2130706433/a.jpg',
      'http://[::1]/a.jpg',
      'http://[::ffff:127.0.0.1]/a.jpg',
      'http://10.0.0.5/a.jpg',
      'http://192.168.1.210/a.jpg',
      'http://169.254.169.254/latest/meta-data',
      'http://intranet/a.jpg',
      'http://printer.local/a.jpg',
      'https://user:pw@example.com/a.jpg'
    ]) {
      const res = await as(ola).get('/api/media/remote-image').query({ url });
      expect(res.status, url).toBe(400);
    }
  });
});

describe('the helpers', () => {
  it('tells public addresses from the rest', () => {
    for (const ip of ['8.8.8.8', '151.101.1.69', '2a03:2880:f12f:83:face:b00c:0:25de']) {
      expect(isPublicAddress(ip), ip).toBe(true);
    }
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.0.1', '100.64.1.1', '169.254.1.1', '0.0.0.0', '::1', 'fe80::1', 'fd00::1', '::ffff:10.0.0.1', 'nope']) {
      expect(isPublicAddress(ip), ip).toBe(false);
    }
    expect(allowedUrl('https://scontent.xx.fbcdn.net/v/t39/a.jpg?x=1').hostname).toBe('scontent.xx.fbcdn.net');
  });

  it('knows a picture by its bytes, not its name', () => {
    expect(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImage(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(sniffImage(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
    expect(sniffImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(sniffImage(new TextEncoder().encode('<!doctype html>'))).toBeNull();
  });

  it('finds a page’s og:image, made absolute', () => {
    const base = new URL('https://www.facebook.com/photo/?fbid=1');
    expect(pageImage('<meta property="og:image" content="https://scontent.fbcdn.net/a.jpg?a=1&amp;b=2">', base)).toBe(
      'https://scontent.fbcdn.net/a.jpg?a=1&b=2'
    );
    expect(pageImage('<meta content="/img/b.png" name="twitter:image">', base)).toBe('https://www.facebook.com/img/b.png');
    expect(pageImage('<title>Nothing</title>', base)).toBeNull();
  });
});
