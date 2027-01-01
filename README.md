# Family Tree Editor

A browser-based whiteboard for building a family tree. It autosaves in this
browser and can optionally sync to your own Google Drive; export a PNG or PDF
to share it. There is no account to create and no backend of this app's own.

Your tree stays in your browser unless you export it, save a copy, or turn on
the optional Google Drive sync. Nothing is requested from Google until you click a Drive
sign-in button, and with Drive sync not set up (as shipped) the app never
contacts Google at all. See [Google Drive sync](#google-drive-sync-optional)
below.

## What you see

A soft off-white board with a faint grid, in cyan and white. Each person is a
card, shaped by gender (a rectangle for male, a circle for female) and
outlined in a colour you pick. A card shows the name (up to two lines, then
"…"; hover the name in the people list to see it in full) and "b. 1950" for
someone living. An approximate year has "c." in front: "c. 1890".
Someone who has died gets a grey card with a band along the bottom:
"† 1921 – 1990".

Lines carry the relationship, and the sidebar's **What the lines mean** key
draws the same glyphs:

| Line | Meaning |
|---|---|
| Solid, filled ring in the middle | Married |
| Solid, dot in the middle | Partners |
| Dashed, open ring | Engaged |
| Grey dashed | Separated |
| Grey dashed with a double slash | Divorced |
| Plain grey | Widowed |
| Solid line from the parents down to each child | Birth parent |
| Lighter dashed version of the same | Any other kind of parent (adoptive, step, foster, guardian) |
| Dotted arch over the cards | Full siblings; a darker arch is half, step or adopted siblings |
| Faint dotted line, with your own label | Something else (godparent, friend…) |

Partners usually sit side by side. When other cards sit between two partners
(an ex placed beyond a current partner, say), their line drops under the row
as a bracket instead of running behind those cards, and each extra card it
skips takes it a little deeper.

The colour palette is checked by a test: text colours have at least 4.5:1
contrast on the surfaces they're used on, and every line colour at least 3:1
against the board, in the app and in both export templates.

## Running it

You need Node 22.22.2 or newer in the 22 series, 24.15 or newer in the 24
series, or 26 and up. The test tools set that minimum.

```bash
npm install
npm run dev
```

Then open the URL Vite prints (usually `http://localhost:5173`).

`src/index.jsx` is the entry point (`index.html` loads it). To build and
check a production bundle:

```bash
npm run build
npm run preview   # serves dist/ locally
```

React and Konva are built into chunks of their own; jsPDF and its helpers
load only when someone exports a PDF.

## Running tests

```bash
npm test
```

Vitest, configured in `vite.config.js`. Most tests are plain unit tests of
the logic in `src/utils/` (layout, generations, validation, history, storage
and recovery, connectors, dates, export scaling, zoom and wheel handling,
colour contrast) and of the hooks (`useFamilyTree`, `useDriveSync`,
`useConfirmQueue`). Others render components, or the whole app with a
stand-in for the board, in jsdom to check dialogs, focus, labels, saving,
several open tabs, opening copies and the error screen. Drive sync is tested
against a fake Google (`src/testing/fakeGoogle.js`); no test contacts the real
one.

## Hosting it on GitHub Pages

This is a static, client-only app, so GitHub Pages can host it directly with
the included workflow, `.github/workflows/deploy.yml`.

1. Push this project to the `main` branch of a GitHub repo.
2. In the repo, go to **Settings → Pages** and set **Source** to
   **GitHub Actions**.
3. The push already started the workflow (see the **Actions** tab). When it
   finishes, the app is live at `https://<you>.github.io/<repo-name>/`.

What the workflow does:
- On every pull request into `main`, and every push to `main`, it installs
  dependencies, runs ESLint (`npm run lint`), runs the tests, then builds. A
  lint error or a failing test stops it.
- Only a push to `main` deploys. A pull request never publishes anything.
- It works out the base path from the repo name, so nothing needs editing: a
  project site is built for `/<repo-name>/`, and a user or organisation site
  (a repo named `<owner>.github.io`) for `/`.

For any other static host, run `npm run build` and upload `dist/`. It's built
for `/` unless you set `VITE_BASE_PATH`.

On Windows, set `VITE_BASE_PATH` from PowerShell rather than Git Bash: Git
Bash rewrites a value like `/x/` into a Windows path.

## Typeface

The app is set in Proxima Nova, a commercial typeface. It is not on Google
Fonts and won't load until you supply it. The comment at the top of
`index.html` explains the two ways: Adobe Fonts, or a purchased webfont
self-hosted from `public/fonts/`. Until then the browser uses the system UI
font, and everything else works normally.

## Project structure

```
index.html                 Vite HTML shell: loads src/index.jsx
public/favicon.svg         The browser tab icon
src/
  index.jsx                Entry point: mounts <App /> inside an ErrorBoundary
  index.css                Tailwind layers, the board's grid, focus ring, toast animation
  App.jsx                  Wires state, dialogs, menus and shortcuts together
  hooks/
    useFamilyTree.js        People/relationships state, undo/redo, derived generations
    useConfirmQueue.js      Yes/no questions shown one at a time
    useToasts.js            Notification queue
    useMediaQuery.js        matchMedia wrapper (drawer on phones, rail on desktop)
    useAutosave.js          Autosave to this browser, and several open tabs sharing one save
    useTreeCopies.js        Save a copy, Open a copy, and the backups kept in this browser
    useDriveSync.js         Optional Google Drive sync: sign-in, reconciliation, autosync
  components/
    Canvas.jsx              Konva board: pan/zoom, drag to move or link, selection box
    PersonNode.jsx          One person's card
    RelationshipLines.jsx   Every line, drawn from connectors.js geometry
    Sidebar.jsx             Controls, people list, line key, warnings, sync status
    Legend.jsx              The line key
    PersonModal.jsx         Add/edit a person; their links (Edit, Unlink); Delete
    RelationshipModal.jsx   Create or edit one link
    FormFields.jsx          Field style, label, radio group, sibling type, other parent, year input and Approximate box shared by the dialogs
    ExportModal.jsx         Name, Look, PNG/PDF
    ContextMenu.jsx         The menus: right-click, long-press, or a click on empty board
    ConfirmDialog.jsx       Yes/no question, with an optional "decide later"
    OpenCopyDialog.jsx      "Open this copy?", before one replaces a tree
    Modal.jsx               Shared dialog shell; only the top dialog takes keys
    Tooltip.jsx             Hover/focus tooltip and the (i) hint button
    SaveNotice.jsx          The "Not saved" notice, while autosave is failing or paused
    ToastStack.jsx          Notifications, in screen-reader live regions
    ErrorBoundary.jsx       Recovery screen if rendering crashes
  utils/
    constants.js            Genders, colours, relationship types, line styles, layout numbers, export templates
    links.js                Everyone's links, looked up by person (built once per change to the links)
    generations.js          Generation rows, cycle checks, sibling-type inference, sibling merges
    validation.js           What's blocked, what's only a warning, duplicate detection
    layout.js               Card placement, collision handling, Tidy the layout
    connectors.js           Line geometry, shared by drawing and drop detection
    viewport.js             Zoom limits and wheel/trackpad handling
    boardNav.js             Moving around the board with the keyboard
    boardPointer.js         What a click or drag on empty board does (pan, select, menu)
    longPress.js            Long-press detection for touch screens
    history.js              Undo/redo stack (50 steps)
    storage.js              localStorage save, load checks, copies and backups
    dates.js                Year parsing, approximate years and date warnings
    names.js                Display names
    id.js                   Ids (crypto.randomUUID with a fallback)
    exportTree.js           PNG/PDF export
    driveConfig.js          Your Google OAuth client ID (the one file to edit for Drive)
    driveSync.js            Drive REST calls and the sign-in reconciliation decision
  testing/
    fakeGoogle.js           Stand-in for Google sign-in and Drive, for tests only
  **/*.test.js              Vitest tests
```

## Using it

### Adding people

- Sidebar **Add person**, or the **Add the first person** button on an empty
  board. The new card goes in the middle of what you're looking at.
- Click empty board (with nobody selected) → **Add person here**, or
  right-click empty board → **Add a person here**.
- Right-click a card (or use **⋯** next to them in the people list):
  - **Add a parent** adds one parent above them. No second parent is needed.
  - **Add a child** adds a child below them. If they have any partners on
    record, the form asks **Who is the other parent?** and lists each of them
    once, with their status (current, separated, divorced or widowed), then
    **Not recorded**. It starts on their current partner (status "together",
    or no status) if they have exactly one, otherwise on **Not recorded**:
    separated, divorced and widowed partners are never assumed. Both parents
    are linked as birth parents; for another kind, [edit the
    link](#editing-and-removing-links) afterwards.
  - **Add a sibling** links the newcomer to the same parents if any are on
    record, with the same kind of link to each (an adoptive parent stays
    adoptive), and joins them to the person's whole sibling group. When the
    parents don't settle what kind of siblings they are (none on record, or
    only one birth parent), the form asks, starting from **Fully
    biological**. A full sibling gets the same kind of link to the rest of
    the group as the person has, so a step sibling stays one. Any other
    answer applies to everyone whose own parents don't say otherwise. A step
    sibling isn't linked to the person's parent, and an adopted one is linked
    as an adopted child.

  If the person is deleted in another tab while one of these forms is open, the
  form says so and keeps what you've typed, and nobody can be added until
  they're back.

Only first name, last name, gender and living status are asked for up front;
everything else is optional. Names are capped at 80 characters. Saving
someone whose name, gender and year of birth match a person already on the
board asks before adding them; the form stays open behind the question. If
either year of birth is approximate, one within 10 years counts as a match
(when editing, only if you changed the name, gender or year of birth).

Years are digits only, like `1953`; the fields accept nothing else. If a year
of birth or death is a best guess, tick **Approximate** under it, and the card
shows "c. 1890". Partnership years are always exact.

### Linking people

- Drag one card onto another and let go. An overlap of at least 30% of a card
  counts (22% when dragging by touch). A dialog asks how they're related, and
  nothing is saved until you confirm.
- Or select two people (click, then Shift-click; on touch, tap one then the
  other) and use **Link two people**. With one person selected, right-click
  someone else → **Link to {name}…**.
- **Adopt a card as a child:** drag a card onto a parent line or a couple's
  line and let go; the line lights up while you're over it. A confirmation
  names the parents and the child before anything is saved. Landing on a card
  takes priority over landing on a line. Sibling arches and "something else"
  links aren't drop targets, and nobody can be dropped onto a line they're
  already part of. On touch, the drop zones are wider, and a banner at the
  top says what's under the card.

### Editing and removing links

- Click a line → **Edit link…** or **Remove this link**. For a parent line,
  click the part that drops to a particular child; the menu offers each of
  that child's parent links by name. The trunk shared by several children
  isn't clickable.
- Or open a person (double-click their card) and use **Edit** or **Unlink**
  in their list of links.

Editing changes a link's details (type, status, years, or label), not who it
connects.

### Moving cards

Cards stay in their generation row and move left or right only. While you
drag, a card follows the pointer anywhere, so you can reach another card or a
line to link with. A plain drop keeps the new left/right position and puts
the card back on its own row. If it would land on top of another card, only
the dropped card is nudged to the nearest clear spot beside it.

Cards you drag keep the left/right position you gave them. Adding or deleting
people, new links and other collisions don't change it, even when they move
the card to another row. There are two exceptions:

- **Tidy the layout** rearranges everyone. After it, cards count as placed
  automatically until you drag them again.
- A card that changes row and would land on a card you dragged there earlier
  moves to the nearest clear spot beside it. It still counts as dragged.

- With several people selected, dragging one of them moves them all sideways
  together.
- A tiny wobble while clicking doesn't count as a move.
- **Selecting several people:** hold Shift and drag on empty board to draw a
  selection box. Without a Shift key (on a touch screen, say), click or tap
  empty board → **Select multiple**, then drag a box round them; it's
  one-shot, and Esc cancels it. **Select multiple** is in every board and
  person menu too. While anyone is selected, a note at the top of the board
  says how many, and that Esc or a click on empty board clears them.

### Pan and zoom

- **Pan:** drag on empty board to move around, or use two-finger scroll on a
  trackpad (up/down and sideways), the middle mouse button, Space + drag, or
  one finger on empty board on a touch screen.
  Space + drag works whatever has focus, except a text field or drop-down. If
  a button has focus, pressing Space on its own still presses it; a Space +
  drag pan doesn't.
- **Arrow keys** pan the board too (Shift + arrow pans further) while nobody
  is selected and the board, or nothing, has focus. With someone selected
  they move between people instead (see below).
- **Zoom:** the mouse wheel, a trackpad pinch, a two-finger pinch on touch,
  or the − / + buttons. One mouse-wheel notch is about 10%.
- **Fit everyone on screen** (⤢). Zooming out stops at 30%, or further out
  if that's what it takes to fit the whole tree, however wide. The most you
  can zoom in is 240%.

### Undo and redo

Sidebar buttons, or Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z (or Ctrl+Y). Up to 50
steps, kept until you close or reload the tab.

- Selecting people isn't a step.
- Saving a form without changing anything isn't a step.
- Deleting several people, adopting a card into one or two parents, and
  merging two sibling groups are each a single step.
- Undo, redo and Delete don't act while a dialog is open.

### Deleting

Right-click → **Delete**, the Delete or Backspace key with people selected, or
**Delete** in the person form. The question says how many links will go and
how many children stay on the board without that parent, for one person or
several.

### Keyboard and dialogs

- **Escape** closes only the dialog on top. With a question open over a form,
  the form and what you've typed in it stay. With a menu open, Escape closes
  just the menu; with **Select multiple** waiting for its drag, it cancels just
  that; with the panel open on a phone, it closes the panel; with nothing open,
  it clears the selection.
- Closing a person or link form with **Escape**, the **×** or a click outside
  asks first if you've changed anything in it. **Cancel** closes it straight
  away.
- **Tab** stays inside the top dialog.
- **Enter** in any field of the person form saves it, except in Notes, where
  it starts a new line.
- **Gender**, **Living status**, the other parent, the kind of siblings and
  the export **Look** work like radio buttons: one Tab stop each, and the arrow keys choose.
- When a dialog closes, focus goes back to whatever opened it. After an
  **Unlink**, it moves to the next link in the list.
- Fields that have an (i) hint are labelled for screen readers, with the hint
  read as their description.
- Notifications are announced by screen readers; errors interrupt.
- If a second yes/no question arrives while one is open (for example, a Drive
  conflict during a delete), it waits its turn instead of replacing the first.

**The board from the keyboard.** The board is a single Tab stop. While it has
keyboard focus, a dashed ring marks the current person, and screen readers
read out their name, years, and whether they're selected.

- **Arrow keys**, while someone is selected or the ring is on someone, move
  between people: left and right along a row, up and down to the nearest
  person in the row above or below. **Home** and **End** go to the ends of
  the row. The board pans to keep the person on screen. With nobody selected
  and no ring, the arrows pan the board instead. **Escape** clears the
  selection and hides the ring, so the arrows go back to panning; click a
  card, or Tab away and back, to move between people again.
- Moving selects the person you land on. **Shift** with an arrow adds them to
  the selection instead, so you can pick two people to link.
- **Space** selects or deselects the current person. (After a mouse click on
  the board, holding Space still pans.)
- **Enter** opens the current person for editing.
- **Shift+F10** or the **Menu** key opens their menu, the same one a
  right-click opens. On an empty board it offers **Add a person here** and
  **Select multiple**.
- **Delete** and **Backspace** delete the selection, as above.

**Menus.** A menu opened from the keyboard starts on its first item; one opened
by a click, tap, right-click or long-press takes focus without highlighting
anything. **Up**
and **Down** move between items (wrapping round), **Home** and **End** jump to
the first and last, **Enter** or **Space** picks one, and **Escape** or **Tab**
closes the menu. Focus goes back to where it was, including after a dialog
that the item opened.

**Touch.** A tap on empty board works like a click: with nobody selected it
opens **Add person here** / **Select multiple**, otherwise it clears the
selection. Holding a finger still on a card or on the empty board for half a
second opens the same menu a right-click does. Moving the finger first (to
drag or pan), or putting down a second finger (to pinch), cancels it. So does
the phone taking the touch over, for an incoming call or a system swipe. If
that happens while you're dragging a card, the card goes back where it was.

### Exporting

Sidebar **Export** → an optional name → **Look** → **Save PNG** or **Save
PDF**. The footer reads `Family tree of {name} — {date}`, or
`Family tree — {date}` without a name. A long name wraps onto more lines, and
the picture gets taller if it needs to. **Export** is off while the board is
empty, and the picture never shows who was selected. The file is named after
the name you give, in any script (`иванов-family-tree.png`).

- **The whole tree is exported, whatever you're zoomed to**, at twice the
  board's size for sharpness.
- **Large trees:** if that would make an image bigger than the browser can
  draw, it's exported at the largest size that fits, and a message says so
  ("…saved at 32% resolution"), rather than producing an empty file.
- **PDF:** one A4 page, landscape or portrait to match the tree, with the
  image compressed.
- **Look** is presentation only:
  - **Board** matches the screen;
  - **Parchment keepsake** uses warm paper tones and a serif font.

  Line colours never change between looks, because they carry meaning.

## Generations (computed, not typed in)

Each person's row comes from the links: a child is one row below a parent, and
partners and siblings share a row. "Something else" links impose nothing. Rows
are recomputed after every change. Each separate family group starts at the
top row, and someone with no parents on the board who partners into a family
takes their partner's row.

A link that would put someone in two generations at once is refused, with the
reason. For example, someone can't become the parent of their own sibling, or
the partner of their grandchild. If contradictory links get in anyway (from an
older save, say), each person keeps the row from the first link that placed
them, gets a warning badge (**!**), and clicking the badge explains.

## Where a card lands

Automatically placed cards sit on evenly spaced slots. A new card first works
out where it would like to be:
- under the middle of its parents;
- directly above its child;
- beside its sibling;
- the spot you right-clicked;
- or the middle of your current view.

It takes the nearest free slot to that point. A tie goes to the slot nearer
the board's centre line, so the board doesn't drift to one side as it grows.
The new card never takes a spot someone already has. Adding someone can still
move others, though:
- a parent added above someone can move their family down a row.
  Automatically placed cards may then shift sideways to find room; ones you
  dragged keep their left/right position, unless they'd land on another
  dragged card already in that row;
- an automatically placed card that you dropped another card very close to
  may move to its nearest free slot.

Cards can still end up overlapping, for example after someone changes
generation. Then the card that was placed automatically moves to its nearest
free slot. A card you dragged by hand is never moved this way; the one time
it can move is described under [Moving cards](#moving-cards).

If a saved tree (from this browser, Google Drive, or a hand-edited file) has
people with no position, each of them gets a free slot on their own row, near
whichever relatives already have one. They're placed in a fixed order, so the
same file always opens the same way. People who had a position keep it.

### Tidy the layout

The sidebar's **Tidy the layout** re-flows the whole board, including the
cards you've dragged. It groups each row into families by who
their recorded parents are; a partner with no parents on the board joins
their partner's family. It then works out the layout like this:
- The row with the most people sets the spacing. It's laid out first, evenly
  spaced.
- Rows below it are centred under their own parents. Each family branch gets
  as much room as its descendants need, so a crowded branch pushes its
  neighbours aside instead of being pulled off-centre.
- Rows above are centred over their own children.

It's one undo step, or none if nothing moves.

## Partnerships

- A person can have only one **current** partnership: together, separated, or
  no status. A separated partnership still counts, because separation isn't
  a divorce. To add a new current partner, first mark the old link as divorced
  or widowed: click it, then **Edit link…**. The error message says so.
- **Ended** partnerships (divorced, widowed) can be recorded at any time,
  alongside a current one, with anyone, including an earlier marriage to the
  same person. A remarriage is a new record, not a duplicate.
- Choosing **widowed** asks who has died (unless the board already says) and
  marks that person as no longer living.
- Start and end years are optional. The person form's link list shows them,
  and an end before the start shows up as a warning.

## Kinds of parents

A parent link is a birth, adoptive, step, foster, guardian or legal
guardian link. Only birth links draw solid; the rest share the
lighter dashed line and one "Non-birth parent" entry in the key. Only birth
parents count for the parent/child age warnings.

## Kinds of siblings

Full, half, step or adopted. The link dialog suggests one from the parents
already on the board, explains why, and lets you override it:
- **Full:** both people share two parents, all of them birth links.
- **Adopted:** they share parents, but at least one of those links isn't a
  birth link.
- **Half:** they share one birth parent, and both have a different second
  birth parent on record. While either second birth parent is missing,
  nothing is suggested, because they might be full siblings.
- **Step:** no shared parent, but their parents are partners.

A new sibling link merges the two people's whole sibling groups. If B
already has a sibling C and you link A to B, A and C become siblings too. Each
new pair gets its own type from its own parents. Pairs that would contradict
something (already parent and child, or partners) are left out, and the
confirmation message says how many were skipped. The merge is one undo step.

## What's blocked, and what's only a warning

Blocked, with a plain-language reason:
- linking someone to themselves;
- making someone their own ancestor;
- the same link twice;
- partners or siblings who are already parent and child;
- partners who are already siblings, and siblings who are already partners;
- a second current partnership;
- a link that contradicts generations.

Only warnings: these never block a save, and appear under **Worth a look**
in the sidebar:
- death before birth;
- a year in the future;
- "living" with a year of death;
- an age over 120;
- a birth parent born after the child, under 12 at the birth, or over 75
  years older;
- a partnership that ends before it starts;
- more than two birth parents;
- partners who have the same two birth parents.

An approximate year gets 10 years of leeway in the checks that compare years
of birth and death, so they only warn if the years would still look wrong.
A year in the future always warns.

When the person form is set to Alive, any year of death is cleared on save, so
the "living with a year of death" warning only comes from data saved
elsewhere or by an older version.

## Saving and recovery

The tree autosaves to this browser's `localStorage` after every change, and
reloads when you come back. Nothing leaves the browser this way, and it's not
a backup: clearing the board or this site's data erases it. Use **Save a
copy** to keep one that outlives this browser.

### Save a copy, Open a copy

**Save a copy** downloads `family-tree-YYYY-MM-DD.json`, with everyone, their
links and their positions. It's a plain text file and includes your notes, so
anyone who has it can read them. **Open a copy** reads one back, on this device
or another.

- An opened file goes through the same checks as the browser's own save. A file
  that can't be read, comes from a different version of the app, or has nobody
  in it is refused with a reason, and nothing changes. Broken records are
  skipped and counted.
- If there's anyone on the board, the app asks before replacing them, and
  offers **Save a copy first**. **Escape** keeps the tree you have.
- Opening is one Undo step. The tree it replaced is also kept in this browser,
  under **Backups in this browser** in the sidebar, where you can open,
  download or delete it. Only the latest replaced tree is kept.
- If the tree can't be backed up (storage full, say), it isn't replaced until
  you've saved a copy of it as it is now.

**Backups in this browser** also lists the last tree that was on Google Drive
when you [chose between two trees](#what-it-does), to open, download or delete,
and saves the app set aside itself (see below), to download or delete.

### When something goes wrong

- **The app is open in more than one tab.** The tabs share one save, and each
  shows what the others save straight away (one Undo step). If two tabs both
  have changes the other hasn't seen, the app asks which to keep instead of
  overwriting; Undo in that tab brings back the other version until you close
  or reload it.
- **A save can't be read, or was written by a different version of the
  app.** The board starts empty, and the original save is never overwritten.
  It's copied to a backup in this browser first, and a message offers
  **Download it**. If even that copy can't be made (storage full), autosave
  stays paused until you download it.
- **A save is readable but has broken records** (a person who isn't an
  object, a link to someone missing). Those are skipped, and a message says
  so. The rest loads.
- **Storage is unavailable or full.** A **Not saved** notice stays on the board
  until a save succeeds, with **Try again**; every further change tries again
  too. Nothing else is interrupted. The same notice shows while autosave is
  paused.
- **Something on the board crashes.** A recovery screen replaces the blank
  page, with **Reload the page**. In case the saved tree itself is the cause,
  it also offers **Download a backup of my data** and **Start with an empty
  board (the old tree is kept aside)**.

## Google Drive sync (optional)

An optional sign-in that also saves the tree to your own Google Drive. The
browser copy is still saved either way.

### What loads from Google

- **Only when you click a Drive sign-in or reconnect button:** Google's
  sign-in script, from `accounts.google.com/gsi/client`. Opening the page
  loads nothing from Google, and while Drive sync isn't set up nothing ever
  does.
- **Only after you sign in:** the tree itself is uploaded to and downloaded
  from your Drive.

### Setting it up

Drive sync is off until you add your own OAuth client ID. While
`src/utils/driveConfig.js` has its placeholder, the app shows no sign-in
controls.

1. In the [Google Cloud Console](https://console.cloud.google.com/), create a
   project (or reuse one), then **APIs & Services → Library**, and enable the
   **Google Drive API**.
2. **APIs & Services → OAuth consent screen**: choose **External** (or
   **Internal** for a Google Workspace org). It can stay in "Testing" for
   personal use, which limits sign-in to the test users you add.
3. **APIs & Services → Credentials → Create Credentials → OAuth client ID**,
   type **Web application**. Add your site's origin (for example
   `https://<you>.github.io`) under **Authorized JavaScript origins**.
4. Put the client ID (ending `.apps.googleusercontent.com`) in
   `GOOGLE_CLIENT_ID` in `src/utils/driveConfig.js`. It isn't a secret; this
   flow never uses a client secret.

### What it does

- **Scope.** It asks only for the `drive.appdata` scope: a hidden folder in
  your Drive that you can't see in Drive itself and other apps can't read. One
  file lives there, holding the tree plus a save version and time.
- **Sign-in.** The first sign-in shows Google's consent screen. On later
  visits sync doesn't resume by itself: the sidebar shows **Reconnect to
  Google Drive**, and one click signs in again without the consent screen.
  If that fails (third-party storage blocked, or access revoked), the
  **Sign in** button comes back.
- **The first check.** Right after signing in, the app compares Drive with
  this device:
  - Drive empty, this device has a tree: it's uploaded.
  - This device empty, Drive has a tree: it's downloaded.
  - Both hold the same tree: nothing to do.
  - Drive hasn't changed since this device last synced: this device's tree
    is uploaded.
  - Otherwise (another device saved since, or this device has never synced
    with that file): you choose **Use Drive's version**, **Keep this
    device** or **Decide later**.
- **Choosing between two trees.** The one you pick replaces the other.
  - **Decide later** replaces nothing, and so do **Escape**, the **×** and a
    click outside the question. Sync pauses, changes are still saved in this
    browser, and the sidebar shows **Choose which tree to keep**. After a
    reload, you're asked again when you reconnect.
  - Whichever tree you pick, Drive's version, as it is at that moment, is
    first kept under **Backups in this browser**. Only the latest one is
    kept. If there's no room for it, **Keep this device** replaces nothing
    until you've downloaded it.
  - After **Use Drive's version**, Undo brings back this device's tree, until
    you reload.
- **Downloads are checked.** A downloaded tree goes through the same checks
  as a local save, and broken records are skipped.
- **A newer version's file is left alone.** If the file on Drive was saved by
  a different version of the app, it's neither loaded nor replaced, at
  sign-in, by an upload or by **Keep this device**. Sync stops with a message
  asking you to reload the page to get the newest version.
- **Signing out** ends sync at once, whatever it was doing. An upload already
  on its way may still reach Drive, but it doesn't sign you back in, and
  nothing still downloading replaces your tree.
- **Ongoing saves.** After that, every change is uploaded about 2.5 seconds
  after you stop editing. Nothing is uploaded while nothing changes. A
  failed upload is retried a few times with growing delays before an error is
  shown, and a retry sends the tree as it is by then. The sidebar shows
  **Synced to Drive** with a green dot, or **Syncing…** with a pulsing cyan
  one.
- **Another device's save isn't overwritten.** Just before each upload the app
  checks whether Drive has changed since this device last synced. If it holds
  a different tree, you get the same question as at sign-in and nothing is
  uploaded until you choose. If it holds a tree this device already had, the upload goes ahead.

### What it doesn't do

- **No real-time collaboration.** Drive is checked at sign-in and before each
  upload, not in between, so an idle device doesn't show another device's
  changes. Nothing is merged: when both have changed, you choose one.
- **It can't rule out two uploads in the same instant.** Google Drive can't
  make an upload depend on the check before it, so if two devices save within
  the same moment, the later one wins.
- **It doesn't rely on this device's clock.** Whether Drive has changed
  since this device last synced is judged by Drive's own save times, so a
  device whose clock is wrong can't misjudge it.

## Deliberate simplifications

- No GEDCOM, CSV or XML import, and no export besides PNG, PDF and the
  app's own copy file.
- A PDF is always a single A4 page, so a very large tree prints small.
- Years only, as digits. No months or days, and no ranges or decades. Only
  years of birth and death can be marked approximate.
- **Add a child** offers only the person's partners as the other parent. To
  link anyone else, drag the child's card onto theirs afterwards.
- The board's grid is a fixed CSS background rather than something that
  pans or zooms with the cards.
- No photos.
