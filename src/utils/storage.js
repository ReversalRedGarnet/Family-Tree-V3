// Saves the tree to this browser only — no account, no server, no sync
// across devices. That's the entire scope of "local save": surviving a
// refresh or an accidentally closed tab, nothing more. "Save a copy" is the
// way to get one that outlives this browser's storage and can be opened again.
import { COLOR_THEMES, DEFAULT_GENDER, ORIGIN_X, TOP_MARGIN } from './constants';
import { tidyApprox } from './dates';
import { placeUnpositioned } from './layout';

const STORAGE_KEY = 'family-tree/graph/v1';
const BACKUP_PREFIX = `${STORAGE_KEY}/backup-`;
// The tree that was on the board when a copy was last opened over it.
const REPLACED_KEY = `${STORAGE_KEY}/replaced`;
// What was on Google Drive when a Drive conflict was last settled.
const DRIVE_KEY = `${STORAGE_KEY}/drive`;

// Bumped only if the saved shape ever needs to change incompatibly. A save
// with a different version is never loaded half-understood — it's kept
// aside under a backup key instead (see loadGraph).
export const SAVE_VERSION = 1;

export function hasStorage() {
  try {
    return typeof window !== 'undefined' && !!window.localStorage;
  } catch {
    // Some browsers throw just for touching localStorage in certain modes
    // (e.g. cookies blocked in an iframe), not only for being unavailable.
    return false;
  }
}

// ---- Sanitising ----
//
// Everything that reaches state from outside (this browser's save, an opened
// copy, or a file on Drive) goes through here first. Rendering assumes every person is an
// object with string names and a numeric position; one `null` entry would
// crash the board on every load, with no way back short of clearing site
// data. Unknown extra fields are kept, so nothing written by a newer build is
// thrown away just because this one doesn't use it.

const STRING_FIELDS = ['firstName', 'lastName', 'additionalNames', 'birthYear', 'deathYear', 'occupation', 'notes'];

const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const asString = (value) => (typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '');

function sanitizePerson(id, raw) {
  if (!isRecord(raw)) return null;
  const strings = Object.fromEntries(STRING_FIELDS.map((field) => [field, asString(raw[field])]));
  const person = tidyApprox({ ...raw, id, ...strings });
  person.gender = typeof raw.gender === 'string' && raw.gender ? raw.gender : DEFAULT_GENDER;
  person.colorTheme = typeof raw.colorTheme === 'string' && raw.colorTheme ? raw.colorTheme : COLOR_THEMES[0].id;
  person.living = raw.living !== false;

  const x = raw.position?.x;
  const y = raw.position?.y;
  const hasPosition = Number.isFinite(x) && Number.isFinite(y);
  // A stand-in only: sanitizeGraph gives everyone without a position a
  // proper slot of their own once the whole graph is known.
  person.position = hasPosition ? { x, y } : { x: ORIGIN_X, y: TOP_MARGIN };
  person.hasSavedPosition = hasPosition;
  person.placed = hasPosition && raw.placed === true;
  person.placedGen = Number.isFinite(raw.placedGen) ? raw.placedGen : 0;
  return person;
}

// `raw` is anything shaped roughly like { people, relationships }. Returns a
// graph that's safe to render, plus how many people and relationships had to
// be dropped to get there — a relationship pointing at someone who doesn't
// exist, a self-link, or an entry that isn't an object at all.
//
// Ids are looked up as own keys only: every object also answers to names like
// "constructor", which are not people. "__proto__" can't be stored as a
// plain key at all, so anything filed under it is dropped.
export function sanitizeGraph(raw) {
  const rawPeople = isRecord(raw) ? raw.people : null;
  const rawRelationships = isRecord(raw) ? raw.relationships : null;
  let droppedCount = 0;

  // An array of people (keyed by their own `id`) is accepted too; anything
  // else that isn't an object map counts as nothing saved.
  const peopleEntries = Array.isArray(rawPeople)
    ? rawPeople.map((p) => [isRecord(p) && typeof p.id === 'string' ? p.id : null, p])
    : isRecord(rawPeople)
      ? Object.entries(rawPeople)
      : [];

  const people = {};
  peopleEntries.forEach(([id, value]) => {
    const person = id && id !== '__proto__' ? sanitizePerson(id, value) : null;
    if (person) people[id] = person;
    else droppedCount += 1;
  });

  const isPerson = (id) => typeof id === 'string' && Object.hasOwn(people, id);
  const relationships = {};
  Object.entries(isRecord(rawRelationships) ? rawRelationships : {}).forEach(([id, rel]) => {
    const usable =
      id !== '__proto__' &&
      isRecord(rel) &&
      typeof rel.kind === 'string' &&
      isPerson(rel.a) &&
      isPerson(rel.b) &&
      rel.a !== rel.b;
    if (usable) {
      relationships[id] = { ...rel, id };
    } else {
      droppedCount += 1;
    }
  });

  // Anyone without a saved position would otherwise sit on the stand-in
  // spot above, all stacked on top of each other.
  const unpositioned = Object.keys(people).filter((id) => !people[id].hasSavedPosition);
  Object.values(people).forEach((person) => {
    delete person.hasSavedPosition;
  });
  const placed = placeUnpositioned({ people, relationships }, unpositioned);

  return { people: placed.people, relationships, droppedCount };
}

// Checks a save's text, wherever it came from:
//   { status: 'ok', raw, people, relationships, droppedCount }
//   { status: 'unreadable' | 'unsupported-version', raw }
export function readSave(raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { status: 'unreadable', raw };
  }
  if (!isRecord(parsed)) return { status: 'unreadable', raw };
  if (parsed.version !== SAVE_VERSION) return { status: 'unsupported-version', raw };
  return { status: 'ok', raw, ...sanitizeGraph(parsed) };
}

// ---- Keeping an unreadable save aside ----

// Same content, same key: reloading a broken save again and again keeps ONE
// copy rather than filling storage with duplicates, and never overwrites a
// different backup.
function contentHash(text) {
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
  return hash.toString(36);
}

// Returns the backup key, or null if the copy couldn't be written (most
// likely because storage is full — the copy is as big as the original).
function backupRawSave(raw) {
  const key = `${BACKUP_PREFIX}${contentHash(raw)}`;
  try {
    window.localStorage.setItem(key, raw);
    return key;
  } catch {
    return null;
  }
}

// What's in this browser, and whether it can be used:
//   { status: 'empty' }
//   { status: 'ok', raw, people, relationships, droppedCount }
//   { status: 'unreadable' | 'unsupported-version', raw, backupKey }
// The last two never load anything: the board starts empty, the original
// text is copied to `backupKey` (null if even that failed), and it's up to
// the caller not to save over the original until it's safe to.
export function loadGraph() {
  if (!hasStorage()) return { status: 'empty' };
  let raw;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return { status: 'empty' };
  }
  if (!raw) return { status: 'empty' };

  const save = readSave(raw);
  return save.status === 'ok' ? save : { ...save, backupKey: backupRawSave(raw) };
}

export function saveGraph(graph) {
  if (!hasStorage()) return false;
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: SAVE_VERSION, people: graph.people, relationships: graph.relationships })
    );
    return true;
  } catch {
    // Storage full, disabled, or private-browsing quirks. Silent on
    // purpose per call — the caller decides whether and how often to warn,
    // since a toast on every keystroke-triggered save would be exhausting.
    return false;
  }
}

export function clearSavedGraph() {
  if (!hasStorage()) return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to do if removal itself fails — there's no more-defensive
    // fallback than "don't crash the reset".
  }
}

// ---- The save as raw text ----

// The saved text exactly as stored, readable or not — null if there's none.
export function readRawSave() {
  if (!hasStorage()) return null;
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

// Moves the current save out of the way so the next load starts empty. It's
// copied to a backup key first and only removed once that copy exists —
// unless `force` is set, which the caller only does after the person has
// already downloaded their own copy. Returns false if nothing was moved.
export function moveSaveAside({ force = false } = {}) {
  const raw = readRawSave();
  if (!raw) return true;
  if (!backupRawSave(raw) && !force) return false;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

// `family-tree-2026-01-31.json`, dated by the person's own calendar.
export function copyFileName(prefix = 'family-tree') {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${prefix}-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

export function downloadRawSave(raw, fileName = copyFileName('family-tree-backup')) {
  const blob = new Blob([raw], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

// ---- Copies and kept backups ----

// The same shape this browser's own save has, plus when it was made.
export function serializeCopy({ people, relationships }) {
  return JSON.stringify({ version: SAVE_VERSION, savedAt: new Date().toISOString(), people, relationships });
}

// Keeps the tree that's about to be replaced; only the latest one is kept.
// Returns false if it couldn't be written, leaving any earlier one alone.
export function backupReplacedGraph(graph) {
  if (!hasStorage()) return false;
  try {
    window.localStorage.setItem(REPLACED_KEY, serializeCopy(graph));
    return true;
  } catch {
    return false;
  }
}

// Keeps Drive's version, word for word, before anything replaces it; only the
// latest one is kept. Returns false if it couldn't be written.
export function backupDriveCopy(raw) {
  if (!hasStorage()) return false;
  try {
    window.localStorage.setItem(DRIVE_KEY, raw);
    return true;
  } catch {
    return false;
  }
}

export const isBackupKey = (key) =>
  key === REPLACED_KEY || key === DRIVE_KEY || String(key).startsWith(BACKUP_PREFIX);

export function readBackup(key) {
  if (!hasStorage() || !isBackupKey(key)) return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function deleteBackup(key) {
  if (!hasStorage() || !isBackupKey(key)) return false;
  try {
    window.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

function describeBackup(save) {
  if (save.status === 'unreadable') return "can't be read";
  if (save.status === 'unsupported-version') return 'from a different version';
  const count = Object.keys(save.people).length;
  return `${count} ${count === 1 ? 'person' : 'people'}`;
}

// Every backup in this browser: the replaced tree, then Drive's version, then
// the rest. The rest can't be opened: they were set aside because the app
// couldn't use them, or crashed with them on the board.
export function listBackups() {
  if (!hasStorage()) return [];
  let keys;
  try {
    keys = Object.keys(window.localStorage).filter(isBackupKey);
  } catch {
    return [];
  }
  const older = keys.filter((key) => key.startsWith(BACKUP_PREFIX)).sort();
  return [...[REPLACED_KEY, DRIVE_KEY].filter((key) => keys.includes(key)), ...older].flatMap((key) => {
    const raw = readBackup(key);
    if (raw === null) return [];
    const save = readSave(raw);
    const replaced = key === REPLACED_KEY;
    const fromDrive = key === DRIVE_KEY;
    const number = older.length > 1 ? ` ${older.indexOf(key) + 1}` : '';
    return [
      {
        key,
        canOpen: replaced || (fromDrive && save.status === 'ok'),
        label: replaced
          ? 'The tree you replaced'
          : fromDrive
            ? 'The tree that was on Google Drive'
            : `The older save${number}`,
        fileName: replaced
          ? copyFileName('family-tree-replaced')
          : copyFileName(fromDrive ? 'family-tree-drive' : 'family-tree-backup'),
        detail: describeBackup(save),
      },
    ];
  });
}
