/**
 * Puts keyboard focus back where it came from when an overlay closes.
 *
 * Web only, and the reason it exists at all: closing a sheet unmounts whatever
 * had focus inside it, so the browser drops focus to `<body>` and the next Tab
 * starts from the top of the page. Someone who opened a composer from a row
 * halfway down a list is sent back to the top: every time.
 *
 * react-native-web's `Modal` means to do this itself, but captures the wrong
 * element: it reads `document.activeElement` in a mount effect that runs after
 * its own focus trap has already moved focus inside the modal, so on close it
 * tries to refocus a node that no longer exists and gives up.
 *
 * Both halves of this are timed the way they are because of what a browser
 * actually does, not what the React model suggests:
 *
 *   • `capture` must run during the *render* that opens the overlay. No DOM
 *     change has been committed yet, so the focused element is still the
 *     control the user activated. Any effect is too late: a field with
 *     `autoFocus` takes focus in a layout effect, before every passive effect.
 *   • `restore` has to keep trying. The overlay is still on screen while it
 *     animates out, and its focus trap listens for focus in the capture phase:
 *     the first `focus()` is pulled straight back. Retrying until the trap is
 *     gone costs a few frames and is bounded.
 *
 * Typed against the shape it uses rather than the DOM, so it can be tested
 * without a browser.
 */

export interface FocusTarget {
  focus?: () => void;
  /** Real DOM elements have this; false once removed from the document. */
  isConnected?: boolean;
}

export interface FocusDoc {
  activeElement: FocusTarget | null;
}

export interface RestoreOptions {
  /** Where to read the focused element from. Defaults to the real document. */
  doc?: FocusDoc;
  /** How to wait a frame. Defaults to requestAnimationFrame. */
  schedule?: (callback: () => void) => void;
  /** How many frames to keep trying for. */
  attempts?: number;
}

export interface FocusReturn {
  /** Note what has focus right now. Call from the render that opens. */
  capture: (doc: FocusDoc | undefined) => void;
  /** Give focus back to whatever was captured, if it is still on the page. */
  restore: (options?: RestoreOptions) => void;
}

/** About half a second at 60fps: longer than the sheet's exit animation. */
const DEFAULT_ATTEMPTS = 30;

function nextFrame(callback: () => void): void {
  const raf = (globalThis as { requestAnimationFrame?: (cb: () => void) => void })
    .requestAnimationFrame;
  if (raf) raf(callback);
  else setTimeout(callback, 16);
}

/** Bumped whenever an overlay opens: a hand-back still retrying must not pull
 *  focus out of one opened straight after. */
let turn = 0;

export function createFocusReturn(): FocusReturn {
  let opener: FocusTarget | null = null;

  return {
    capture(doc) {
      turn += 1;
      opener = doc?.activeElement ?? null;
    },

    restore(options = {}) {
      const el = opener;
      opener = null;
      // A row deleted while the sheet was open is gone; focusing it would throw
      // focus away entirely, which is worse than leaving it where it is.
      if (!el || el.isConnected === false) return;

      const doc = options.doc ?? focusDocument();
      const schedule = options.schedule ?? nextFrame;
      let left = options.attempts ?? DEFAULT_ATTEMPTS;

      const mine = turn;
      const attempt = () => {
        if (turn !== mine || el.isConnected === false) return;
        if (doc && doc.activeElement === el) return;
        el.focus?.();
        // The trap re-steals focus synchronously, inside focus(), so one read
        // is enough to know whether this attempt took.
        if (doc && doc.activeElement === el) return;
        if (--left > 0) schedule(attempt);
      };
      attempt();
    },
  };
}

/** The real document, where there is one (native has none). */
export function focusDocument(): FocusDoc | undefined {
  return (globalThis as { document?: FocusDoc }).document;
}
