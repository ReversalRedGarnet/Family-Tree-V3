// Everyone's links, looked up by person.
//
// Tidy and the warnings ask for everybody's links, several times over, and
// reading every link on the board each time is slow on a large tree. The
// index is built once per `relationships` object and kept for as long as
// that object is: every edit makes a new one (that's what undo relies on),
// so an index can't go stale. The one rule that follows: never change a
// `relationships` object once it has been handed to anything in utils/.
const indexes = new WeakMap();
const NONE = [];

function indexLinks(relationships) {
  const byPerson = new Map();
  const file = (id, rel) => {
    const links = byPerson.get(id);
    if (links) links.push(rel);
    else byPerson.set(id, [rel]);
  };
  Object.values(relationships).forEach((rel) => {
    if (!rel) return;
    file(rel.a, rel);
    if (rel.b !== rel.a) file(rel.b, rel);
  });
  return byPerson;
}

// Every link this person is on either end of, in the order they were added.
export function linksOf(personId, relationships) {
  let byPerson = indexes.get(relationships);
  if (!byPerson) {
    byPerson = indexLinks(relationships);
    indexes.set(relationships, byPerson);
  }
  return byPerson.get(personId) || NONE;
}
