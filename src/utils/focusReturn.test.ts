import { createFocusReturn, type FocusDoc, type FocusTarget } from './focusReturn';

/**
 * A document whose focus can be stolen back, the way a modal's focus trap does
 * while it animates out.
 */
function fakeDoc(initial: FocusTarget | null = null) {
  const doc: FocusDoc = { activeElement: initial };
  let thief: FocusTarget | null = null;
  const focusable = (name: string): FocusTarget => ({
    isConnected: true,
    focus: jest.fn(() => {
      doc.activeElement = focusableByName[name]!;
      // The trap listens in the capture phase, so it re-steals synchronously.
      if (thief) doc.activeElement = thief;
    }),
  });
  const focusableByName: Record<string, FocusTarget> = {};
  return {
    doc,
    /** A control that can take focus. */
    element(name: string) {
      focusableByName[name] = focusable(name);
      return focusableByName[name]!;
    },
    trapFocusOn(el: FocusTarget | null) {
      thief = el;
    },
  };
}

const frames = () => {
  const queue: (() => void)[] = [];
  return {
    schedule: (cb: () => void) => void queue.push(cb),
    run(max = 100) {
      let n = 0;
      while (queue.length && n++ < max) queue.shift()!();
      return n;
    },
    pending: () => queue.length,
  };
};

describe('focus return', () => {
  it('gives focus back to the control that opened the sheet', () => {
    const f = fakeDoc();
    const row = f.element('row');
    f.doc.activeElement = row;
    const fr = createFocusReturn();

    fr.capture(f.doc); // the render that opens
    fr.restore({ doc: f.doc }); // the sheet closes

    expect(f.doc.activeElement).toBe(row);
  });

  it('ignores where focus went while the sheet was open', () => {
    // A field with autoFocus grabs focus after the opening render, and the
    // browser parks focus on <body> after the closing one. Neither is what the
    // user should be returned to.
    const f = fakeDoc();
    const row = f.element('row');
    const field = f.element('field');
    f.doc.activeElement = row;
    const fr = createFocusReturn();

    fr.capture(f.doc);
    f.doc.activeElement = field;

    fr.restore({ doc: f.doc });
    expect(f.doc.activeElement).toBe(row);
    expect(field.focus).not.toHaveBeenCalled();
  });

  it('keeps trying while the closing sheet still steals focus back', () => {
    const f = fakeDoc();
    const row = f.element('row');
    const field = f.element('field');
    f.doc.activeElement = row;
    const fr = createFocusReturn();
    const clock = frames();

    fr.capture(f.doc);
    f.doc.activeElement = field;
    f.trapFocusOn(field); // the sheet is animating out, trap still live

    fr.restore({ doc: f.doc, schedule: clock.schedule });
    expect(f.doc.activeElement).toBe(field); // first try loses
    clock.run(3);
    expect(f.doc.activeElement).toBe(field); // still losing

    f.trapFocusOn(null); // the sheet finished unmounting
    clock.run();
    expect(f.doc.activeElement).toBe(row);
  });

  it('gives up rather than fighting forever', () => {
    const f = fakeDoc();
    const row = f.element('row');
    const field = f.element('field');
    f.doc.activeElement = row;
    const fr = createFocusReturn();
    const clock = frames();

    fr.capture(f.doc);
    f.doc.activeElement = field;
    f.trapFocusOn(field); // never released

    fr.restore({ doc: f.doc, schedule: clock.schedule, attempts: 5 });
    clock.run();
    expect(clock.pending()).toBe(0);
    expect(row.focus).toHaveBeenCalledTimes(5);
  });

  it('leaves focus alone when the opener is gone from the page', () => {
    const deletedRow = { focus: jest.fn(), isConnected: false };
    const fr = createFocusReturn();

    fr.capture({ activeElement: deletedRow });
    fr.restore({ doc: { activeElement: null } });

    expect(deletedRow.focus).not.toHaveBeenCalled();
  });

  it('only restores once', () => {
    const f = fakeDoc();
    const row = f.element('row');
    const field = f.element('field');
    f.doc.activeElement = row;
    const fr = createFocusReturn();

    fr.capture(f.doc);
    f.doc.activeElement = field;
    fr.restore({ doc: f.doc });
    expect(row.focus).toHaveBeenCalledTimes(1);

    // Closing again without opening has nothing to return to.
    f.doc.activeElement = field;
    fr.restore({ doc: f.doc });
    expect(row.focus).toHaveBeenCalledTimes(1);
  });

  it('gives up when something else opens while it is still trying', () => {
    const f = fakeDoc();
    const row = f.element('row');
    const field = f.element('field');
    const clock = frames();
    f.doc.activeElement = row;
    const closing = createFocusReturn();
    closing.capture(f.doc);

    f.trapFocusOn(field); // still on screen, holding focus
    closing.restore({ doc: f.doc, schedule: clock.schedule });
    createFocusReturn().capture(f.doc);
    f.trapFocusOn(null);
    f.doc.activeElement = field;
    clock.run();

    expect(f.doc.activeElement).toBe(field);
  });

  it('does not touch focus that is already in the right place', () => {
    const f = fakeDoc();
    const row = f.element('row');
    f.doc.activeElement = row;
    const fr = createFocusReturn();

    fr.capture(f.doc);
    fr.restore({ doc: f.doc });

    expect(row.focus).not.toHaveBeenCalled();
    expect(f.doc.activeElement).toBe(row);
  });

  it('copes with no document and with nothing focused', () => {
    const fr = createFocusReturn();

    expect(() => fr.capture(undefined)).not.toThrow(); // native
    expect(() => fr.restore()).not.toThrow();

    fr.capture({ activeElement: null });
    expect(() => fr.restore()).not.toThrow();
  });
});
