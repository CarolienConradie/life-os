import { einkFromSearch } from './einkPreview';

describe('einkFromSearch', () => {
  it.each(['?eink=1', '?eink=true', '?eink=on', '?demo=1&eink=1'])('%s switches it on', (q) => {
    expect(einkFromSearch(q)).toBe(true);
  });

  it.each(['?eink=0', '?eink=false', '?eink=off'])('%s switches it off', (q) => {
    expect(einkFromSearch(q)).toBe(false);
  });

  it.each(['', '?demo=1', '?eink=', '?eink=maybe'])('%s leaves the setting alone', (q) => {
    expect(einkFromSearch(q)).toBeUndefined();
  });
});
