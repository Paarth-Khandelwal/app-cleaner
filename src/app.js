<script type="module">
const $ = id => document.getElementById(id);
const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const icon = name => { const t = document.createElement("template"); t.innerHTML = `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`; return t.content; };
const toBase64 = text => btoa(String.fromCharCode(...new TextEncoder().encode(text)));
const nice = n => { for (const u of ["B", "KB", "MB"]) { if (n < 1024) return `${+n.toFixed(1)} ${u}`; n /= 1024; } return `${n.toFixed(2)} GB`; };
const plural = n => `${n} item${n === 1 ? "" : "s"}`;
let desktop, data = null, current = null, found = [], busy = false, sort = { key: "match", down: true };

// Runs one of the PowerShell scripts above and returns the list it prints.
function powershell(script) {
  return new Promise((done, fail) => {
    const p = desktop.childProcess.spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script]);
    let out = "", err = "";
    p.stdout.on("data", t => out += t);
    p.stderr.on("data", t => err += t);
    p.on("error", fail);
    p.on("close", () => {
      try { done(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(out.trim()), c => c.charCodeAt(0))))); }
      catch { fail(new Error(err.trim() || "Windows gave no answer")); }
    });
  });
}

// ---- messages ----
function say(text, bad = false) { $("status").textContent = text; $("foot").classList.toggle("bad", bad); }

// The content area shows one of these at a time.
function show(id) { for (const n of ["message", "skeleton", "table", "storage"]) $(n).hidden = n !== id; }

// Fills the content area with one message, and a button if there is something to do.
function message(symbol, title, text, label, action) {
  show("message"); $("count").textContent = "";
  $("message-icon").setAttribute("href", "#i-" + symbol);
  $("message-title").textContent = title; $("message-text").textContent = text;
  $("message-button").hidden = !label; $("message-button").textContent = label || "";
  $("message-button").onclick = () => action().catch(e => { $("message-text").textContent = `That did not work: ${e.message}`; });
}

// ---- reading Windows ----
const script = (id, values = {}) => Object.entries(values).reduce((s, [k, v]) => s.replace(`@${k}@`, toBase64(v)), $("ps-common").textContent + $(id).textContent);
const run = (id, values) => powershell(script(id, values));

async function readApps() {
  const list = await run("ps-apps");
  if (!list?.installed?.length) throw new Error("Windows gave an empty list of apps");
  return list;
}

// The installed app, other than this one, that uses this path or something inside it.
function usedBy(app, path) {
  const p = path.toLowerCase(), overlaps = other => { const q = other.toLowerCase(); return q === p || q.startsWith(p + "\\") || p.startsWith(q + "\\"); };
  // Also folders that belong to another app without being its program folder, such as one that two apps share.
  return (data.used.find(u => u.id !== app.id && overlaps(u.path)) || data.installed.find(a => a.id !== app.id && a.own && a.own.split("\n").some(overlaps)) || data.games.find(g => sizeKey(g) !== sizeKey(app) && overlaps(g.own)))?.name;
}

const norm = text => text.toLowerCase().replace(/[^\p{L}\p{Nd}]/gu, "");
const claude = path => /claude/i.test(path.replace(/^.:\\users\\[^\\]+/i, "")); // not the name of the person's own folder
// Who an item with only a similar name really belongs to: Windows, Claude, or another app whose name it carries at least as fully.
function namedAfter(app, path) {
  if (/^.:\\program files( \(x86\))?\\windows /i.test(path)) return "Windows";
  if (claude(path)) return "Claude";
  const name = norm(path.slice(path.lastIndexOf("\\") + 1).replace(/\.(lnk|url)$/i, "")), longest = a => Math.max(0, ...a.queries.map(norm).filter(q => name.includes(q)).map(q => q.length));
  return data.installed.find(a => a.id !== app.id && longest(a) > 3 && longest(a) >= longest(app))?.name;
}
// True if the name holds the app's name as whole words: UnityHub and unity-updater for Unity, but not Community.
function carries(name, q) {
  const text = norm(name), edges = new Set([0]); let at = 0;
  for (const word of name.split(/[^\p{L}\p{Nd}]+|(?<=\p{Ll})(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}\p{Ll})|(?<=\p{L})(?=\p{Nd})|(?<=\p{Nd})(?=\p{L})/u)) edges.add(at += norm(word).length);
  for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + 1))
    if (edges.has(i) && (edges.has(i + q.length) || /^(app|update|helper|launcher|setup|data|cache|crash|desktop|client|software|browser)/.test(text.slice(i + q.length)))) return true;
  return false;
}
// Items that carry the app's full name are picked too. Not for parts of Windows, guesses or a typed name: those need a look first.
const similarTo = (app, name) => !app.maybe && !app.typed && !(app.id && shared.test(app.name)) && app.queries.map(norm).some(q => q.length > 3 && carries(name, q));

// Leaves out items inside another item of the list, so nothing counts twice.
const outer = items => items.filter(i => !items.some(o => i.path.toLowerCase().startsWith(o.path.toLowerCase() + "\\")));
// Windows' own estimate is used when it is larger: some program files sit in places this app does not search.
const appSize = (app, items) => Math.max(app.estimate || 0, outer(items).reduce((n, i) => n + i.size, 0));

// Finds everything that belongs to these apps, in one walk through the folders. Gives one list per app.
async function scanAll(apps) {
  const lists = await run("ps-scan", { APPS: JSON.stringify(apps.map(a => ({ queries: a.queries, own: a.own || "" }))) });
  return apps.map((app, n) => lists[n].items.map(i => {
    const cut = i.path.lastIndexOf("\\"), owner = usedBy(app, i.path) || (i.match === 1 || !app.id && claude(i.path) ? namedAfter(app, i.path) : ""), name = i.path.slice(cut + 1), similar = !owner && i.match === 1 && similarTo(app, name), big = i.size > binSize(i.path);
    return { ...i, owner, big, name, similar, place: i.path.slice(0, cut), match: owner ? 0 : i.match, ticked: similar || !owner && i.match === 2 && !app.maybe && !app.typed };
  }));
}
const scan = async app => (await scanAll([app]))[0];

// Scans many apps, up to 12 in one go and three goes at a time. left() gives the apps still to do.
async function scanEach(left, got) {
  const taken = new Set();
  await Promise.all([1, 2, 3].map(async () => {
    for (;;) {
      const some = [];
      for (const a of left()) if (some.length < 12 && JSON.stringify(some).length < 10000 && !taken.has(sizeKey(a))) { taken.add(sizeKey(a)); some.push(a); }
      if (!some.length) return;
      const lists = await scanAll(some);
      some.forEach((a, n) => got(a, lists[n]));
    }
  }));
}

const signs = app => [app.saves && "This seems to hold saves, such as game progress.", app.recent && "Something changed in it in the last 14 days, so it may still be in use."].filter(Boolean).join(" ");

// What the Recycle Bin on this item's drive can hold.
const binSize = path => data.bins[driveOf(path)] ?? Infinity;
const everything = () => [...data.removed, ...data.maybe, ...data.games, ...data.installed];

// Drivers, parts of Windows and things other apps need.
const shared = /driver|runtime|redistributable|framework|^microsoft (windows|edge|visual c)|^(nvidia|intel|dell|alienware|xbox|realtek|dolby)\b/i;

// ---- list of apps ----
function showApps() {
  if (!data) return;
  const text = $("filter").value.trim().toLowerCase();
  const list = everything().filter(a => a.name.toLowerCase().includes(text));
  $("apps").replaceChildren(...list.map(a => {
    const b = make("button", { type: "button", title: a.name, onclick: () => { menu(false); open(a); } }, make("span", { textContent: a.name }));
    if (a.id && shared.test(a.name)) b.append(make("b", { className: "badge", title: "A driver, part of Windows or something other apps share", textContent: "System" }));
    if (!a.id) b.append(make("b", { className: "badge", textContent: a.saves ? "Has saves" : a.recent ? "Used recently" : a.maybe ? "Not sure" : a.game ? "Game" : "Files left" }));
    b.setAttribute("aria-pressed", a === current);
    const box = make("input", { type: "checkbox", checked: picked.has(sizeKey(a)), ariaLabel: `Pick ${a.name}`, title: "Pick several apps to remove them together" });
    box.onchange = () => { picked[box.checked ? "add" : "delete"](sizeKey(a)); showPicked(); if (box.checked) measure(a); };
    return make("li", {}, box, b);
  }));
  showPicked();
  if (!list.length) $("apps").append(make("li", {}, make("p", { textContent: "No apps match. Press Enter to search your folders for this name." })));
}

const narrow = () => getComputedStyle($("menu")).display !== "none"; // the list is behind a button
const welcome = "Pick an app to uninstall";
async function loadApps() {
  say("Reading your apps…");
  try {
    const list = await readApps();
    const removed = list.removed;
    say("");
    data = { ...list, removed: [] };
    showApps();
    // List a removed app only if it really left something behind.
    await scanEach(() => removed, (app, items) => { if (items.some(i => i.ticked && i.match === 2)) { data.removed.push(app); showApps(); } }).catch(() => {});
    // Only over the first message, never over something the person has opened meanwhile.
    if (data.removed.length && !$("message").hidden && $("message-title").textContent === welcome) {
      const names = data.removed.map(a => a.name).join(", ");
      message("folder", data.removed.length === 1 ? "1 removed app left files behind" : `${data.removed.length} removed apps left files behind`, names + (data.maybe.length ? `. The list also shows folders that App Cleaner is not sure about.` : ""), `Show ${data.removed[0].name}`, async () => open(data.removed[0]));
    }
  } catch (e) {
    say("");
    $("apps").replaceChildren(make("li", {}, make("p", { textContent: "Could not list your apps." })));
    message("search", "Could not list your apps", e.message, "Try again", loadApps);
  }
}

function menu(on) {
  const was = $("side").classList.contains("open");
  $("side").classList.toggle("open", on);
  if (on) $("filter").focus(); else if (was) $("menu").focus();
}
$("menu").onclick = () => menu(true);
$("close-menu").onclick = () => menu(false);
$("work").onclick = () => menu(false);
$("filter").oninput = showApps;
// Enter opens the only match, or searches the folders for a name that is not in the list.
$("filter").onkeydown = event => {
  if (event.key !== "Enter" || !data) return;
  const name = $("filter").value.trim(), list = [...$("apps").querySelectorAll("button")];
  if (list.length === 1) return list[0].click();
  if (list.length || name.replace(/[^\p{L}\p{Nd}]/gu, "").length < 3) return;
  menu(false); open({ id: "", name, queries: [name], own: "", typed: true });
};

// ---- one app ----
$("uninstall").onclick = () => ask([{ app: current, items: found.filter(i => i.ticked && !i.similar), similar: found.filter(i => i.ticked && i.similar) }]);
function setBusy(on) { $("work").ariaBusy = busy = on; $("side").inert = on; count(); }

async function open(app) {
  if (busy) return;
  current = app; found = []; showApps(); say(`Looking for everything that belongs to ${app.name}…`);
  setBusy(true); show("skeleton");
  try {
    found = await scan(app);
    sort = { key: "match", down: true };
    if (!app.id && !found.length) message("check", "Nothing found", `No folders or shortcuts match "${app.name}".`);
    else { details(!!(app.maybe || app.typed)); showRows(); }
    say("");
  } catch (e) { say(""); message("search", "The search did not work", e.message, "Try again", async () => open(app)); }
  setBusy(false);
}

function details(on) {
  $("table").classList.toggle("closed", !on);
  $("details").ariaExpanded = on;
  $("details").textContent = on ? "Hide details" : "Show details";
}
$("details").onclick = () => details($("table").classList.contains("closed"));

function count() {
  const ticked = found.filter(i => i.ticked), check = found.filter(i => i.match === 1 && !i.ticked).length;
  const size = nice(outer(ticked).reduce((n, i) => n + i.size, 0));
  const mine = found.filter(i => !i.owner), kept = found.filter(i => i.owner);
  $("count").textContent = mine.length ? `${plural(mine.length)}, ${ticked.length} ticked (${size})` : "";
  if (!current) return;
  $("app-name").textContent = current.name;
  const big = found.filter(i => i.big && i.match === 2 && !i.owner);
  $("app-state").textContent = (current.game
    ? `This game has no uninstaller, so its folder is removed (${nice(found.find(i => i.path === current.own)?.size || 0)}).${big.length ? " It is too big for the Recycle Bin, so it can only be deleted forever." : ""}`
    : current.id
    ? ticked.length ? `Installed. Uninstalling also removes ${plural(ticked.length)} (${size}).` : "Installed. No extra folders or shortcuts to remove."
    : current.maybe ? `${signs(current) || "No app or game found on this laptop seems to use this, but that is a guess."} Look inside before you tick anything.`
    : current.typed ? "Not in the list of installed apps, but something may still use these. Look inside before you tick anything."
    : ticked.length ? `Already gone, but ${plural(ticked.length)} left behind (${size}).` : "Already gone. Tick what you want to remove in the details.")
    + (check && !current.maybe && !current.typed ? ` ${check} more ${check === 1 ? "looks" : "look"} related and will be kept. Tick ${check === 1 ? "it" : "them"} in the details to remove ${check === 1 ? "it" : "them"} too.` : "")
    + (big.length && !current.game ? ` ${plural(big.length)} too big for the Recycle Bin can only be deleted forever.` : "")
    + (kept.length ? ` Kept: ${plural(kept.length)} used by ${[...new Set(kept.map(i => i.owner))].join(", ")}.` : "");
  $("details").hidden = !mine.length;
  $("uninstall").disabled = busy || !current.id && !ticked.length;
}

const showFolder = path => desktop.shell.showItemInFolder(path).catch(e => say(`Could not open it: ${e.message}`, true));

function showRows() {
  for (const b of $("heads").querySelectorAll("button")) {
    b.querySelector("svg")?.remove();
    b.ariaLabel = `Sort by ${b.textContent}`;
    if (b.dataset.key === sort.key) { b.append(icon(sort.down ? "down" : "up")); b.ariaLabel += sort.down ? ", now descending" : ", now ascending"; }
  }
  const { key, down } = sort;
  found.sort((a, b) => (typeof a[key] === "number" ? a[key] - b[key] : a[key].localeCompare(b[key])) * (down ? -1 : 1) || a.path.localeCompare(b.path));
  $("rows").replaceChildren(...found.filter(i => !i.owner).map(item => {
    const [label, why] = item.big ? ["Too big", "Too big for the Recycle Bin. It can only be deleted forever."] : item.match === 2 ? ["Same name", item.path] : item.similar ? ["Similar name", "Carries the full name of this app, so it is removed too. Untick it to keep it."] : ["Check first", "Similar name, or inside another folder. It may belong to another app."];
    const box = make("input", { type: "checkbox", checked: item.ticked, ariaLabel: `${item.path}, ${nice(item.size)}, ${label}${label === "Same name" ? "" : ": " + why}` });
    const row = make("li", { className: "row" + (item.ticked ? " on" : "") },
      make("label", { title: item.path }, box,
        make("span", { className: "name" }, icon(item.file ? "shortcut" : "folder"), make("b", { textContent: item.name })),
        make("span", { className: "place", textContent: item.place }),
        make("span", { className: "size", textContent: nice(item.size) }),
        make("span", { className: "match" + (item.match === 1 && !item.similar || item.big ? " similar" : ""), title: why }, make("b", { className: "badge", textContent: label }))),
      make("button", { type: "button", className: "icon", title: "Show in File Explorer", ariaLabel: `Show ${item.path} in File Explorer`,
        onclick: () => showFolder(item.path) }, icon("open")));
    box.onchange = () => { item.ticked = box.checked; row.classList.toggle("on", box.checked); count(); };
    return row;
  }));
  show("table");
  count();
}

$("heads").onclick = event => {
  const key = event.target.closest("button")?.dataset.key;
  if (!key) return;
  sort = { key, down: sort.key === key ? !sort.down : key === "size" || key === "match" };
  showRows();
};

// ---- storage ----
const sizes = new Map(), sizeKey = app => app.id || "gone " + app.name + (app.game ? app.own : "");
let measuring = false, space, onDrive = ""; // onDrive: the drive to show, or "" for all of them
const driveOf = path => path.slice(0, 2).toUpperCase();

// How much of an app is on each drive. What only its own estimate knows about counts where the app is installed.
function byDrive(app, items) {
  const parts = {}, add = (path, size) => { if (size > 0) parts[driveOf(path)] = (parts[driveOf(path)] || 0) + size; }, store = space.programs[app.id];
  for (const i of outer(items)) add(i.path, i.size);
  add(app.at || app.own || space.windows, appSize(app, items) - outer(items).reduce((n, i) => n + i.size, 0));
  if (store) add(store.path, store.size);
  return parts;
}

function showStorage() {
  if ($("storage").hidden) return;
  if ($("sizes").matches(":active")) return setTimeout(showStorage, 200); // a click on a row gets lost if the row is replaced under it
  const all = everything(), here = i => !onDrive || driveOf(i.path) === onDrive, drives = space.drives.filter(d => !onDrive || d.name === onDrive);
  const free = drives.reduce((n, d) => n + d.free, 0), room = drives.reduce((n, d) => n + d.total, 0), names = new Intl.ListFormat("en").format(drives.map(d => d.name));
  const list = all.filter(a => sizes.has(sizeKey(a))).map(app => { const { shared, parts } = sizes.get(sizeKey(app)); return { app, shared: shared.filter(here), size: onDrive ? parts[onDrive] || 0 : Object.values(parts).reduce((n, s) => n + s, 0) }; }).filter(x => x.size).sort((a, b) => b.size - a.size);
  const done = all.filter(a => sizes.has(sizeKey(a))).length, shared = new Map(list.flatMap(x => x.shared.map(i => [i.path, i.size])));
  const sum = items => items.reduce((n, i) => n + i.size, 0);
  const total = list.reduce((n, x) => n + x.size - sum(x.shared), 0) + [...shared.values()].reduce((n, s) => n + s, 0); // folders two apps share count once
  $("drives").hidden = space.drives.length < 2;
  for (const b of $("drives").children) b.ariaPressed = b.value === onDrive;
  $("drive-title").textContent = `${nice(free)} free of ${nice(room)} on ${names}`;
  $("drive-bar").style.width = `${100 * (1 - free / room)}%`;
  $("drive-text").textContent = total ? `The apps below use about ${nice(total)} on ${names}. Space comes back when you empty the Recycle Bin.` : done < all.length ? "Measuring your apps…" : `No apps found on ${names}.`;
  const at = document.activeElement?.closest("#sizes button")?.dataset.key;
  $("sizes").replaceChildren(...list.map(({ app, size }) => {
    const bar = make("i"); bar.style.width = `${100 * size / list[0].size}%`;
    const b = make("button", { type: "button", title: `Open ${app.name}`, ariaLabel: `${app.name}, about ${nice(size)}${app.id || app.game ? "" : ", not installed"}`, onclick: () => open(app) },
      make("span", { className: "name", textContent: app.name }), make("span", { className: "track" }, bar), make("span", { className: "size", textContent: nice(size) }));
    b.dataset.key = sizeKey(app);
    return make("li", {}, b);
  }));
  if (at) [...$("sizes").querySelectorAll("button")].find(b => b.dataset.key === at)?.focus();
  const unknown = all.filter(a => sizes.has(sizeKey(a)) && !Object.keys(sizes.get(sizeKey(a)).parts).length).length;
  say(done < all.length ? `Measured ${done} of ${all.length} apps…` : unknown ? `${unknown === 1 ? "1 app is" : `${unknown} apps are`} not shown because the size is not known.` : "");
}

async function storage() {
  if (busy || !data) return;
  current = null; found = []; showApps(); count(); menu(false);
  show("skeleton"); say("Reading your drives…");
  try {
    space = await run("ps-storage");
    if (!space.drives.some(d => d.name === onDrive)) onDrive = "";
    $("drives").replaceChildren(...["", ...space.drives.map(d => d.name)].map(d => make("button", { type: "button", value: d, textContent: d || "All drives", onclick: () => { onDrive = d; showStorage(); $("sizes").scrollTop = 0; } })));
    if (current || busy) return; // another app was opened meanwhile
    show("storage"); showStorage();
    if (measuring) return;
    measuring = true;
    try {
      await scanEach(() => everything().filter(a => !sizes.has(sizeKey(a))), (app, items) => {
        const own = (app.own || "").split("\n"), shared = items.filter(i => i.owner && own.includes(i.path));
        sizes.set(sizeKey(app), { shared, parts: byDrive(app, [...shared, ...items.filter(i => i.similar || i.match === 2)]) });
        showStorage();
      });
    } finally { measuring = false; }
  } catch (e) {
    if (current || busy || $("storage").hidden && $("skeleton").hidden) return; // something else is on screen by now
    say(""); message("search", "Could not measure your storage", e.message, "Try again", storage);
  }
}
$("storage-open").onclick = storage;

// ---- uninstalling ----
const wait = ms => new Promise(done => setTimeout(done, ms));
let jobs = []; // what the question box is about: [{ app, items, similar }]
const jobItems = j => outer($("similar").checked ? [...j.items, ...j.similar] : j.items);
const jobSize = j => appSize(j.app, jobItems(j));
const sizeText = size => size ? ` (${nice(size)})` : "";

function ask(list) {
  if (busy || $("confirm").open) return;
  jobs = list; $("similar").checked = true;
  showJobs();
  $("confirm").showModal();
}

function showJobs() {
  const [{ app }] = jobs, one = jobs.length === 1, items = jobs.flatMap(jobItems), big = items.filter(i => i.big), installs = jobs.some(j => j.app.id), total = sizeText(jobs.reduce((n, j) => n + jobSize(j), 0));
  $("confirm-title").textContent = !one ? `Remove these ${jobs.length} apps${total}?` : app.id ? `Uninstall ${app.name}${total}?` : app.game || app.maybe || app.typed ? `Remove ${app.name}${total}?` : `Remove what ${app.name} left behind${total}?`;
  $("confirm-text").textContent = !items.length ? (one ? "Its own uninstaller will run." : "Their own uninstallers will run, one after the other.")
    : installs ? `${one ? "Its own uninstaller runs" : "Their own uninstallers run, one after the other,"} first. Then everything still left from this list is removed, including settings, saved logins and other saved data:` : "This will be removed:";
  const names = test => jobs.filter(j => test(j.app)).map(j => j.app.name).join(", ");
  const system = names(a => a.id && shared.test(a.name)), saves = names(a => a.saves), recent = names(a => a.recent), unsure = names(a => a.maybe && !a.saves && !a.recent);
  $("confirm-warning").textContent = [
    system && `${system}: a driver, part of Windows or something other apps share. Only uninstall it if you are sure.`,
    items.some(i => /\\(saved games|my games)\\/i.test(i.path)) && "The list includes game saves. Without them your progress in those games is lost.",
    saves && `${saves}: seems to hold saves, such as game progress.`,
    recent && `${recent}: something changed in it in the last 14 days, so it may still be in use.`,
    unsure && `${unsure}: App Cleaner is not sure that this is a leftover. Only remove it if you know what it is.`].filter(Boolean).join("\n");
  $("confirm-warning").hidden = !$("confirm-warning").textContent;
  $("confirm-list").hidden = one && !items.length;
  $("confirm-list").replaceChildren(...jobs.flatMap(j => [...one ? [] : [make("li", {}, make("b", { textContent: j.app.name + sizeText(jobSize(j)) }))], ...jobItems(j).map(i => make("li", { textContent: `${i.path} (${nice(i.size)})${i.similar ? ", similar name" : ""}` }))]));
  $("how").hidden = !items.length;
  const onlyBig = big.length > 0 && big.length === items.length;
  $("how-bin").disabled = onlyBig; $("how-bin").checked = !onlyBig;
  $("how-bin-note").textContent = onlyBig ? "Not possible: it is too big for the Recycle Bin." : big.length ? `You can restore it later. ${plural(big.length)} too big for the Recycle Bin will stay.` : "You can restore it later.";
  $("how-forever").checked = $("sure").checked = false;
  const similar = jobs.reduce((n, j) => n + j.similar.length, 0);
  $("similar-row").hidden = !similar;
  $("similar-text").textContent = `Also remove ${similar} with a similar name`;
  choose();
}
$("similar").onchange = () => { const forever = $("how-forever").checked; showJobs(); if (forever) { $("how-forever").checked = true; choose(); } };

// Deleting forever needs its own tick, so it cannot happen by pressing one button too fast.
function choose() {
  const forever = $("how-forever").checked;
  $("sure-row").hidden = !forever;
  if (!forever) $("sure").checked = false;
  $("yes").textContent = forever ? "Delete forever" : jobs.some(j => j.app.id) ? "Uninstall" : "Remove";
  $("yes").classList.toggle("danger", forever);
  $("yes").disabled = forever ? !$("sure").checked : !$("how-bin").checked;
}
$("how").onchange = choose;
$("no").onclick = () => $("confirm").close();

// Starts the app's uninstaller and waits until Windows no longer lists the app. False means the person stopped waiting.
async function uninstall(app, step, progress) {
  let stopped = false;
  message("trash", `Uninstalling ${app.name}${step}…`, `${progress} If its uninstaller opens a window, follow the steps there. The leftovers are removed when it has finished.`, "Stop waiting", async () => { stopped = true; });
  const had = (await run("ps-listed", { ID: app.id })).listed;
  if (had) await run("ps-launch", { ID: app.id }); // else it went meanwhile, perhaps together with another app
  for (let bad = 0; ;) {
    await wait(1000);
    if (stopped) return false;
    try {
      if ((await run("ps-listed", { ID: app.id })).listed) { bad = 0; continue; }
      const list = await readApps(); // the full list once, when the app seems gone
      data = { ...list, removed: data.removed };
      if (!had && data.installed.some(a => a.name === app.name)) throw new Error("it was updated meanwhile. Open it again and retry"); // the same app under a new id
      if (!data.installed.some(a => a.id === app.id)) return true;
    } catch (e) { if (++bad === 4) throw e; } // one answer at a bad moment does not count
  }
}

// Windows allows about 32,000 characters in one command, so a very long list goes in parts.
function parts(paths) {
  const all = []; let size = Infinity;
  for (const p of paths) {
    const n = toBase64(p).length + 2;
    if (size + n > 12000) { all.push([]); size = 0; }
    all.at(-1).push(p); size += n;
  }
  return all.map(p => p.join("\n"));
}

// Removes the approved items of one app. Returns how many went and what did not.
async function clear(app, items, forever, room) {
  const failed = [], left = [];
  for (const i of items) {
    if (!await desktop.fs.exists(i.path)) continue;
    if (usedBy(app, i.path)) failed.push(`${i.path} (another app uses it)`); else left.push(i);
  }
  let done = 0;
  if (forever) {
    const results = [];
    for (const PATHS of parts(left.map(i => i.path))) results.push(...await run("ps-delete", { PATHS }));
    // Outside the person's own folders, Windows may want an administrator.
    const locked = results.filter(r => r.problem && !/^.:\\users\\(?!public\\)/i.test(r.path));
    if (locked.length) {
      say("Windows may ask for permission. Choose Yes to finish.");
      for (const PATHS of parts(locked.map(r => r.path))) await run("ps-admin", { SCRIPT: script("ps-delete", { PATHS }) });
      for (const r of locked) if (!await desktop.fs.exists(r.path) && !await desktop.fs.exists(r.path + ".deleting")) r.problem = "";
    }
    for (const { path, problem } of results) { if (problem) failed.push(`${path} (${problem})`); else done++; }
    return { done, failed };
  }
  for (const { path, size } of left) {
    // When the Recycle Bin is full, Windows deletes its oldest items for good, so stop before this removal overfills it.
    const drive = driveOf(path);
    room[drive] ??= binSize(path);
    if (size > room[drive]) { failed.push(`${path} (does not fit in the Recycle Bin)`); continue; }
    for (let tries = 1; ; tries++) { // an uninstaller may still be finishing
      try {
        await desktop.shell.trashItem(path);
        if (await desktop.fs.exists(path)) throw new Error("it is still there");
        done++; room[drive] -= size; break;
      } catch (e) {
        if (tries === 3 || !await desktop.fs.exists(path)) { failed.push(`${path} (${e.message})`); break; }
        await wait(2000);
      }
    }
  }
  return { done, failed };
}

// An app whose uninstaller has run but whose files are still here moves to the leftovers in the list.
function leftover(app, mine) {
  if (!app.id) return app;
  const rest = { ...app, id: "", estimate: 0 };
  data.maybe = data.maybe.filter(a => !mine(a)); data.removed = [rest, ...data.removed.filter(a => !mine(a))];
  return rest;
}

const stay = event => event.preventDefault(); // closing the window halfway would leave files behind, so the browser asks first
$("yes").onclick = async () => {
  if ($("yes").disabled || busy) return;
  const list = jobs.map(j => ({ app: j.app, items: jobItems(j), size: jobSize(j) })), all = list.reduce((n, j) => n + j.size, 0), forever = $("how-forever").checked && $("sure").checked, one = list.length === 1, room = {}, failed = [], again = [];
  const kept = one && found.some(i => i.match === 2 && !i.ticked && !list[0].items.includes(i));
  $("confirm").close();
  let removed = 0, freed = 0;
  setBusy(true); addEventListener("beforeunload", stay);
  for (const [n, { app, items, size }] of list.entries()) {
    // Lists read while its uninstaller ran may show its folders as leftovers of an unknown app.
    const names = app.queries.map(norm), mine = a => sizeKey(a) === sizeKey(app) || !a.id && !a.game && a.queries.some(q => names.includes(norm(q)));
    const step = sizeText(size) + (one ? "" : `, ${n + 1} of ${list.length}`), progress = one ? "" : `${nice(freed)} of ${nice(all)} removed so far.`;
    try {
      if (app.id && !await uninstall(app, step, progress)) { failed.push(`${app.name} (still installed, you stopped waiting)`); again.push(app); continue; }
      if (items.length) { message("trash", `Removing ${app.name}${step}…`, `${progress} ${forever ? "Deleting its files forever." : "Moving its files to the Recycle Bin."}`); say(""); }
      const result = await clear(app, items, forever, room);
      removed += result.done;
      sizes.delete(sizeKey(app));
      if (result.failed.length) { failed.push(...result.failed); again.push(leftover(app, mine)); continue; }
      freed += size;
      if (!kept) for (const k of ["removed", "maybe", "games"]) data[k] = data[k].filter(a => !mine(a));
    } catch (e) { failed.push(`${app.name} (${e.message})`); again.push(data.installed.find(a => a.id === app.id) || data.installed.find(a => app.id && a.name === app.name) || leftover(app, mine)); }
  }
  current = null; found = []; picked.clear(); pickSizes.clear();
  const result = (freed ? `About ${nice(freed)} removed. ` : "") + (!removed ? "" : forever ? `${plural(removed)} deleted forever.` : `${plural(removed)} moved to the Recycle Bin. You can restore from there, or empty it to get the space back.`);
  if (failed.length) {
    message("folder", one ? `${list[0].app.name} ${removed ? "is not fully" : "was not"} removed` : `${list.length - again.length} of ${list.length} apps removed`, `${result} Not removed: ${failed.slice(0, 3).join("; ")}${failed.length > 3 ? ` and ${failed.length - 3} more` : ""}. If something is in use, close it or restart your laptop first.`, "Try again",
      async () => { if (one) return open(again[0]); for (const a of again) { picked.add(sizeKey(a)); measure(a); } showApps(); return bulk(); });
  } else message("check", kept ? "Done" : one ? `${list[0].app.name} is gone` : `${list.length} apps are gone`, result || "Nothing was left behind.", removed && !forever ? "Open Recycle Bin" : "", openBin);
  say(failed.length ? `Not removed: ${failed.join("; ")}` : "", failed.length > 0);
  removeEventListener("beforeunload", stay); setBusy(false); showApps();
};

// ---- several apps at once ----
const picked = new Set(), pickSizes = new Map(), queue = [];
let workers = 0;
function showPicked() {
  const apps = everything().filter(a => picked.has(sizeKey(a))), known = apps.filter(a => pickSizes.has(sizeKey(a)));
  const size = nice(known.reduce((n, a) => n + pickSizes.get(sizeKey(a)), 0));
  $("bulk").hidden = !picked.size;
  $("bulk-size").textContent = `${picked.size} selected, ${known.length < apps.length ? `${size} so far…` : `about ${size}`}`;
  $("bulk-go").lastChild.textContent = `Remove ${picked.size} app${picked.size === 1 ? "" : "s"}`;
}
// Measures ticked apps in the background, three at a time.
async function measure(app) {
  if (pickSizes.has(sizeKey(app))) return;
  queue.push(app);
  if (workers === 3) return;
  workers++;
  for (let a; a = queue.shift();) {
    if (!picked.has(sizeKey(a)) || pickSizes.has(sizeKey(a))) continue;
    const items = await scan(a).catch(() => []);
    pickSizes.set(sizeKey(a), appSize(a, items.filter(i => i.similar || i.match === 2)));
    showPicked();
  }
  workers--;
}
$("bulk-clear").onclick = () => { picked.clear(); showApps(); $("filter").focus(); };
$("bulk-go").onclick = () => bulk();

async function bulk() {
  if (busy) return;
  const apps = everything().filter(a => picked.has(sizeKey(a)));
  if (!apps.length) return;
  menu(false); current = null; found = []; showApps(); show("skeleton"); say(`Looking for everything that belongs to ${apps.length} app${apps.length === 1 ? "" : "s"}…`);
  setBusy(true);
  try {
    const list = apps.map(app => ({ app }));
    // Only items with the same name, never the "Check first" ones: those need a look in the details.
    await scanEach(() => apps, (app, all) => { const j = list.find(j => j.app === app); j.items = all.filter(i => i.match === 2); j.similar = all.filter(i => i.similar); });
    setBusy(false); say("");
    const ready = list.filter(j => j.app.id || j.items.length || j.similar.length);
    if (!ready.length) return message("check", "Nothing found", "These apps left nothing that can be removed.");
    message("trash", `${plural(ready.length).replace("item", "app")} picked`, "Nothing is removed until you confirm.", "Continue", async () => ask(ready));
    ask(ready);
  } catch (e) { setBusy(false); say(""); message("search", "The search did not work", e.message, "Try again", bulk); }
}

const openBin = () => desktop.childProcess.exec("start shell:RecycleBinFolder");
$("bin").onclick = () => openBin().catch(e => say(`Could not open the Recycle Bin: ${e.message}`, true));
$("settings").onclick = () => desktop.childProcess.exec("start ms-settings:appsfeatures").catch(e => say(`Could not open Settings: ${e.message}`, true));

// ---- keyboard ----
addEventListener("keydown", event => {
  const at = document.activeElement;
  if ($("confirm").open || $("side").hidden) return;
  if (event.ctrlKey && ["f", "k"].includes(event.key.toLowerCase()) || event.key === "/" && !at.matches("input[type=text]")) { event.preventDefault(); if (!busy) { menu(narrow()); $("filter").select(); } }
  else if (event.key === "Escape") menu(false);
  else if (event.key === "Delete" && !at.matches("input[type=text]")) { if (!$("table").hidden) $("uninstall").click(); }
  else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
    const list = at.closest("#rows, #apps, #sizes");
    if (!list) return;
    event.preventDefault();
    const stops = [...list.querySelectorAll(at.matches("#apps input") || list.id === "rows" ? "input" : "button")];
    const now = stops.indexOf(list.id === "rows" ? at.closest("li").querySelector("input") : at);
    stops.at({ ArrowDown: Math.min(now + 1, stops.length - 1), ArrowUp: Math.max(now - 1, 0), Home: 0, End: -1 }[event.key]).focus();
  }
});

// ---- looks ----
const looks = ["dark", "light", "glass"];
function setLook(look) {
  const next = looks[(looks.indexOf(look) + 1) % looks.length];
  document.documentElement.dataset.look = look;
  $("look").title = $("look").ariaLabel = `Look: ${look}. Switch to ${next}.`;
  $("look").onclick = () => { setLook(next); try { localStorage.look = next; } catch {} };
}
let saved; try { saved = localStorage.look; } catch {}
setLook(looks.includes(saved) ? saved : "dark");

// Placeholder rows, each a little different in length.
$("skeleton").append(...[62, 48, 71, 55, 66, 43].map(w => { const i = make("i"); i.style.width = w + "%"; return i; }));

// ---- start ----
function drawIcon() {
  const c = make("canvas", { width: 256, height: 256 }), g = c.getContext("2d");
  const token = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const box = (color, x, y, w, h, r) => { g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  box(token("--grey-900"), 0, 0, 256, 256, 52);
  box(token("--teal-500"), 44, 62, 84, 60, 14);
  box(token("--teal-300"), 44, 84, 168, 116, 14);
  g.strokeStyle = token("--teal-950"); g.lineWidth = 18; g.lineCap = g.lineJoin = "round";
  g.beginPath(); g.moveTo(96, 144); g.lineTo(120, 168); g.lineTo(164, 118); g.stroke();
  return c.toDataURL("image/png");
}

function offerInstall(state) {
  if (state === "opened" || state === "cancelled") return;
  if (state === "installed" && desktop.install.open) message("mark", "App Cleaner is installed", "Open it from here or from your Start menu.", "Open app", () => desktop.install.open().then(offerInstall));
  else if (state === "available") message("mark", "Install App Cleaner", "Uninstall apps together with everything they leave behind. It needs its own window to look through your folders.", "Install as app", () => desktop.install.request().then(offerInstall));
  else message("mark", "This page can't run on its own", "On Windows 11, open Setup from the folder you downloaded. In Claude, open this page in the desktop app.");
}

function checkAccess(state) {
  if (state === "granted") {
    $("side").hidden = $("foot").hidden = false;
    $("work").classList.remove("wide"); document.body.classList.add("ready");
    message("folder", welcome, "Choose one from the list, or tick several to remove them together. Apps marked \"Files left\" are already gone, but some of their files are still here. With other labels, look inside first.", narrow() && "Show your apps", async () => { await wait(0); menu(true); }); // after this click, which would close the list again
    loadApps(); $("filter").focus();
  } else if (state === "prompt") {
    message("folder", "Allow access to your app folders", "App Cleaner lists your apps, starts their uninstallers and removes what they leave behind. You choose between the Recycle Bin and deleting forever, and nothing happens until you confirm it.", "Allow access",
      async () => checkAccess((await desktop.permissions.request(["full-access"]))["full-access"]));
  } else if (state === "denied") {
    message("folder", "Access is turned off", "App Cleaner can't look through your folders without it.", "Change permissions",
      async () => { await desktop.permissions.manage(); checkAccess(await desktop.permissions.state("full-access")); });
  } else {
    message("folder", "Access isn't available right now", "Check that you are signed in to Claude, then try again.", "Try again",
      async () => checkAccess(await desktop.permissions.state("full-access")));
  }
}

async function start(old) {
  $("filter").value = old?.filter || "";
  window.claude?.hot?.snapshot?.(() => ({ filter: $("filter").value }));
  desktop = await window.claude?.use("desktop");
  if (!desktop?.fs) return offerInstall(await desktop?.install?.state());
  desktop.app.dock.setIcon(drawIcon()).catch(console.error);
  if (await desktop.os.platform() !== "win32") return message("mark", "Windows only", "App Cleaner works only on Windows.");
  checkAccess(await desktop.permissions.state("full-access"));
}
const boot = old => start(old).catch(e => message("mark", "App Cleaner could not start", e.message));
window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data);
</script>
</body>
</html>
