// What one photo viewer is doing with tags (docs/features.md «Photo tags»), shared by the
// layer over the photo (PhotoTagLayer) and the tools in the footer (PhotoTagBar). It starts
// over whenever another photo is shown.
import type { PhotoTag, TagBox } from '#contracts';
import type { Point } from './photo-tags.ts';

export class PhotoTagging {
  /** Which photo this is for («m12» for a post's photo, «p3» for a profile picture). */
  key = $state('');
  /** The tags on the photo shown (the layer loads them). */
  tags = $state<readonly PhotoTag[]>([]);
  /** Boxes shown all the time, not only under the mouse. */
  shown = $state(false);
  /** Drawing boxes («Tagg»). */
  drawing = $state(false);
  /** A box drawn, waiting for a name. */
  draft = $state<TagBox | null>(null);
  /** One corner tapped, waiting for the other (on a phone). */
  corner = $state<Point | null>(null);
  /** The tag clicked, with its tools in the footer. */
  picked = $state<string | null>(null);

  /** Another photo is shown: what was going on with the last one stops. */
  at(key: string): void {
    if (key === this.key) return;
    this.key = key;
    this.tags = [];
    this.drawing = false;
    this.draft = null;
    this.corner = null;
    this.picked = null;
  }

  /** «Ferdig»: no more drawing. */
  stop(): void {
    this.drawing = false;
    this.draft = null;
    this.corner = null;
  }
}
