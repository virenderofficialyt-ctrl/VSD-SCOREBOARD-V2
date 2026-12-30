
import {
  getFirebaseApp,
  getBroadcastDatabase,
  getBroadcastRef,
  getFirebaseAuth,
  AUTHORIZED_EMAIL,
  onValue,
  set,
  update,
  get,
  remove,
  push,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "./firebase-config.js";

import {
  getStorage,
  ref as storageRef,
  uploadBytes,
  getDownloadURL,
  deleteObject,
  listAll
} from "https://www.gstatic.com/firebasejs/11.1.0/firebase-storage.js";

const $ = id => document.getElementById(id);

const auth = getFirebaseAuth();
const db = getBroadcastDatabase();
const root = getBroadcastRef();
const storage = getStorage(getFirebaseApp());

const MATCH_PATH = "currentMatch";
const GRAPHICS_PATH = "graphics";
const EVENTS_PATH = "events";
const ASSETS_PATH = "assets";
const HISTORY_PATH = "matchHistory";

let currentUser = null;
let broadcast = {};
let currentMatch = {};
let currentGraphics = {};
let currentEvents = [];
let currentAssets = [];
let selectedFile = null;
let timerInterval = null;
let timerSeconds = 0;
let undoStack = [];
let selectedGraphic = "scoreboard";
let currentMatchId = null;

const DEFAULT_GRAPHICS = {
  scoreboard: {
    visible: true, x: 2, y: 3, width: 650, height: 180,
    opacity: 100, fontSize: 24,
    bgColor: "#102B52", textColor: "#FFFFFF"
  },
  teamAEvents: {
    visible: true, x: 2, y: 20, width: 310, height: 90,
    opacity: 100, fontSize: 18,
    bgColor: "#102B52", textColor: "#FFFFFF"
  },
  teamBEvents: {
    visible: true, x: 18, y: 20, width: 310, height: 90,
    opacity: 100, fontSize: 18,
    bgColor: "#102B52", textColor: "#FFFFFF"
  },
  vsdLogo: {
    visible: true, x: 88, y: 3, width: 160, height: 100,
    opacity: 100, fontSize: 20,
    bgColor: "#000000", textColor: "#FFFFFF"
  },
  commentators: {
    visible: true, x: 2, y: 88, width: 420, height: 55,
    opacity: 100, fontSize: 20,
    bgColor: "#102B52", textColor: "#FFFFFF"
  },
  ticker: {
    visible: true, x: 0, y: 94, width: 1920, height: 55,
    opacity: 100, fontSize: 22,
    bgColor: "#1769FF", textColor: "#FFFFFF"
  },
  sponsor: {
    visible: false, x: 70, y: 75, width: 450, height: 180,
    opacity: 100, fontSize: 20,
    bgColor: "#102B52", textColor: "#FFFFFF"
  },
  alert: {
    visible: false, x: 30, y: 35, width: 760, height: 130,
    opacity: 100, fontSize: 36,
    bgColor: "#FF263D", textColor: "#FFFFFF"
  },
  stats: {
    visible: false, x: 75, y: 35, width: 400, height: 220,
    opacity: 100, fontSize: 20,
    bgColor: "#102B52", textColor: "#FFFFFF"
  },
  lowerThird: {
    visible: false, x: 2, y: 75, width: 650, height: 100,
    opacity: 100, fontSize: 24,
    bgColor: "#1769FF", textColor: "#FFFFFF"
  }
};

const DEFAULT_MATCH = {
  sport: "football",
  tournament: "",
  title: "",
  venue: "",
  teamA: "TEAM A",
  teamB: "TEAM B",
  teamAColor: "#1769FF",
  teamBColor: "#FF263D",
  teamALogo: "",
  teamBLogo: "",
  scoreA: 0,
  scoreB: 0,
  timer: "00:00",
  period: "1st Half",
  sportData: {},
  commentators: ["", ""],
  ticker: "",
  sponsor: "",
  lowerThird: "",
  alert: "",
  graphicsEnabled: true
};

const clone = value => JSON.parse(JSON.stringify(value));

function message(id, text, type = "") {
  const el = $(id);
  if (!el) return;
  el.textContent = text;
  el.className = `message ${type}`;
}

function showStatus(online, text) {
  const el = $("connectionStatus");
  if (!el) return;
  el.textContent = online ? `● ${text}` : `● ${text}`;
  el.className = `status ${online ? "online" : "offline"}`;
}

function safeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function formatTimer(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function saveUndo() {
  undoStack.push(clone(currentMatch));
  if (undoStack.length > 100) undoStack.shift();
}

async function saveMatchField(field, value) {
  saveUndo();
  currentMatch[field] = value;
  await update(root, {
    [`${MATCH_PATH}/${field}`]: value,
    updatedAt: Date.now()
  });
  renderScore();
}

async function saveSportData(field, value) {
  saveUndo();
  currentMatch.sportData ||= {};
  currentMatch.sportData[field] = value;
  await update(root, {
    [`${MATCH_PATH}/sportData/${field}`]: value,
    updatedAt: Date.now()
  });
}

function renderScore() {
  $("scoreAValue").textContent = currentMatch.scoreA ?? 0;
  $("scoreBValue").textContent = currentMatch.scoreB ?? 0;
  $("scoreALabel").textContent = currentMatch.teamA || "TEAM A";
  $("scoreBLabel").textContent = currentMatch.teamB || "TEAM B";
  $("matchTimer").value = currentMatch.timer || "00:00";
  $("matchPeriod").value = currentMatch.period || "";
}

function populateMatchForm() {
  $("sportSelect").value = currentMatch.sport || "football";
  $("tournamentName").value = currentMatch.tournament || "";
  $("matchTitle").value = currentMatch.title || "";
  $("venue").value = currentMatch.venue || "";
  $("teamAName").value = currentMatch.teamA || "";
  $("teamBName").value = currentMatch.teamB || "";
  $("teamAColor").value = currentMatch.teamAColor || "#1769FF";
  $("teamBColor").value = currentMatch.teamBColor || "#FF263D";

  $("commentator1").value = currentMatch.commentators?.[0] || "";
  $("commentator2").value = currentMatch.commentators?.[1] || "";
  $("tickerText").value = currentMatch.ticker || "";
  $("sponsorName").value = currentMatch.sponsor || "";
  $("lowerThirdText").value = currentMatch.lowerThird || "";
  $("eventAlertText").value = currentMatch.alert || "";

  renderScore();
  renderSportControls();
}

async function saveMatchSettings() {
  const values = {
    sport: $("sportSelect").value,
    tournament: $("tournamentName").value.trim(),
    title: $("matchTitle").value.trim(),
    venue: $("venue").value.trim(),
    teamA: $("teamAName").value.trim() || "TEAM A",
    teamB: $("teamBName").value.trim() || "TEAM B",
    teamAColor: $("teamAColor").value,
    teamBColor: $("teamBColor").value
  };

  saveUndo();
  currentMatch = { ...currentMatch, ...values };

  await update(root, {
    [MATCH_PATH]: currentMatch,
    updatedAt: Date.now()
  });

  $("scoreALabel").textContent = values.teamA;
  $("scoreBLabel").textContent = values.teamB;
  renderSportControls();
}

function renderSportControls() {
  const sport = currentMatch.sport || $("sportSelect").value;
  const data = currentMatch.sportData || {};
  const area = $("sportControls");

  const field = (id, label, value = 0, type = "number") => `
    <div>
      <label>${label}</label>
      <input id="${id}" type="${type}" value="${safeText(value)}">
    </div>`;

  const pair = (a, b) => `<div class="two-column">${a}${b}</div>`;

  let html = "";

  if (sport === "football") {
    html = pair(
      field("sportYellowA", "Team A Yellow Cards", data.yellowA || 0),
      field("sportRedA", "Team A Red Cards", data.redA || 0)
    ) + pair(
      field("sportYellowB", "Team B Yellow Cards", data.yellowB || 0),
      field("sportRedB", "Team B Red Cards", data.redB || 0)
    );
  }

  if (sport === "cricket") {
    html = pair(
      field("cricketWickets", "Wickets", data.wickets || 0),
      field("cricketOvers", "Overs", data.overs || "0.0", "text")
    ) + pair(
      field("cricketExtras", "Extras", data.extras || 0),
      field("cricketInnings", "Innings", data.innings || "1st")
    );
  }

  if (sport === "kabaddi") {
    html = pair(
      field("kabaddiRaid", "Raid Timer (seconds)", data.raidTimer || 30),
      field("kabaddiBonus", "Bonus Points", data.bonus || 0)
    ) + pair(
      field("kabaddiTackle", "Tackle Points", data.tackle || 0),
      field("kabaddiAllOut", "All Out Points", data.allOut || 0)
    );
  }

  if (sport === "volleyball") {
    html = pair(
      field("volleySetA", "Team A Sets", data.setA || 0),
      field("volleySetB", "Team B Sets", data.setB || 0)
    ) + pair(
      field("volleyServe", "Serving Team (A/B)", data.serve || "A", "text"),
      field("volleySetNumber", "Set Number", data.setNumber || 1)
    );
  }

  if (sport === "basketball") {
    html = pair(
      field("basketQuarter", "Quarter", data.quarter || 1),
      field("basketShot", "Shot Clock", data.shotClock || 24)
    ) + pair(
      field("basketFoulA", "Team A Fouls", data.foulA || 0),
      field("basketFoulB", "Team B Fouls", data.foulB || 0)
    );
  }

  if (sport === "badminton") {
    html = pair(
      field("badmintonGameA", "Team A Games", data.gameA || 0),
      field("badmintonGameB", "Team B Games", data.gameB || 0)
    ) + pair(
      field("badmintonServe", "Service (A/B)", data.serve || "A", "text"),
      field("badmintonGameNo", "Game Number", data.gameNo || 1)
    );
  }

  if (sport === "hockey") {
    html = pair(
      field("hockeyQuarter", "Quarter", data.quarter || 1),
      field("hockeyPenalty", "Penalty Clock", data.penaltyClock || "00:00", "text")
    );
  }

  if (sport === "esports") {
    html = pair(
      field("esportRound", "Round", data.round || 1),
      field("esportStatus", "Match Status", data.status || "LIVE", "text")
    );
  }

  if (sport === "general" || sport === "custom") {
    html = pair(
      field("customLabelA", "Score Label A", data.labelA || "POINTS", "text"),
      field("customLabelB", "Score Label B", data.labelB || "POINTS", "text")
    );
  }

  area.innerHTML = html || "";

  area.querySelectorAll("input").forEach(input => {
    input.addEventListener("change", () => {
      saveSportControl(input.id, input.value);
    });
  });
}

async function saveSportControl(id, value) {
  const number = Number(value);
  const v = value.trim();
  const map = {
    sportYellowA: ["yellowA", number],
    sportRedA: ["redA", number],
    sportYellowB: ["yellowB", number],
    sportRedB: ["redB", number],
    cricketWickets: ["wickets", number],
    cricketOvers: ["overs", v],
    cricketExtras: ["extras", number],
    cricketInnings: ["innings", v],
    kabaddiRaid: ["raidTimer", number],
    kabaddiBonus: ["bonus", number],
    kabaddiTackle: ["tackle", number],
    kabaddiAllOut: ["allOut", number],
    volleySetA: ["setA", number],
    volleySetB: ["setB", number],
    volleyServe: ["serve", v],
    volleySetNumber: ["setNumber", number],
    basketQuarter: ["quarter", number],
    basketShot: ["shotClock", number],
    basketFoulA: ["foulA", number],
    basketFoulB: ["foulB", number],
    badmintonGameA: ["gameA", number],
    badmintonGameB: ["gameB", number],
    badmintonServe: ["serve", v],
    badmintonGameNo: ["gameNo", number],
    hockeyQuarter: ["quarter", number],
    hockeyPenalty: ["penaltyClock", v],
    esportRound: ["round", number],
    esportStatus: ["status", v],
    customLabelA: ["labelA", v],
    customLabelB: ["labelB", v]
  };

  if (map[id]) await saveSportData(map[id][0], map[id][1]);
}

async function changeScore(team, amount) {
  saveUndo();
  const field = team === "A" ? "scoreA" : "scoreB";
  const next = Math.max(0, Number(currentMatch[field] || 0) + amount);
  currentMatch[field] = next;
  await update(root, {
    [`${MATCH_PATH}/${field}`]: next,
    updatedAt: Date.now()
  });
  renderScore();
}

async function addEvent() {
  const team = $("eventTeam").value;
  const type = $("eventType").value;
  const player = $("eventPlayer").value.trim();
  const minute = $("eventMinute").value.trim();
  const description = $("eventDescription").value.trim();

  const event = {
    team,
    type,
    player,
    minute,
    description,
    createdAt: Date.now()
  };

  const newRef = push(ref(db, `${"vsd_broadcast_v2"}/${EVENTS_PATH}`));
  await set(newRef, event);

  $("eventPlayer").value = "";
  $("eventMinute").value = "";
  $("eventDescription").value = "";
}

function renderEvents() {
  const area = $("eventHistory");
  if (!area) return;

  const ordered = [...currentEvents].sort(
    (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
  );

  area.innerHTML = ordered.map(item => `
    <div class="history-item">
      <span>
        <strong>Team ${safeText(item.team)}</strong> •
        ${safeText(item.type)} •
        ${safeText(item.player || "No player")} •
        ${safeText(item.minute || "")}
      </span>
      <button class="btn danger" data-delete-event="${safeText(item.id)}">Delete</button>
    </div>
  `).join("");

  area.querySelectorAll("[data-delete-event]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!confirm("Delete this event?")) return;
      await remove(ref(db, `vsd_broadcast_v2/${EVENTS_PATH}/${button.dataset.deleteEvent}`));
    });
  });
}

function renderGraphicsList() {
  const area = $("graphicsList");
  if (!area) return;

  area.innerHTML = Object.keys(DEFAULT_GRAPHICS).map(key => {
    const config = currentGraphics[key] || DEFAULT_GRAPHICS[key];
    return `
      <div class="graphic-item">
        <label>${safeText(key)}</label>
        <input type="checkbox" data-graphic-toggle="${key}" ${config.visible ? "checked" : ""}>
      </div>
    `;
  }).join("");

  area.querySelectorAll("[data-graphic-toggle]").forEach(input => {
    input.addEventListener("change", async () => {
      const key = input.dataset.graphicToggle;
      const existing = currentGraphics[key] || clone(DEFAULT_GRAPHICS[key]);
      existing.visible = input.checked;
      await update(root, {
        [`${GRAPHICS_PATH}/${key}/visible`]: input.checked
      });
    });
  });
}

function loadGraphicEditor() {
  selectedGraphic = $("graphicSelect").value;
  const item = currentGraphics[selectedGraphic] ||
    clone(DEFAULT_GRAPHICS[selectedGraphic]);

  $("graphicX").value = item.x;
  $("graphicY").value = item.y;
  $("graphicWidth").value = item.width;
  $("graphicHeight").value = item.height;
  $("graphicOpacity").value = item.opacity;
  $("graphicFontSize").value = item.fontSize;
  $("graphicBgColor").value = item.bgColor;
  $("graphicTextColor").value = item.textColor;
  $("graphicBgHex").value = item.bgColor;
  $("graphicTextHex").value = item.textColor;
}

function editorValues() {
  return {
    x: Number($("graphicX").value),
    y: Number($("graphicY").value),
    width: Number($("graphicWidth").value),
    height: Number($("graphicHeight").value),
    opacity: Number($("graphicOpacity").value),
    fontSize: Number($("graphicFontSize").value),
    bgColor: $("graphicBgColor").value,
    textColor: $("graphicTextColor").value,
    visible: true
  };
}

async function applyGraphic() {
  const values = editorValues();
  currentGraphics[selectedGraphic] = {
    ...(currentGraphics[selectedGraphic] || {}),
    ...values
  };

  await set(
    ref(db, `vsd_broadcast_v2/${GRAPHICS_PATH}/${selectedGraphic}`),
    currentGraphics[selectedGraphic]
  );
  renderGraphicsList();
}

async function resetGraphic() {
  const defaults = clone(DEFAULT_GRAPHICS[selectedGraphic]);
  currentGraphics[selectedGraphic] = defaults;

  await set(
    ref(db, `vsd_broadcast_v2/${GRAPHICS_PATH}/${selectedGraphic}`),
    defaults
  );

  loadGraphicEditor();
  renderGraphicsList();
}

async function applyAllGraphics() {
  const all = {};
  for (const key of Object.keys(DEFAULT_GRAPHICS)) {
    all[key] = currentGraphics[key] || clone(DEFAULT_GRAPHICS[key]);
  }
  await set(ref(db, `vsd_broadcast_v2/${GRAPHICS_PATH}`), all);
}

async function saveBroadcastDetails() {
  const values = {
    commentators: [
      $("commentator1").value.trim(),
      $("commentator2").value.trim()
    ],
    ticker: $("tickerText").value.trim(),
    sponsor: $("sponsorName").value.trim(),
    lowerThird: $("lowerThirdText").value.trim(),
    alert: $("eventAlertText").value.trim()
  };

  currentMatch = { ...currentMatch, ...values };
  await update(root, { [MATCH_PATH]: currentMatch });
}

async function uploadImage() {
  const file = selectedFile || $("imageUpload").files[0];
  if (!file) {
    alert("Please select an image first.");
    return;
  }

  if (!file.type.startsWith("image/")) {
    alert("Only image files are allowed.");
    return;
  }

  const category = $("uploadCategory").value;
  const maxBytes = 3 * 1024 * 1024;

  if (file.size > maxBytes) {
    alert("Image must be 3 MB or smaller.");
    return;
  }

  const permanent = category === "vsd-logo";
  const folder = permanent
    ? "permanent/vsd-logo"
    : `matches/${currentMatchId || "default"}/${category}`;

  const filename = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  const path = `vsd_broadcast_v2/${folder}/${filename}`;
  const fileRef = storageRef(storage, path);

  $("uploadImageBtn").disabled = true;
  $("uploadImageBtn").textContent = "Uploading...";

  try {
    await uploadBytes(fileRef, file, {
      contentType: file.type,
      customMetadata: {
        category,
        permanent: String(permanent)
      }
    });

    const url = await getDownloadURL(fileRef);

    const asset = {
      path,
      url,
      category,
      permanent,
      filename,
      createdAt: Date.now()
    };

    const assetRef = push(ref(db, `vsd_broadcast_v2/${ASSETS_PATH}`));
    await set(assetRef, asset);

    if (category === "vsd-logo") {
      await update(root, {
        "branding/vsdLogo": url,
        "branding/vsdLogoPath": path
      });
    }

    if (category === "team-logos") {
      const team = prompt("Upload for Team A or Team B? Enter A or B", "A");
      if (team && team.toUpperCase() === "A") {
        await update(root, { [`${MATCH_PATH}/teamALogo`]: url });
      } else if (team && team.toUpperCase() === "B") {
        await update(root, { [`${MATCH_PATH}/teamBLogo`]: url });
      }
    }

    alert("Image uploaded successfully.");
    $("imageUpload").value = "";
    $("uploadPreview").innerHTML = "";
    selectedFile = null;
  } catch (error) {
    alert("Upload failed: " + error.message);
  } finally {
    $("uploadImageBtn").disabled = false;
    $("uploadImageBtn").textContent = "Upload Image";
  }
}

function previewSelectedImage() {
  const file = $("imageUpload").files[0];
  selectedFile = file || null;
  const area = $("uploadPreview");
  area.innerHTML = "";

  if (!file) return;

  const image = document.createElement("img");
  image.src = URL.createObjectURL(file);
  image.alt = "Selected image";
  area.appendChild(image);
}

async function deleteAsset(assetId, asset) {
  if (asset.permanent) {
    alert("Permanent VSD logo is protected.");
    return;
  }

  if (!confirm("Delete this uploaded image?")) return;

  try {
    await deleteObject(storageRef(storage, asset.path));
    await remove(ref(db, `vsd_broadcast_v2/${ASSETS_PATH}/${assetId}`));
  } catch (error) {
    alert("Delete failed: " + error.message);
  }
}

function renderAssets() {
  const area = $("assetHistory");
  if (!area) return;

  area.innerHTML = currentAssets.map(item => `
    <div class="history-item">
      <span>${safeText(item.filename || item.category)}
        ${item.permanent ? "🔒 Protected" : ""}
      </span>
      ${item.permanent ? "" : `<button class="btn danger" data-asset="${safeText(item.id)}">Delete</button>`}
    </div>
  `).join("");

  area.querySelectorAll("[data-asset]").forEach(button => {
    const asset = currentAssets.find(item => item.id === button.dataset.asset);
    button.addEventListener("click", () => deleteAsset(button.dataset.asset, asset));
  });
}

async function startTimer() {
  if (timerInterval) return;

  timerInterval = setInterval(async () => {
    timerSeconds++;
    const value = formatTimer(timerSeconds);
    $("matchTimer").value = value;
    currentMatch.timer = value;
    await update(root, {
      [`${MATCH_PATH}/timer`]: value
    });
  }, 1000);
}

function pauseTimer() {
  clearInterval(timerInterval);
  timerInterval = null;
}

function resetTimer() {
  pauseTimer();
  timerSeconds = 0;
  currentMatch.timer = "00:00";
  $("matchTimer").value = "00:00";
  update(root, { [`${MATCH_PATH}/timer`]: "00:00" });
}

async function undoLastChange() {
  if (!undoStack.length) {
    alert("No recent change available to undo.");
    return;
  }

  currentMatch = undoStack.pop();
  await set(ref(db, `vsd_broadcast_v2/${MATCH_PATH}`), currentMatch);
  renderScore();
  populateMatchForm();
}

async function resetMatch() {
  if (!confirm("Reset current match score, timer and events?")) return;

  pauseTimer();
  timerSeconds = 0;
  saveUndo();

  currentMatch = clone(DEFAULT_MATCH);
  currentMatchId = push(ref(db, `vsd_broadcast_v2/${HISTORY_PATH}`)).key;

  await set(ref(db, `vsd_broadcast_v2/${MATCH_PATH}`), currentMatch);
  await remove(ref(db, `vsd_broadcast_v2/${EVENTS_PATH}`));

  populateMatchForm();
  renderEvents();
}

async function deleteCurrentMatch() {
  if (!confirm("Delete current match and its uploaded images?")) return;

  const assets = currentAssets.filter(
    item => !item.permanent && item.path.includes(`matches/${currentMatchId}/`)
  );

  for (const asset of assets) {
    try {
      await deleteObject(storageRef(storage, asset.path));
      await remove(ref(db, `vsd_broadcast_v2/${ASSETS_PATH}/${asset.id}`));
    } catch (error) {
      console.error("Asset deletion failed", error);
    }
  }

  await resetMatch();
}

async function deleteFolderContents(folderPath) {
  const folderRef = storageRef(storage, folderPath);
  const result = await listAll(folderRef);

  for (const item of result.items) {
    if (item.fullPath.includes("/permanent/vsd-logo/")) continue;
    await deleteObject(item);
  }

  for (const folder of result.prefixes) {
    await deleteFolderContents(folder.fullPath);
  }
}

async function masterReset() {
  const first = confirm(
    "MASTER RESET: All V2 broadcast data and non-permanent images will be deleted. VSD logo will be preserved. Continue?"
  );

  if (!first) return;

  const second = prompt('Type RESET to confirm the master reset.');
  if (second !== "RESET") return;

  pauseTimer();

  try {
    const assets = currentAssets.filter(item => !item.permanent);

    for (const asset of assets) {
      try {
        await deleteObject(storageRef(storage, asset.path));
      } catch (error) {
        console.warn("Could not delete asset:", asset.path, error);
      }
    }

    const protectedLogo = currentAssets.find(item => item.permanent);

    await remove(root);

    if (protectedLogo) {
      await set(ref(db, `vsd_broadcast_v2/${ASSETS_PATH}/${push(ref(db, `vsd_broadcast_v2/${ASSETS_PATH}`)).key}`), protectedLogo);
      await update(root, {
        "branding/vsdLogo": protectedLogo.url,
        "branding/vsdLogoPath": protectedLogo.path
      });
    }

    currentMatch = clone(DEFAULT_MATCH);
    currentGraphics = clone(DEFAULT_GRAPHICS);
    currentEvents = [];
    currentAssets = protectedLogo ? [protectedLogo] : [];
    undoStack = [];

    await set(ref(db, `vsd_broadcast_v2/${MATCH_PATH}`), currentMatch);
    await set(ref(db, `vsd_broadcast_v2/${GRAPHICS_PATH}`), currentGraphics);

    populateMatchForm();
    renderEvents();
    renderGraphicsList();
    renderAssets();

    alert("Master Reset completed. VSD logo was preserved.");
  } catch (error) {
    alert("Master reset error: " + error.message);
  }
}

function renderMatchHistory() {
  const area = $("matchHistory");
  if (!area) return;

  const records = Object.entries(broadcast.matchHistory || {});

  area.innerHTML = records.map(([id, item]) => `
    <div class="history-item">
      <span>${safeText(item.title || "Untitled Match")}</span>
      <button class="btn secondary" data-load-match="${safeText(id)}">Load</button>
    </div>
  `).join("");

  area.querySelectorAll("[data-load-match]").forEach(button => {
    button.addEventListener("click", async () => {
      const result = await get(ref(db, `vsd_broadcast_v2/${HISTORY_PATH}/${button.dataset.loadMatch}`));
      if (!result.exists()) return;
      currentMatchId = button.dataset.loadMatch;
      currentMatch = result.val();
      await set(ref(db, `vsd_broadcast_v2/${MATCH_PATH}`), currentMatch);
      populateMatchForm();
    });
  });
}

function listenToFirebase() {
  onValue(root, snapshot => {
    broadcast = snapshot.val() || {};

    currentMatch = broadcast.currentMatch || clone(DEFAULT_MATCH);
    currentGraphics = broadcast.graphics || clone(DEFAULT_GRAPHICS);

    currentEvents = Object.entries(broadcast.events || {}).map(([id, item]) => ({
      id,
      ...item
    }));

    currentAssets = Object.entries(broadcast.assets || {}).map(([id, item]) => ({
      id,
      ...item
    }));

    populateMatchForm();
    renderEvents();
    renderGraphicsList();
    renderAssets();
    renderMatchHistory();

    if ($("masterGraphics")) {
      $("masterGraphics").checked = currentMatch.graphicsEnabled !== false;
    }

    showStatus(true, "Firebase Connected");
  }, error => {
    console.error(error);
    showStatus(false, "Sync Error");
  });
}

function setupPreviewMessages() {
  window.addEventListener("message", async event => {
    if (event.origin !== window.location.origin) return;

    const data = event.data;
    if (!data || data.type !== "VSD_GRAPHIC_MOVED") return;

    const { key, x, y, width, height } = data;
    if (!DEFAULT_GRAPHICS[key]) return;

    currentGraphics[key] = {
      ...(currentGraphics[key] || clone(DEFAULT_GRAPHICS[key])),
      x, y, width, height
    };

    await update(root, {
      [`${GRAPHICS_PATH}/${key}/x`]: x,
      [`${GRAPHICS_PATH}/${key}/y`]: y,
      [`${GRAPHICS_PATH}/${key}/width`]: width,
      [`${GRAPHICS_PATH}/${key}/height`]: height
    });

    if ($("graphicSelect").value === key) loadGraphicEditor();
  });
}

function setupEvents() {
  $("loginForm").addEventListener("submit", async event => {
    event.preventDefault();
    message("loginMessage", "Signing in...");

    try {
      const result = await signInWithEmailAndPassword(
        auth,
        $("loginEmail").value.trim(),
        $("loginPassword").value
      );

      if (result.user.email !== AUTHORIZED_EMAIL) {
        await signOut(auth);
        throw new Error("This email is not authorized.");
      }

      message("loginMessage", "Login successful.", "success");
    } catch (error) {
      message("loginMessage", error.message, "error");
    }
  });

  $("logoutBtn").addEventListener("click", () => signOut(auth));

  $("saveMatchBtn").addEventListener("click", saveMatchSettings);
  $("sportSelect").addEventListener("change", async () => {
    currentMatch.sport = $("sportSelect").value;
    currentMatch.sportData = {};
    await update(root, {
      [`${MATCH_PATH}/sport`]: currentMatch.sport,
      [`${MATCH_PATH}/sportData`]: {}
    });
    renderSportControls();
  });

  $("scoreAPlus").addEventListener("click", () => changeScore("A", 1));
  $("scoreAMinus").addEventListener("click", () => changeScore("A", -1));
  $("scoreBPlus").addEventListener("click", () => changeScore("B", 1));
  $("scoreBMinus").addEventListener("click", () => changeScore("B", -1));

  $("addEventBtn").addEventListener("click", addEvent);

  $("graphicSelect").addEventListener("change", loadGraphicEditor);
  $("applyGraphicBtn").addEventListener("click", applyGraphic);
  $("resetGraphicBtn").addEventListener("click", resetGraphic);
  $("applyAllGraphicsBtn").addEventListener("click", applyAllGraphics);

  $("graphicBgColor").addEventListener("input", () => {
    $("graphicBgHex").value = $("graphicBgColor").value;
  });

  $("graphicTextColor").addEventListener("input", () => {
    $("graphicTextHex").value = $("graphicTextColor").value;
  });

  $("graphicBgHex").addEventListener("change", () => {
    if (/^#[0-9a-f]{6}$/i.test($("graphicBgHex").value)) {
      $("graphicBgColor").value = $("graphicBgHex").value;
    }
  });

  $("graphicTextHex").addEventListener("change", () => {
    if (/^#[0-9a-f]{6}$/i.test($("graphicTextHex").value)) {
      $("graphicTextColor").value = $("graphicTextHex").value;
    }
  });

  $("masterGraphics").addEventListener("change", async () => {
    currentMatch.graphicsEnabled = $("masterGraphics").checked;
    await update(root, {
      [`${MATCH_PATH}/graphicsEnabled`]: currentMatch.graphicsEnabled
    });
  });

  $("saveBroadcastBtn").addEventListener("click", saveBroadcastDetails);

  $("imageUpload").addEventListener("change", previewSelectedImage);
  $("uploadImageBtn").addEventListener("click", uploadImage);

  $("timerStartBtn").addEventListener("click", startTimer);
  $("timerPauseBtn").addEventListener("click", pauseTimer);
  $("timerResetBtn").addEventListener("click", resetTimer);

  $("undoBtn").addEventListener("click", undoLastChange);
  $("resetMatchBtn").addEventListener("click", resetMatch);
  $("deleteMatchBtn").addEventListener("click", deleteCurrentMatch);
  $("masterResetBtn").addEventListener("click", masterReset);

  const openOverlay = () => window.open("overlay.html", "_blank");
  const refreshPreview = () => {
    $("overlayPreview").src = "overlay.html?preview=1&t=" + Date.now();
  };

  $("openOverlayBtn").addEventListener("click", openOverlay);
  $("openOverlayBtn2").addEventListener("click", openOverlay);
  $("refreshPreviewBtn").addEventListener("click", refreshPreview);
  $("refreshPreviewBtn2").addEventListener("click", refreshPreview);
}

function setupAuth() {
  onAuthStateChanged(auth, user => {
    currentUser = user;

    const authorized = user && user.email === AUTHORIZED_EMAIL;

    $("loginPanel").classList.toggle("hidden", !!authorized);
    $("dashboard").classList.toggle("hidden", !authorized);
    $("logoutBtn").classList.toggle("hidden", !authorized);

    if (authorized) {
      listenToFirebase();
      loadGraphicEditor();
      setupPreviewMessages();
      showStatus(true, "Connecting...");
    } else {
      showStatus(false, "Disconnected");
    }
  });
}

async function initialize() {
  if (!document.getElementById("loginForm")) return;

  try {
    setupEvents();
    setupAuth();
  } catch (error) {
    console.error("VSD initialization error:", error);
    showStatus(false, "Initialization Error");
  }
}

initialize();
