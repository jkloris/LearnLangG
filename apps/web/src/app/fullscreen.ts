import { Injectable, signal } from '@angular/core';

/** Vendor-prefixed fullscreen API of older Safari (iPad). */
interface WebkitDocument {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}
interface WebkitElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

/** Full screen for phones and tablets, through the browser's fullscreen API. */
@Injectable({ providedIn: 'root' })
export class Fullscreen {
  private readonly doc = document as Document & WebkitDocument;

  /** The browser can put the page in full screen (iPhone Safari cannot). */
  readonly supported = !!(this.doc.fullscreenEnabled || this.doc.webkitFullscreenEnabled);

  /** Running as a home-screen app, so there are no browser bars anyway. */
  readonly installed =
    matchMedia('(display-mode: fullscreen)').matches ||
    matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;

  /** Touch device, where the browser bars take the most room. */
  readonly touch = matchMedia('(pointer: coarse)').matches;

  readonly active = signal(this.current());

  constructor() {
    const update = (): void => {
      this.active.set(this.current());
    };
    this.doc.addEventListener('fullscreenchange', update);
    this.doc.addEventListener('webkitfullscreenchange', update);
  }

  async toggle(): Promise<void> {
    // Older Safari only has the prefixed methods, despite what the DOM types say.
    const doc = this.doc as Partial<Pick<Document, 'exitFullscreen'>> & WebkitDocument;
    if (this.current()) {
      await (doc.exitFullscreen?.() ?? doc.webkitExitFullscreen?.());
      return;
    }
    const el = document.documentElement as Partial<Pick<HTMLElement, 'requestFullscreen'>> &
      WebkitElement;
    await (el.requestFullscreen?.({ navigationUI: 'hide' }) ?? el.webkitRequestFullscreen?.());
  }

  private current(): boolean {
    return !!(this.doc.fullscreenElement ?? this.doc.webkitFullscreenElement);
  }
}
