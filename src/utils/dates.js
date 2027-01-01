// Years only — no months, no days. People remember "around 1953" far more
// reliably than an exact date, and a year is all the tree ever displays. A
// year of birth or death can be marked approximate, shown as "c. 1890".
//
// Everything here is deliberately forgiving: these functions only ever
// produce non-blocking warning strings. They never throw and never block a
// save.

const MIN_YEAR = 1;
const MAX_YEAR = 2999;

export function parseYear(value) {
  if (value === null || value === undefined || value === '') return null;
  const match = String(value).trim().match(/^(\d{1,4})$/);
  if (!match) return null;
  const year = parseInt(match[1], 10);
  if (Number.isNaN(year) || year < MIN_YEAR || year > MAX_YEAR) return null;
  return year;
}

export function isPlausibleYear(value) {
  if (!value) return true; // empty is fine, the field is optional
  return parseYear(value) !== null;
}

// How far out an approximate year might be, for warnings and duplicates.
export const APPROX_LEEWAY = 10;

const APPROX_FLAGS = { birthYear: 'birthYearApprox', deathYear: 'deathYearApprox' };

export const isApprox = (person, field) =>
  person?.[APPROX_FLAGS[field]] === true && String(person[field] ?? '').trim() !== '';

// The person with each approximate flag either true or not there at all. A
// stored `false` would make an older save differ from the same tree saved
// again, and a flag left without its year would attach itself to the next one.
export function tidyApprox(person) {
  const tidy = { ...person };
  Object.entries(APPROX_FLAGS).forEach(([field, flag]) => {
    if (!isApprox(person, field)) delete tidy[flag];
  });
  return tidy;
}

const leeway = (person, field) => (isApprox(person, field) ? APPROX_LEEWAY : 0);

// Formats the years shown on a card. `approx` goes before an approximate one.
export function formatLifespan(person, approx = 'c. ') {
  const show = (field) => {
    const year = parseYear(person?.[field]);
    return year && isApprox(person, field) ? `${approx}${year}` : year;
  };
  const birth = show('birthYear');
  const death = show('deathYear');
  if (person?.living === false) {
    if (!birth && !death) return '';
    return `${birth ?? '?'} – ${death ?? '?'}`;
  }
  return birth ? `b. ${birth}` : '';
}

// An approximate year only earns a warning if it would still look wrong with
// its leeway, except for a year in the future, which no estimate should be.
//
// `currentYear` is only a parameter so tests don't depend on the date they
// run on.
export function getPersonDateWarnings(person, currentYear = new Date().getFullYear()) {
  const warnings = [];
  if (!person) return warnings;

  if (person.birthYear && !isPlausibleYear(person.birthYear)) {
    warnings.push(`"${person.birthYear}" isn't a year we can read.`);
  }
  if (person.deathYear && !isPlausibleYear(person.deathYear)) {
    warnings.push(`"${person.deathYear}" isn't a year we can read.`);
  }

  const birth = parseYear(person.birthYear);
  const death = parseYear(person.deathYear);
  const slack = leeway(person, 'birthYear') + leeway(person, 'deathYear');

  // A year that hasn't happened yet is almost always a typo (2095 for 1995).
  if (birth && birth > currentYear) {
    warnings.push(`The year of birth (${birth}) is in the future.`);
  }
  if (death && death > currentYear) {
    warnings.push(`The year of death (${death}) is in the future.`);
  }
  if (birth && death && death + slack < birth) {
    warnings.push('The year of death comes before the year of birth.');
  }
  if (person.living !== false && death) {
    warnings.push('Marked as living, but a year of death is filled in.');
  }
  if (birth && death && death - birth - slack > 120) {
    warnings.push(`That works out to ${slack ? 'about ' : ''}${death - birth} years old — worth a check.`);
  }

  return warnings;
}

// Sense-checks a child's birth year against their parents'.
export function getParentChildAgeWarnings(child, ...parents) {
  const warnings = [];
  const childYear = parseYear(child?.birthYear);
  if (!childYear) return warnings;

  parents.filter(Boolean).forEach((parent) => {
    const parentYear = parseYear(parent.birthYear);
    if (!parentYear) return;
    const gap = childYear - parentYear;
    const slack = leeway(child, 'birthYear') + leeway(parent, 'birthYear');
    const about = slack ? 'about ' : '';
    const who = parent.firstName || 'A parent';
    if (gap + slack < 12) {
      warnings.push(
        gap < 0
          ? `${who} is listed as born after them.`
          : `${who} would only have been ${about}${gap} — worth a check.`
      );
    } else if (gap - slack > 75) {
      warnings.push(`${who} would have been ${about}${gap} years older — worth a check.`);
    }
  });

  return warnings;
}
