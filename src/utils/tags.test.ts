import { normalizeTag, normalizeTags } from './tags';

describe('normalizeTag', () => {
  it('lower-cases, trims, strips a leading #, and hyphenates spaces', () => {
    expect(normalizeTag('  #Waiting On Sam ')).toBe('waiting-on-sam');
    expect(normalizeTag('Q3')).toBe('q3');
    expect(normalizeTag('##errands')).toBe('errands');
    expect(normalizeTag('   ')).toBe('');
  });
});

describe('normalizeTags', () => {
  it('normalises, drops empties, de-duplicates, and preserves order', () => {
    expect(normalizeTags(['#Work', 'work ', '', 'Q3', 'q3'])).toEqual(['work', 'q3']);
  });
});
