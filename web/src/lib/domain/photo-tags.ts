// Boxes on a photo for tags (docs/features.md «Photo tags»): in fractions of the photo (0–1),
// so a box fits every size of the same picture.
import type { PhotoTag, TagBox } from '#contracts';
import type { PhotoRef } from '#lib/api/queries/photos.ts';
import { fullName } from './people.ts';

export type Point = { x: number; y: number };

/** One word for a photo: «m12» for a post's photo, «p3» for a profile picture. */
export function photoKey(ref: PhotoRef): string {
  return 'media' in ref ? `m${ref.media}` : `p${ref.profile}`;
}

const clamp = (v: number) => Math.min(Math.max(v, 0), 1);

/** Where a pointer is on an element, in fractions of it, kept inside it. */
export function pointIn(
  rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  x: number,
  y: number
): Point {
  return {
    x: rect.width ? clamp((x - rect.left) / rect.width) : 0,
    y: rect.height ? clamp((y - rect.top) / rect.height) : 0
  };
}

/** The box with these two corners, whichever way it was drawn. */
export function boxBetween(a: Point, b: Point): TagBox {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y)
  };
}

/** Big enough to be a box, not a tap: 2 % of the photo each way. */
export function bigEnough(box: TagBox): boolean {
  return box.w >= 0.02 && box.h >= 0.02;
}

/** What the tag says: the person's name, or the text. */
export function tagName(tag: Pick<PhotoTag, 'person' | 'label'>): string {
  return tag.person ? fullName(tag.person) : (tag.label ?? '');
}
