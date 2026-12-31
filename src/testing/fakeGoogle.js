// A stand-in for Google, for tests only: the sign-in client on
// `window.google`, and a Drive app folder holding at most one file, behind
// `fetch`. Drive keeps its own clock, as the real one does. Nothing here
// touches the network.
export function installFakeGoogle() {
  const realFetch = globalThis.fetch;
  let clock = Date.parse('2030-01-01T00:00:00.000Z');
  let nextFileId = 1;
  let nextToken = 1;
  const rules = [];

  const drive = {
    file: null, // { id, raw, modifiedTime }
    requests: [], // 'find' | 'download' | 'upload', in order
    prompts: [], // the `prompt` of each token request
    revoked: [],
    expired: new Set(), // tokens Drive no longer accepts
    holdSignIn: false, // leave Google's window open until finishSignIn()
    finishSignIn: () => {},

    // What another device, or another version of the app, would do.
    saveFromElsewhere(content, id = drive.file?.id) {
      write(id, typeof content === 'string' ? content : JSON.stringify({ version: 1, ...content }));
    },
    tree: () => JSON.parse(drive.file.raw),
    names: () => Object.values(drive.tree().people).map((p) => p.firstName).sort(),
    count: (kind) => drive.requests.filter((r) => r === kind).length,

    // The next request of this kind fails; with `lands`, only its answer is
    // lost and Drive still carries it out.
    failNext(kind, { lands = false } = {}) {
      rules.push({ kind, lands, fail: true });
    },
    // The next request of this kind is carried out, but not answered (or, with
    // `fail`, not failed) until the returned function is called.
    holdNext(kind, { fail = false } = {}) {
      let release;
      const held = new Promise((resolve) => (release = resolve));
      rules.push({ kind, lands: !fail, fail, held });
      return release;
    },
    uninstall() {
      globalThis.fetch = realFetch;
      delete window.google;
    },
  };

  function write(id, raw) {
    clock += 60000;
    drive.file = { id: id || `file-${nextFileId++}`, raw, modifiedTime: new Date(clock).toISOString() };
  }

  const answer = (status, body) => ({
    ok: status < 400,
    status,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    json: async () => (typeof body === 'string' ? JSON.parse(body) : body),
  });

  function carryOut(kind, url, body) {
    const id = url.pathname.split('/files/')[1];
    const known = drive.file && (!id || id === drive.file.id);
    const about = () => ({ id: drive.file.id, modifiedTime: drive.file.modifiedTime });
    if (kind === 'find') return answer(200, { files: drive.file ? [about()] : [] });
    if (id && !known) return answer(404, 'File not found');
    if (kind === 'download') return answer(200, drive.file.raw);
    // Creating sends the name and the tree in one multipart body.
    write(id, id ? body : body.split('\r\n\r\n')[2].split('\r\n--')[0]);
    return answer(200, about());
  }

  globalThis.fetch = async (address, { method = 'GET', headers = {}, body } = {}) => {
    const url = new URL(address);
    if (url.host !== 'www.googleapis.com') throw new Error(`Unexpected request to ${url.host}`);
    const kind = method !== 'GET' ? 'upload' : url.searchParams.get('alt') === 'media' ? 'download' : 'find';
    drive.requests.push(kind);
    if (drive.expired.has(headers.Authorization?.replace('Bearer ', ''))) return answer(401, 'Invalid Credentials');

    const at = rules.findIndex((rule) => rule.kind === kind);
    const rule = at >= 0 ? rules.splice(at, 1)[0] : null;
    const result = !rule || rule.lands ? carryOut(kind, url, body) : null;
    await rule?.held;
    if (rule?.fail) throw new Error('network down');
    return result;
  };

  window.google = {
    accounts: {
      oauth2: {
        initTokenClient: () => {
          const client = {
            callback: () => {},
            requestAccessToken: ({ prompt }) => {
              drive.prompts.push(prompt);
              const reply = () => client.callback({ access_token: `token-${nextToken++}` });
              if (drive.holdSignIn) drive.finishSignIn = reply;
              else Promise.resolve().then(reply);
            },
          };
          return client;
        },
        revoke: (token, done) => {
          drive.revoked.push(token);
          done?.();
        },
      },
    },
  };

  return drive;
}

export const person = (id, firstName, x = 360) => ({
  id,
  firstName,
  lastName: 'Lee',
  gender: 'female',
  living: true,
  position: { x, y: 120 },
});

// A tree of people with these first names.
export const treeOf = (...names) => ({
  people: Object.fromEntries(names.map((name, i) => [name.toLowerCase(), person(name.toLowerCase(), name, 360 + i * 202)])),
  relationships: {},
});
