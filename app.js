
import {
  getFirebaseApp,
  getFirebaseAuth,
  getBroadcastDatabase,
  getBroadcastRef,
  ref,
  onValue,
  set,
  update,
  get,
  remove,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "./firebase-config.js";

import {
  getStorage,
  ref as storageRef,
  uploadBytes,
  getDownloadURL,
  deleteObject
} from "https://www.gstatic.com/firebasejs/11.1.0/firebase-storage.js";

import { push } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-database.js";

/* =========================================
   VSD SCOREBOARD V2
   Dashboard application
========================================= */

const $ = id => document.getElementById(id);

const auth = getFirebaseAuth();
const db = getBroadcastDatabase();
const root = getBroadcastRef();
const storage = getStorage(getFirebaseApp());

const PATH = "vsd_broadcast_v2";

let currentUser = null;
let currentData = {};
let currentMatchId = null;
let unsubscribe = null;
let lastSnapshot = null;
let timerInterval = null;
let timerSeconds = 0;
let timerRunning = false;

const GRAPHICS = [
  ["scoreboard", "Main Scoreboard"],
  ["teamAEvents", "Team A Events"],
  ["teamBEvents", "Team B Events"],
  ["vsdLogo", "VSD Logo"],
  ["commentators", "Commentators"],
  ["ticker", "Bottom Ticker"],
  ["sponsor", "Sponsor Banner"],
  ["alert", "Goal / Event Alert"],
  ["stats", "Match Statistics"],
  ["lowerThird", "Lower Third"]
];

const DEFAULT_LAYOUT = {
  scoreboard: { x: 3, y: 3, width: 42, height: 13, opacity: 1, fontSize: 100, bg: "#1769FF", color: "#FFFFFF", visible: true },
  teamAEvents: { x: 3, y: 17, width: 25, height: 9, opacity: 1, fontSize: 100, bg: "#FF263D", color: "#FFFFFF", visible: true },
  teamBEvents: { x: 29, y: 17, width: 25, height: 9, opacity: 1, fontSize: 100, bg: "#1769FF", color: "#FFFFFF", visible: true },
  vsdLogo: { x: 84, y: 3, width: 13, height: 13, opacity: 1, fontSize: 100, bg: "#000000", color: "#FFFFFF", visible: true },
  commentators: { x: 3, y: 82, width: 30, height: 7, opacity: 1, fontSize: 100, bg: "#111827", color: "#FFFFFF", visible: true },
  ticker: { x: 0, y: 94, width: 100, height: 5, opacity: 1, fontSize: 100, bg: "#1769FF", color: "#FFFFFF", visible: true },
  sponsor: { x: 65, y: 82, width: 32, height: 9, opacity: 1, fontSize: 100, bg: "#111827", color: "#FFFFFF", visible: false },
  alert: { x: 30, y: 35, width: 40, height: 15, opacity: 1, fontSize: 100, bg: "#FF263D", color: "#FFFFFF", visible: false },
  stats: { x: 68, y: 17, width: 29, height: 20, opacity: 1, fontSize: 100, bg: "#111827", color: "#FFFFFF", visible: false },
  lowerThird: { x: 3, y: 72, width: 60, height: 8, opacity: 1, fontSize: 100, bg: "#9747FF", color: "#FFFFFF", visible: false }
};

const DEFAULT_STATE = {
  settings: {
    sport: "football",
    tournament: "",
    matchTitle: "",
    venue: "",
    teamA: { name: "TEAM A", score: 0, color: "#1769FF", logo: "" },
    teamB: { name: "TEAM B", score: 0, color: "#FF263D", logo: "" },
    period: "1st Half",
    timer: 0,
    graphicsEnabled: true,
    commentator1: "",
    commentator2: "",
    ticker: "",
    sponsor: "",
    lowerThird: "",
    alert: ""
  },
  layout: DEFAULT_LAYOUT,
  sportData: {},
  events: {}
};

const clone = value => JSON.parse(JSON.stringify(value));

function setStatus(message, good = true) {
  const el = $("connectionStatus");
  if (!el) return;
  el.textContent = message;
  el.style.color = good ? "#00D995" : "#FF263D";
}

function notify(message) {
  setStatus(message, true);
  setTimeout(() => {
    if (currentUser) setStatus("Firebase Connected", true);
  }, 2500);
}

function value(id, fallback = "") {
  return $(id)?.value ?? fallback;
}

function number(id, fallback = 0) {
  const n = Number(value(id, fallback));
  return Number.isFinite(n) ? n : fallback;
}

function write(id, val) {
  if ($(id)) $(id).value = val ?? "";
}

function currentPath(path) {
  return ref(db, `${PATH}/${path}`);
}

async function save(path, data) {
  if (!currentUser) {
    notify("Please login first");
    return;
  }
  await set(currentPath(path), data);
}

async function updatePath(path, data) {
  if (!currentUser) return;
  await update(currentPath(path), data);
}

function defaultData() {
  return clone(DEFAULT_STATE);
}

function activeSettings() {
  return currentData.settings || DEFAULT_STATE.settings;
}

function renderDashboard(data) {
  currentData = data || {};
  const settings = activeSettings();

  write("sportSelect", settings.sport || "football");
  write("tournamentName", settings.tournament);
  write("matchTitle", settings.matchTitle);
  write("venue", settings.venue);

  write("teamAName", settings.teamA?.name || "TEAM A");
  write("teamBName", settings.teamB?.name || "TEAM B");
  write("teamAColor", settings.teamA?.color || "#1769FF");
  write("teamBColor", settings.teamB?.color || "#FF263D");

  write("scoreAValue", settings.teamA?.score || 0);
  write("scoreBValue", settings.teamB?.score || 0);

  write("matchPeriod", settings.period || "");
  write("matchTimer", formatTime(settings.timer || 0));

  write("commentator1", settings.commentator1);
  write("commentator2", settings.commentator2);
  write("tickerText", settings.ticker);
  write("sponsorName", settings.sponsor);
  write("lowerThirdText", settings.lowerThird);
  write("eventAlertText", settings.alert);

  if ($("masterGraphics")) {
    $("masterGraphics").checked = settings.graphicsEnabled !== false;
  }

  timerSeconds = Number(settings.timer || 0);

  renderEvents();
  renderGraphics();
  renderMatchHistory();
  renderAssetHistory();
  updatePreview();
}

function formatTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

async function saveMatchSettings() {
  const previous = activeSettings();

  const settings = {
    ...previous,
    sport: value("sportSelect", "football"),
    tournament: value("tournamentName"),
    matchTitle: value("matchTitle"),
    venue: value("venue"),
    teamA: {
      ...previous.teamA,
      name: value("teamAName", "TEAM A"),
      color: value("teamAColor", "#1769FF")
    },
    teamB: {
      ...previous.teamB,
      name: value("teamBName", "TEAM B"),
      color: value("teamBColor", "#FF263D")
    }
  };

  await save("current/settings", settings);

  if (!currentMatchId) {
    currentMatchId = push(currentPath("matches")).key;
  }

  await save(`matches/${currentMatchId}`, {
    id: currentMatchId,
    title: settings.matchTitle || `${settings.teamA.name} vs ${settings.teamB.name}`,
    sport: settings.sport,
    teamA: settings.teamA.name,
    teamB: settings.teamB.name,
    updatedAt: Date.now(),
    status: "active"
  });

  notify("Match settings saved");
}

async function changeScore(team, amount) {
  const settings = clone(activeSettings());
  const key = team === "A" ? "teamA" : "teamB";

  settings[key].score = Math.max(0, Number(settings[key].score || 0) + amount);

  lastSnapshot = clone(activeSettings());
  await save("current/settings", settings);
}

async function saveTimer() {
  const settings = clone(activeSettings());
  settings.timer = timerSeconds;
  await save("current/settings", settings);
}

function startTimer() {
  if (timerRunning) return;
  timerRunning = true;

  timerInterval = setInterval(() => {
    timerSeconds++;
    write("matchTimer", formatTime(timerSeconds));
    saveTimer().catch(console.error);
  }, 1000);
}

function pauseTimer() {
  timerRunning = false;
  clearInterval(timerInterval);
  saveTimer().catch(console.error);
}

function resetTimer() {
  pauseTimer();
  timerSeconds = 0;
  write("matchTimer", "00:00");
  saveTimer().catch(console.error);
}

async function addEvent() {
  const team = value("eventTeam", "A");
  const type = value("eventType", "Goal");
  const player = value("eventPlayer");
  const minute = value("eventMinute");
  const description = value("eventDescription");

  const event = {
    team,
    type,
    player,
    minute,
    description,
    createdAt: Date.now()
  };

  const eventRef = push(currentPath("events"));
  await set(eventRef, event);

  const settings = clone(activeSettings());

  if (type.toLowerCase().includes("goal") && !type.toLowerCase().includes("own")) {
    const key = team === "B" ? "teamB" : "teamA";
    settings[key].score = Number(settings[key].score || 0) + 1;
    await save("current/settings", settings);
  }

  if (type.toLowerCase().includes("red card")) {
    event.type = "Red Card";
  }

  if (type.toLowerCase().includes("yellow card")) {
    event.type = "Yellow Card";
  }

  await update(eventRef, event);
  notify("Event added");
}

function renderEvents() {
  const container = $("eventHistory");
  if (!container) return;

  const events = currentData.events || {};
  const list = Object.entries(events).sort((a, b) =>
    (b[1].createdAt || 0) - (a[1].createdAt || 0)
  );

  container.innerHTML = "";

  if (!list.length) {
    container.textContent = "No events yet";
    return;
  }

  list.forEach(([id, event]) => {
    const item = document.createElement("div");
    item.className = "history-item";

    const title = document.createElement("strong");
    title.textContent = `${event.type || "Event"} · ${event.team === "B" ? activeSettings().teamB?.name : activeSettings().teamA?.name}`;

    const details = document.createElement("span");
    details.textContent = ` ${event.minute ? event.minute + "' · " : ""}${event.player || ""} ${event.description || ""}`;

    const del = document.createElement("button");
    del.textContent = "Delete";
    del.type = "button";
    del.addEventListener("click", async () => {
      await remove(currentPath(`events/${id}`));
      notify("Event deleted");
    });

    item.append(title, details, del);
    container.appendChild(item);
  });
}

function renderGraphics() {
  const container = $("graphicsList");
  if (!container) return;

  container.innerHTML = "";
  const layout = currentData.layout || DEFAULT_LAYOUT;

  GRAPHICS.forEach(([key, label]) => {
    const item = document.createElement("div");
    item.className = "graphic-item";

    const title = document.createElement("strong");
    title.textContent = label;

    const toggle = document.createElement("input");
    toggle.type = "checkbox";
    toggle.checked = layout[key]?.visible !== false;
    toggle.addEventListener("change", async () => {
      await updatePath(`layout/${key}`, { visible: toggle.checked });
    });

    const edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = "Edit";
    edit.addEventListener("click", () => {
      write("graphicSelect", key);
      loadGraphicEditor(key);
    });

    item.append(title, toggle, edit);
    container.appendChild(item);
  });
}

function loadGraphicEditor(key) {
  const item = (currentData.layout || DEFAULT_LAYOUT)[key] || DEFAULT_LAYOUT[key];
  if (!item) return;

  write("graphicX", item.x);
  write("graphicY", item.y);
  write("graphicWidth", item.width);
  write("graphicHeight", item.height);
  write("graphicOpacity", item.opacity);
  write("graphicFontSize", item.fontSize);
  write("graphicBgColor", item.bg);
  write("graphicTextColor", item.color);
  write("graphicBgHex", item.bg);
  write("graphicTextHex", item.color);
}

async function applyGraphic() {
  const key = value("graphicSelect", "scoreboard");
  const graphic = {
    x: number("graphicX", 3),
    y: number("graphicY", 3),
    width: number("graphicWidth", 30),
    height: number("graphicHeight", 10),
    opacity: number("graphicOpacity", 1),
    fontSize: number("graphicFontSize", 100),
    bg: value("graphicBgHex", value("graphicBgColor", "#1769FF")),
    color: value("graphicTextHex", value("graphicTextColor", "#FFFFFF")),
    visible: (currentData.layout || DEFAULT_LAYOUT)[key]?.visible !== false
  };

  await save(`layout/${key}`, graphic);
  notify("Graphic settings applied");
}

async function resetGraphic() {
  const key = value("graphicSelect", "scoreboard");
  await save(`layout/${key}`, DEFAULT_LAYOUT[key]);
  loadGraphicEditor(key);
  notify("Graphic reset");
}

async function applyAllGraphics() {
  await save("layout", currentData.layout || DEFAULT_LAYOUT);
  notify("All graphics settings saved");
}

async function setMasterGraphics(enabled) {
  const settings = clone(activeSettings());
  settings.graphicsEnabled = enabled;
  await save("current/settings", settings);
}

function updatePreview() {
  const frame = $("overlayPreview");
  if (frame?.contentWindow) {
    frame.contentWindow.postMessage({
      type: "VSD_PREVIEW_REFRESH"
    }, location.origin);
  }
}

function renderMatchHistory() {
  const container = $("matchHistory");
  if (!container) return;

  const matches = currentData.matches || {};
  const list = Object.values(matches).sort((a, b) =>
    (b.updatedAt || 0) - (a.updatedAt || 0)
  );

  container.innerHTML = "";

  if (!list.length) {
    container.textContent = "No saved matches";
    return;
  }

  list.forEach(match => {
    const row = document.createElement("div");
    row.className = "history-item";

    const label = document.createElement("span");
    label.textContent = match.title || `${match.teamA} vs ${match.teamB}`;

    const load = document.createElement("button");
    load.textContent = "Load";
    load.type = "button";
    load.addEventListener("click", async () => {
      currentMatchId = match.id;
      await loadMatch(match.id);
    });

    row.append(label, load);
    container.appendChild(row);
  });
}

async function loadMatch(id) {
  const snapshot = await get(currentPath(`matches/${id}/state`));
  if (!snapshot.exists()) {
    notify("Match state not found");
    return;
  }
  currentMatchId = id;
  await save("current", snapshot.val());
  notify("Match loaded");
}

async function saveBroadcastDetails() {
  const settings = clone(activeSettings());

  settings.commentator1 = value("commentator1");
  settings.commentator2 = value("commentator2");
  settings.ticker = value("tickerText");
  settings.sponsor = value("sponsorName");
  settings.lowerThird = value("lowerThirdText");
  settings.alert = value("eventAlertText");

  await save("current/settings", settings);
  notify("Broadcast details saved");
}

function renderAssetHistory() {
  const container = $("assetHistory");
  if (!container) return;

  const assets = currentData.assets || {};
  container.innerHTML = "";

  Object.entries(assets).forEach(([id, asset]) => {
    const row = document.createElement("div");
    row.className = "history-item";

    const label = document.createElement("span");
    label.textContent = `${asset.category || "Image"} · ${asset.name || "Uploaded image"}`;

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.textContent = "Delete";
    removeButton.disabled = asset.category === "vsd-logo";
    removeButton.addEventListener("click", async () => {
      await deleteAsset(id, asset);
    });

    row.append(label, removeButton);
    container.appendChild(row);
  });
}

async function uploadImage() {
  const file = $("imageUpload")?.files?.[0];
  if (!file) {
    notify("Select an image first");
    return;
  }

  if (!file.type.startsWith("image/")) {
    notify("Only image files are allowed");
    return;
  }

  if (file.size > 3 * 1024 * 1024) {
    notify("Image must be smaller than 3 MB");
    return;
  }

  const category = value("uploadCategory", "graphics");
  const isLogo = category === "vsd-logo";

  const matchFolder = currentMatchId || "general";
  const folder = isLogo
    ? `${PATH}/permanent/vsd-logo`
    : `${PATH}/matches/${matchFolder}/${category}`;

  const safeName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  const path = `${folder}/${safeName}`;
  const fileRef = storageRef(storage, path);

  try {
    const metadata = { contentType: file.type };
    await uploadBytes(fileRef, file, metadata);
    const url = await getDownloadURL(fileRef);

    const assetId = push(currentPath("assets")).key;

    await save(`assets/${assetId}`, {
      name: file.name,
      category,
      url,
      storagePath: path,
      matchId: isLogo ? "permanent" : matchFolder,
      createdAt: Date.now()
    });

    if ($("uploadPreview")) {
      $("uploadPreview").src = url;
      $("uploadPreview").style.display = "block";
    }

    if (isLogo) {
      await save("permanent/vsdLogo", { url, storagePath: path });
    } else if (category === "teamA" || category === "teamB") {
      const settings = clone(activeSettings());
      settings[category === "teamA" ? "teamA" : "teamB"].logo = url;
      await save("current/settings", settings);
    }

    notify("Image uploaded successfully");
  } catch (error) {
    console.error(error);
    notify("Upload failed. Check Firebase Storage setup.");
  }
}

async function deleteAsset(id, asset) {
  if (asset.category === "vsd-logo" || asset.matchId === "permanent") {
    notify("Permanent VSD logo is protected");
    return;
  }

  try {
    if (asset.storagePath) {
      await deleteObject(storageRef(storage, asset.storagePath));
    }
  } catch (error) {
    console.warn("Storage file could not be deleted", error);
  }

  await remove(currentPath(`assets/${id}`));
  notify("Image deleted");
}

async function deleteMatchAssets(matchId) {
  const assets = currentData.assets || {};

  for (const [id, asset] of Object.entries(assets)) {
    if (asset.matchId === matchId && asset.matchId !== "permanent") {
      try {
        if (asset.storagePath) {
          await deleteObject(storageRef(storage, asset.storagePath));
        }
      } catch (error) {
        console.warn("Could not delete asset", error);
      }

      await remove(currentPath(`assets/${id}`));
    }
  }
}

async function resetMatch() {
  if (!confirm("Reset current match? Non-permanent uploaded images will also be deleted.")) return;

  if (currentMatchId) {
    await deleteMatchAssets(currentMatchId);
  }

  await save("current", defaultData());
  await save("events", {});
  timerSeconds = 0;
  currentMatchId = null;
  pauseTimer();
  notify("Match reset");
}

async function deleteCurrentMatch() {
  if (!currentMatchId) {
    notify("No selected match");
    return;
  }

  if (!confirm("Delete this match and its uploaded images?")) return;

  await deleteMatchAssets(currentMatchId);
  await remove(currentPath(`matches/${currentMatchId}`));
  await save("current", defaultData());
  await save("events", {});
  currentMatchId = null;
  notify("Match deleted");
}

async function masterReset() {
  if (!confirm("MASTER RESET: This will clear V2 match data, events, graphics and non-permanent uploaded images. The VSD logo will be kept. Continue?")) return;

  const assets = currentData.assets || {};

  for (const [id, asset] of Object.entries(assets)) {
    if (asset.matchId === "permanent" || asset.category === "vsd-logo") continue;

    try {
      if (asset.storagePath) {
        await deleteObject(storageRef(storage, asset.storagePath));
      }
    } catch (error) {
      console.warn("Could not delete file", error);
    }
  }

  const permanentLogo = currentData.permanent?.vsdLogo || null;

  await save("current", defaultData());
  await save("events", {});
  await save("matches", {});
  await save("assets", permanentLogo ? {
    protectedVsdLogo: {
      name: "VSD Logo",
      category: "vsd-logo",
      url: permanentLogo.url,
      storagePath: permanentLogo.storagePath,
      matchId: "permanent"
    }
  } : {});
  await save("layout", DEFAULT_LAYOUT);

  currentMatchId = null;
  timerSeconds = 0;
  pauseTimer();
  notify("Master reset completed");
}

async function undoLastChange() {
  if (!lastSnapshot) {
    notify("No recent change to undo");
    return;
  }

  await save("current/settings", lastSnapshot);
  lastSnapshot = null;
  notify("Last score change undone");
}

function connectDatabase() {
  if (unsubscribe) unsubscribe();

  unsubscribe = onValue(root, snapshot => {
    currentData = snapshot.val() || {};
    renderDashboard(currentData);
    setStatus("Firebase Connected", true);
  }, error => {
    console.error(error);
    setStatus("Database connection error", false);
  });
}

function showDashboard(loggedIn) {
  const loginPanel = $("loginPanel");
  const dashboard = $("dashboard");

  if (loginPanel) loginPanel.style.display = loggedIn ? "none" : "block";
  if (dashboard) dashboard.style.display = loggedIn ? "block" : "none";
}

async function login() {
  const email = value("loginEmail");
  const password = value("loginPassword");

  if (!email || !password) {
    notify("Enter email and password");
    return;
  }

  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (error) {
    console.error(error);
    notify("Login failed. Check email and password.");
  }
}

async function logout() {
  await signOut(auth);
}

function bind(id, event, callback) {
  $(id)?.addEventListener(event, callback);
}

/* =========================================
   PREVIEW AND GRAPHIC EDITOR
========================================= */

window.addEventListener("message", event => {
  if (event.origin !== location.origin) return;

  const data = event.data;
  if (!data || data.type !== "VSD_GRAPHIC_SELECTED") return;

  if (data.key) {
    write("graphicSelect", data.key);
    loadGraphicEditor(data.key);
  }

  if (data.layout) {
    write("graphicX", data.layout.x);
    write("graphicY", data.layout.y);
    write("graphicWidth", data.layout.width);
    write("graphicHeight", data.layout.height);
  }
});

/* =========================================
   EVENT LISTENERS
========================================= */

bind("loginBtn", "click", login);
bind("logoutBtn", "click", logout);

bind("saveMatchBtn", "click", saveMatchSettings);

bind("scoreAPlus", "click", () => changeScore("A", 1));
bind("scoreAMinus", "click", () => changeScore("A", -1));
bind("scoreBPlus", "click", () => changeScore("B", 1));
bind("scoreBMinus", "click", () => changeScore("B", -1));

bind("timerStartBtn", "click", startTimer);
bind("timerPauseBtn", "click", pauseTimer);
bind("timerResetBtn", "click", resetTimer);

bind("addEventBtn", "click", addEvent);

bind("masterGraphics", "change", event =>
  setMasterGraphics(event.target.checked)
);

bind("applyGraphicBtn", "click", applyGraphic);
bind("resetGraphicBtn", "click", resetGraphic);
bind("applyAllGraphicsBtn", "click", applyAllGraphics);

bind("saveBroadcastBtn", "click", saveBroadcastDetails);

bind("uploadImageBtn", "click", uploadImage);

bind("undoBtn", "click", undoLastChange);
bind("resetMatchBtn", "click", resetMatch);
bind("deleteMatchBtn", "click", deleteCurrentMatch);
bind("masterResetBtn", "click", masterReset);

bind("openOverlayBtn", "click", () =>
  window.open("overlay.html", "_blank")
);
bind("openOverlayBtn2", "click", () =>
  window.open("overlay.html", "_blank")
);

bind("refreshPreviewBtn", "click", updatePreview);
bind("refreshPreviewBtn2", "click", updatePreview);

bind("graphicSelect", "change", () =>
  loadGraphicEditor(value("graphicSelect"))
);

bind("graphicBgColor", "input", event =>
  write("graphicBgHex", event.target.value)
);
bind("graphicTextColor", "input", event =>
  write("graphicTextHex", event.target.value)
);
bind("graphicBgHex", "input", event =>
  write("graphicBgColor", event.target.value)
);
bind("graphicTextHex", "input", event =>
  write("graphicTextColor", event.target.value)
);

bind("imageUpload", "change", event => {
  const file = event.target.files?.[0];
  if (!file || !$("uploadPreview")) return;

  $("uploadPreview").src = URL.createObjectURL(file);
  $("uploadPreview").style.display = "block";
});

/* =========================================
   AUTH INITIALIZATION
========================================= */

onAuthStateChanged(auth, user => {
  currentUser = user;

  if (user) {
    showDashboard(true);
    connectDatabase();
    setStatus("Firebase Connected", true);
  } else {
    showDashboard(false);
    if (unsubscribe) unsubscribe();
    setStatus("Not logged in", false);
  }
});

/* =========================================
   INITIAL PREVIEW
========================================= */

if ($("overlayPreview")) {
  $("overlayPreview").addEventListener("load", updatePreview);
}
