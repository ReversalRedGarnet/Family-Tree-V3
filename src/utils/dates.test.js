import { describe, expect, it } from 'vitest';
import { formatLifespan, getParentChildAgeWarnings, getPersonDateWarnings, parseYear, tidyApprox } from './dates';

const NOW = 2026;

describe('parseYear', () => {
  it('reads a plain year, trimmed, from a string or a number', () => {
    expect(parseYear('1950')).toBe(1950);
    expect(parseYear(' 1950 ')).toBe(1950);
    expect(parseYear(1950)).toBe(1950);
  });

  it('returns null for anything that is not a year', () => {
    for (const value of ['', null, undefined, 'c. 1890', '1890s', '19-50', '0', '30000']) {
      expect(parseYear(value)).toBe(null);
    }
  });
});

describe('formatLifespan', () => {
  it('shows birth for the living and both years for the deceased', () => {
    expect(formatLifespan({ birthYear: '1950' })).toBe('b. 1950');
    expect(formatLifespan({ living: false, birthYear: '1921', deathYear: '1990' })).toBe('1921 – 1990');
    expect(formatLifespan({ living: false, deathYear: '1990' })).toBe('? – 1990');
    expect(formatLifespan({})).toBe('');
  });
});

describe('getPersonDateWarnings: future years (L3)', () => {
  it('warns about a year of birth in the future, even for someone living', () => {
    expect(getPersonDateWarnings({ birthYear: '2999' }, NOW)).toEqual(['The year of birth (2999) is in the future.']);
  });

  it('warns about a year of death in the future', () => {
    expect(getPersonDateWarnings({ living: false, birthYear: '2090', deathYear: '2100' }, NOW)).toEqual([
      'The year of birth (2090) is in the future.',
      'The year of death (2100) is in the future.',
    ]);
  });

  it('says nothing about this year or earlier', () => {
    expect(getPersonDateWarnings({ birthYear: String(NOW) }, NOW)).toEqual([]);
    expect(getPersonDateWarnings({ living: false, birthYear: '1950', deathYear: String(NOW) }, NOW)).toEqual([]);
  });

  it('keeps the existing checks', () => {
    expect(getPersonDateWarnings({ living: false, birthYear: '1990', deathYear: '1950' }, NOW)).toContain(
      'The year of death comes before the year of birth.'
    );
    expect(getPersonDateWarnings({ birthYear: '1950', deathYear: '2000' }, NOW)).toContain(
      'Marked as living, but a year of death is filled in.'
    );
  });
});

describe('approximate years', () => {
  it('show as "c." on the year they belong to', () => {
    expect(formatLifespan({ birthYear: '1950', birthYearApprox: true })).toBe('b. c. 1950');
    const gone = { living: false, birthYear: '1890', deathYear: '1950' };
    expect(formatLifespan({ ...gone, birthYearApprox: true })).toBe('c. 1890 – 1950');
    expect(formatLifespan({ ...gone, deathYearApprox: true })).toBe('1890 – c. 1950');
    expect(formatLifespan({ ...gone, birthYearApprox: true, deathYearApprox: true })).toBe('c. 1890 – c. 1950');
    expect(formatLifespan({ ...gone, birthYear: '', deathYearApprox: true })).toBe('? – c. 1950');
  });

  it('are only approximate when the flag is exactly true and there is a year', () => {
    expect(formatLifespan({ birthYear: '1950', birthYearApprox: 'yes' })).toBe('b. 1950');
    expect(formatLifespan({ birthYear: '', birthYearApprox: true })).toBe('');
    expect(tidyApprox({ birthYear: '1950', birthYearApprox: false, deathYear: '', deathYearApprox: true })).toEqual({
      birthYear: '1950',
      deathYear: '',
    });
    expect(tidyApprox({ birthYear: '1950', birthYearApprox: true })).toEqual({ birthYear: '1950', birthYearApprox: true });
  });

  const gone = (birthYear, deathYear, flags) => ({ living: false, birthYear, deathYear, ...flags });
  const birth = { birthYearApprox: true };
  const both = { birthYearApprox: true, deathYearApprox: true };

  it('get 10 years of leeway each on death before birth', () => {
    const message = 'The year of death comes before the year of birth.';
    expect(getPersonDateWarnings(gone('1900', '1899'), NOW)).toEqual([message]);
    expect(getPersonDateWarnings(gone('1900', '1890', birth), NOW)).toEqual([]);
    expect(getPersonDateWarnings(gone('1900', '1889', birth), NOW)).toEqual([message]);
    expect(getPersonDateWarnings(gone('1900', '1880', both), NOW)).toEqual([]);
    expect(getPersonDateWarnings(gone('1900', '1879', both), NOW)).toEqual([message]);
  });

  it('get 10 years of leeway each on an age over 120', () => {
    expect(getPersonDateWarnings(gone('1800', '1921'), NOW)).toEqual(['That works out to 121 years old — worth a check.']);
    expect(getPersonDateWarnings(gone('1800', '1930', birth), NOW)).toEqual([]);
    expect(getPersonDateWarnings(gone('1800', '1931', birth), NOW)).toEqual([
      'That works out to about 131 years old — worth a check.',
    ]);
    expect(getPersonDateWarnings(gone('1800', '1940', both), NOW)).toEqual([]);
  });

  it('get no leeway on a future year, or on living with a year of death', () => {
    expect(getPersonDateWarnings({ birthYear: '2027', ...birth }, NOW)).toEqual(['The year of birth (2027) is in the future.']);
    expect(getPersonDateWarnings({ birthYear: '1950', deathYear: '2000', ...both }, NOW)).toEqual([
      'Marked as living, but a year of death is filled in.',
    ]);
  });

  it('get 10 years of leeway each on the gap between parent and child', () => {
    const gap = (parentYear, childYear, parentFlags, childFlags) =>
      getParentChildAgeWarnings(
        { birthYear: childYear, ...childFlags },
        { firstName: 'Ann', birthYear: parentYear, ...parentFlags }
      );
    expect(gap('1900', '1911')).toEqual(['Ann would only have been 11 — worth a check.']);
    expect(gap('1900', '1902', birth)).toEqual([]);
    expect(gap('1900', '1901', birth)).toEqual(['Ann would only have been about 1 — worth a check.']);
    expect(gap('1900', '1892', birth, birth)).toEqual([]);
    expect(gap('1900', '1891', birth, birth)).toEqual(['Ann is listed as born after them.']);
    expect(gap('1900', '1985', null, birth)).toEqual([]);
    expect(gap('1900', '1986', null, birth)).toEqual(['Ann would have been about 86 years older — worth a check.']);
  });
});
