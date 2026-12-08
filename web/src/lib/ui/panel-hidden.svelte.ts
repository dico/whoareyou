// Whether a right-hand panel is hidden, kept per page in localStorage ('way2-panel:<key>').
// SidePanel uses it, and so does any panel that is not a SidePanel (the gift history).

const prefix = 'way2-panel:';

export class PanelHidden {
  hidden = $state(false);
  readonly #key: string;

  constructor(key: string) {
    this.#key = prefix + key;
    this.hidden = typeof localStorage !== 'undefined' && localStorage.getItem(this.#key) === '1';
  }

  set(value: boolean) {
    this.hidden = value;
    if (value) localStorage.setItem(this.#key, '1');
    else localStorage.removeItem(this.#key);
  }

  toggle() {
    this.set(!this.hidden);
  }
}
