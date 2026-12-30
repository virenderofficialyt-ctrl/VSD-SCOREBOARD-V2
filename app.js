
import {
  getFirebaseAuth,
  getBroadcastDatabase,
  getBroadcastRef,
  onValue,
  set,
  update,
  get,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  AUTHORIZED_EMAIL
} from "./firebase-config.js";

/* =========================================
   VSD ENTERTAINMENTS SCOREBOARD V2
   Independent application engine
========================================= */

const $ = id => document.getElementById(id);

const CACHE_KEY = "vsd_scoreboard_v2_cache";
const APP_VERSION = "2.0.0";

const SPORTS = {
  football: "Football",
  cricket: "Cricket",
  kabaddi: "Kabaddi",
  volleyball: "Volleyball",
  basketball: "Basketball",
  badminton: "Badminton",
  hockey: "Hockey",
  esports: "Esports / Gaming",
  general: "General Event",
  tabletennis: "Table Tennis",
  tennis: "Tennis",
  athletics: "Athletics / Race",
  custom: "Custom Scoreboard"
};

const GRAPHICS = [
  "scoreboard",
  "commentators",
  "watermark",
  "cornerLogo",
  "eventBanner",
  "lineupStats",
  "sponsorAd",
  "lowerThird",
  "ticker",
  "nextMatch"
];

const DEFAULT_GRAPHICS = Object.fromEntries(
  GRAPHICS.map(name => [
    name,
    {
      enabled: true,
      opacity: 100,
      scale: 100,
      x: 50,
      y: 50,
      bgColor: "#101827",
      textColor: "#ffffff",
      transparentBg: true
    }
  ])
);

function createMatchData(sport, name = "") {
  return {
    id: crypto.randomUUID(),
    name: name || SPORTS[sport] + " Match",
    sport,
    status: "upcoming",
    tournament: "",
    venue: "",
    date: new Date().toISOString(),
    teamA: {
      name: "TEAM A",
      shortName: "A",
      score: 0,
      color: "#1685ff",
      players: []
    },
    teamB: {
      name: "TEAM B",
      shortName: "B",
      score: 0,
      color: "#ff414f",
      players: []
    },
    timer: {
      seconds: 0,
      running: false,
      startedAt: null,
      period: "First Half"
    },
    details: {
      runs: 0,
      wickets: 0,
      overs: 0,
      extras: 0,
      foulsA: 0,
      foulsB: 0,
      cornersA: 0,
      cornersB: 0,
      yellowA: 0,
      yellowB: 0,
      redA: 0,
      redB: 0,
      sets: 0,
      round: 1,
      innings: 1,
      battingTeam: "A",
      striker: "",
      nonStriker: "",
      bowler: "",
      event: "",
      result: ""
    },
    events: [],
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
}

function createInitialState() {
  return {
    version: APP_VERSION,
    activeMatchId: null,
    matches: [],
    masterGraphicsOn: true,
    graphics: structuredClone(DEFAULT_GRAPHICS),
    branding: {
      brandName: "VSD ENTERTAINMENTS",
      showBrand: true,
      commentator1: "",
      commentator2: "",
      youtubeIcon: true,
      watermarkText: "VSD ENTERTAINMENTS"
    },
    announcements: {
      sponsorName: "",
      sponsorImage: "",
      sponsorActive: false,
      lowerThirdText: "",
      lowerThirdActive: false,
      tickerText: "",
      tickerActive: false,
      customMessage: "",
      customMessageActive: false,
      nextMatchText: "",
      nextMatchActive: false,
      eventBanner: "",
      eventBannerActive: false
    },
    overlay: {
      layout: {},
      updatedAt: null
    },
    history: [],
    meta: {
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
  };
}

let state = createInitialState();
let auth = null;
let db = null;
let currentUser = null;
let firebaseReady = false;
let remoteUnsubscribe = null;
let saveQueue = Promise.resolve();
let rendering = false;
let timerInterval = null;

const undoStacks = new Map();
const redoStacks = new Map();

/* =========================================
   GENERAL HELPERS
========================================= */

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function activeMatch() {
  return state.matches.find(
    match => match.id === state.activeMatchId
  ) || null;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function formatTime(seconds) {
  const safe = Math.max(0, Number(seconds) || 0);
  const minutes = Math.floor(safe / 60);
  const secs = safe % 60;

  return (
    String(minutes).padStart(2, "0") +
    ":" +
    String(secs).padStart(2, "0")
  );
}

function showToast(message, type = "success") {
  const container = $("toastContainer");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = "toast-message";
  toast.textContent = message;
  toast.style.cssText = `
    padding:14px 18px;
    border-radius:9px;
    background:${type === "error" ? "#76283b" : "#164d42"};
    color:white;
    border:1px solid ${type === "error" ? "#ff536e" : "#19d995"};
    font-size:12px;
    box-shadow:0 8px 25px #0008;
  `;

  container.appendChild(toast);

  setTimeout(() => toast.remove(), 3500);
}

function setConnection(connected, message) {
  const text = $("connectionText");
  const status = $("connectionStatus");

  if (text) text.textContent = message;

  if (status) {
    const dot = status.querySelector(".status-dot");
    if (dot) {
      dot.style.background = connected ? "#19d995" : "#ff475f";
    }
  }

  const dbStatus = $("databaseStatus");
  if (dbStatus) {
    dbStatus.textContent = connected ? "Connected" : "Offline";
  }
}

function updateTimestamp() {
  state.meta.updatedAt = Date.now();

  const element = $("lastUpdateTime");
  if (element) {
    element.textContent = new Date().toLocaleTimeString();
  }
}

/* =========================================
   LOCAL STORAGE
========================================= */

function loadLocalState() {
  try {
    const saved = localStorage.getItem(CACHE_KEY);
    if (!saved) return false;

    const parsed = JSON.parse(saved);

    if (parsed.version !== APP_VERSION) return false;

    state = {
      ...createInitialState(),
      ...parsed
    };

    return true;
  } catch (error) {
    console.error("Local cache error:", error);
    return false;
  }
}

function saveLocalState() {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(state));
  } catch (error) {
    console.error("Local save error:", error);
    showToast("Local storage is full. Export a backup.", "error");
  }
}

/* =========================================
   FIREBASE SAVE AND SYNC
========================================= */

function saveRemoteState() {
  if (!firebaseReady || !currentUser) return Promise.resolve();

  const snapshot = clone(state);

  saveQueue = saveQueue
    .then(() => set(getBroadcastRef(), snapshot))
    .catch(error => {
      console.error("Firebase save error:", error);
      setConnection(false, "Sync error");
      showToast("Cloud save failed. Check Firebase permissions.", "error");
    });

  return saveQueue;
}

async function saveState(message = "Changes saved") {
  updateTimestamp();
  saveLocalState();
  renderDashboard();
  renderMatchSelectors();

  await saveRemoteState();

  if (firebaseReady) {
    showToast(message);
  }
}

function startFirebaseSync() {
  if (remoteUnsubscribe) remoteUnsubscribe();

  const rootRef = getBroadcastRef();

  remoteUnsubscribe = onValue(
    rootRef,
    snapshot => {
      const remote = snapshot.val();

      if (remote && remote.version === APP_VERSION) {
        state = {
          ...createInitialState(),
          ...remote
        };

        saveLocalState();
        renderAll();
      } else if (!remote) {
        set(rootRef, state).catch(error => {
          console.error(error);
          showToast("Unable to initialize V2 database.", "error");
        });
      }

      firebaseReady = true;
      setConnection(true, "Cloud connected");
      renderAll();
    },
    error => {
      console.error("Firebase subscription error:", error);
      setConnection(false, "Sync unavailable");
    }
  );
}

/* =========================================
   AUTHENTICATION
========================================= */

function showScreen(screen) {
  $("appLoading")?.classList.add("hidden");
  $("loginScreen")?.classList.add("hidden");
  $("mainApp")?.classList.add("hidden");

  $(screen)?.classList.remove("hidden");
}

async function handleLogin(event) {
  event.preventDefault();

  const email = $("loginEmail").value.trim().toLowerCase();
  const password = $("loginPassword").value;
  const button = $("loginButton");

  $("loginError").textContent = "";

  if (email !== AUTHORIZED_EMAIL.toLowerCase()) {
    $("loginError").textContent = "This account is not authorized.";
    return;
  }

  button.disabled = true;
  button.textContent = "SIGNING IN...";

  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (error) {
    $("loginError").textContent = error.message;
  } finally {
    button.disabled = false;
    button.textContent = "SIGN IN";
  }
}

async function handleLogout() {
  if (!confirm("Sign out of VSD Scoreboard V2?")) return;

  try {
    if (remoteUnsubscribe) remoteUnsubscribe();
    await signOut(auth);
  } catch (error) {
    showToast(error.message, "error");
  }
}

function initializeAuth() {
  auth = getFirebaseAuth();
  db = getBroadcastDatabase();

  onAuthStateChanged(auth, user => {
    if (user) {
      if (user.email?.toLowerCase() !== AUTHORIZED_EMAIL.toLowerCase()) {
        signOut(auth);
        showScreen("loginScreen");
        return;
      }

      currentUser = user;
      showScreen("mainApp");
      startFirebaseSync();
    } else {
      currentUser = null;
      firebaseReady = false;

      if (remoteUnsubscribe) {
        remoteUnsubscribe();
        remoteUnsubscribe = null;
      }

      showScreen("loginScreen");
    }
  });
}

/* =========================================
   NAVIGATION
========================================= */

const PAGE_TITLES = {
  dashboard: ["Dashboard", "Broadcast control center"],
  liveControl: ["Live Control", "Manage your live match"],
  matchManagement: ["Match Management", "Manage independent match records"],
  sportsModes: ["Sports Modes", "Select a sport"],
  overlayDesigner: ["Overlay Designer", "Customize broadcast graphics"],
  graphicsManager: ["Graphics Manager", "Manage graphics layers"],
  sponsorManager: ["Sponsor Manager", "Manage advertisements"],
  matchHistory: ["Match History", "Review match activity"],
  backupRestore: ["Backup & Restore", "Protect your V2 data"],
  whatsNew: ["What's New", "V2 updates and improvements"]
};

function navigateTo(page) {
  if (!PAGE_TITLES[page]) return;

  document.querySelectorAll(".page-section").forEach(section => {
    section.classList.remove("active");
  });

  document.querySelectorAll(".nav-item").forEach(button => {
    button.classList.toggle("active", button.dataset.page === page);
  });

  $("page-" + page)?.classList.add("active");

  $("pageTitle").textContent = PAGE_TITLES[page][0];
  $("pageSubtitle").textContent = PAGE_TITLES[page][1];

  $("sidebar")?.classList.remove("open");

  if (page === "liveControl") renderLiveControl();
  if (page === "matchManagement") renderMatchList();
  if (page === "graphicsManager") renderGraphicsManager();
  if (page === "sponsorManager") renderSponsorManager();
  if (page === "matchHistory") renderMatchHistory();
}

/* =========================================
   MATCH MANAGEMENT
========================================= */

function createMatch(sport = "football") {
  const name = prompt(
    "Enter match name:",
    SPORTS[sport] + " Match"
  );

  if (name === null) return;

  const match = createMatchData(sport, name.trim());

  state.matches.push(match);
  state.activeMatchId = match.id;

  saveUndoSnapshot(match.id);
  saveState("New match created");

  navigateTo("liveControl");
}

function duplicateMatch(id) {
  const original = state.matches.find(item => item.id === id);
  if (!original) return;

  const copy = clone(original);

  copy.id = crypto.randomUUID();
  copy.name += " - Copy";
  copy.status = "upcoming";
  copy.createdAt = Date.now();
  copy.updatedAt = Date.now();
  copy.timer.running = false;
  copy.timer.startedAt = null;

  state.matches.push(copy);
  state.activeMatchId = copy.id;

  saveState("Match duplicated");
  renderMatchList();
}

function deleteMatch(id) {
  const match = state.matches.find(item => item.id === id);
  if (!match) return;

  if (!confirm(`Delete "${match.name}" from V2?`)) return;

  stopMatchTimer(id);

  state.matches = state.matches.filter(item => item.id !== id);

  if (state.activeMatchId === id) {
    state.activeMatchId = state.matches[0]?.id || null;
  }

  undoStacks.delete(id);
  redoStacks.delete(id);

  saveState("Match deleted");
  renderAll();
}

function selectMatch(id) {
  if (!state.matches.some(match => match.id === id)) return;

  const previous = activeMatch();
  if (previous) stopMatchTimer(previous.id);

  state.activeMatchId = id;

  saveState("Active match changed");
  renderLiveControl();
}

function updateMatchName(id, name) {
  const match = state.matches.find(item => item.id === id);
  if (!match) return;

  match.name = name;
  match.updatedAt = Date.now();

  saveState();
}

function setMatchStatus(id, status) {
  const match = state.matches.find(item => item.id === id);
  if (!match) return;

  match.status = status;
  match.updatedAt = Date.now();

  saveState("Match status updated");
}

/* =========================================
   UNDO / REDO
========================================= */

function saveUndoSnapshot(id) {
  const match = state.matches.find(item => item.id === id);
  if (!match) return;

  if (!undoStacks.has(id)) undoStacks.set(id, []);

  const stack = undoStacks.get(id);
  stack.push(clone(match));

  redoStacks.set(id, []);

  state.history.push({
    id: crypto.randomUUID(),
    matchId: id,
    matchName: match.name,
    action: "Match updated",
    timestamp: Date.now()
  });
}

function undoMatch(id) {
  const stack = undoStacks.get(id);
  if (!stack?.length) {
    showToast("No previous action available.", "error");
    return;
  }

  const matchIndex = state.matches.findIndex(item => item.id === id);
  if (matchIndex < 0) return;

  if (!redoStacks.has(id)) redoStacks.set(id, []);

  redoStacks.get(id).push(clone(state.matches[matchIndex]));

  state.matches[matchIndex] = stack.pop();

  saveState("Undo completed");
  renderLiveControl();
}

function redoMatch(id) {
  const stack = redoStacks.get(id);
  if (!stack?.length) {
    showToast("No redo action available.", "error");
    return;
  }

  const matchIndex = state.matches.findIndex(item => item.id === id);
  if (matchIndex < 0) return;

  if (!undoStacks.has(id)) undoStacks.set(id, []);

  undoStacks.get(id).push(clone(state.matches[matchIndex]));

  state.matches[matchIndex] = stack.pop();

  saveState("Redo completed");
  renderLiveControl();
}

/* =========================================
   MATCH SCORING
========================================= */

function mutateMatch(id, callback, message = "Score updated") {
  const match = state.matches.find(item => item.id === id);
  if (!match) return;

  saveUndoSnapshot(id);

  callback(match);

  match.updatedAt = Date.now();

  saveState(message);
  renderLiveControl();
}

function changeScore(id, team, amount) {
  mutateMatch(id, match => {
    const key = team === "A" ? "teamA" : "teamB";
    match[key].score = Math.max(0, Number(match[key].score) + amount);
  });
}

function addMatchEvent(id, type, detail = "") {
  mutateMatch(id, match => {
    match.events.push({
      id: crypto.randomUUID(),
      type,
      detail,
      timestamp: Date.now()
    });
  }, "Match event recorded");
}

function setMatchField(id, field, value) {
  mutateMatch(id, match => {
    const parts = field.split(".");
    let target = match;

    for (let i = 0; i < parts.length - 1; i++) {
      target = target[parts[i]];
    }

    const last = parts[parts.length - 1];

    if (typeof target[last] === "number") {
      target[last] = Number(value) || 0;
    } else {
      target[last] = value;
    }
  });
}

/* =========================================
   MATCH TIMER
========================================= */

function getTimerSeconds(match) {
  if (!match.timer.running || !match.timer.startedAt) {
    return match.timer.seconds;
  }

  const elapsed = Math.floor(
    (Date.now() - match.timer.startedAt) / 1000
  );

  return match.timer.seconds + elapsed;
}

function startMatchTimer(id) {
  const match = state.matches.find(item => item.id === id);
  if (!match || match.timer.running) return;

  match.timer.running = true;
  match.timer.startedAt = Date.now();

  saveState("Timer started");
  renderLiveControl();
}

function pauseMatchTimer(id) {
  const match = state.matches.find(item => item.id === id);
  if (!match || !match.timer.running) return;

  match.timer.seconds = getTimerSeconds(match);
  match.timer.running = false;
  match.timer.startedAt = null;

  saveState("Timer paused");
  renderLiveControl();
}

function resetMatchTimer(id) {
  const match = state.matches.find(item => item.id === id);
  if (!match) return;

  if (!confirm("Reset this match timer?")) return;

  saveUndoSnapshot(id);

  match.timer.seconds = 0;
  match.timer.running = false;
  match.timer.startedAt = null;

  saveState("Timer reset");
  renderLiveControl();
}

function stopMatchTimer(id) {
  const match = state.matches.find(item => item.id === id);
  if (!match) return;

  if (match.timer.running) {
    match.timer.seconds = getTimerSeconds(match);
    match.timer.running = false;
    match.timer.startedAt = null;
  }
}

function startTimerDisplay() {
  if (timerInterval) clearInterval(timerInterval);

  timerInterval = setInterval(() => {
    const match = activeMatch();
    if (!match) return;

    const display = $("liveTimer");
    if (display) {
      display.textContent = formatTime(getTimerSeconds(match));
    }
  }, 500);
}

/* =========================================
   LIVE CONTROL RENDER
========================================= */

function renderMatchSelectors() {
  const select = $("activeMatchSelect");
  if (!select) return;

  const current = state.activeMatchId;

  select.innerHTML = `
    <option value="">Select a match</option>
    ${state.matches.map(match => `
      <option value="${escapeHTML(match.id)}"
        ${match.id === current ? "selected" : ""}>
        ${escapeHTML(match.name)} (${escapeHTML(SPORTS[match.sport])})
      </option>
    `).join("")}
  `;
}

function renderLiveControl() {
  renderMatchSelectors();

  const container = $("liveControlContent");
  if (!container) return;

  const match = activeMatch();

  if (!match) {
    container.innerHTML = `
      <div class="empty-state panel">
        <div class="empty-icon">◉</div>
        <h3>Select a Match</h3>
        <p>Create or select a match to begin live control.</p>
      </div>
    `;
    return;
  }

  const timer = formatTime(getTimerSeconds(match));

  container.innerHTML = `
    <div class="panel">

      <div class="panel-header">
        <div>
          <h3>${escapeHTML(match.name)}</h3>
          <p>${escapeHTML(SPORTS[match.sport])} · ${escapeHTML(match.status)}</p>
        </div>

        <select id="matchStatusControl">
          <option value="upcoming" ${match.status === "upcoming" ? "selected" : ""}>Upcoming</option>
          <option value="live" ${match.status === "live" ? "selected" : ""}>Live</option>
          <option value="completed" ${match.status === "completed" ? "selected" : ""}>Completed</option>
        </select>
      </div>

      <div class="score-control-grid">

        ${renderTeamControl(match, "A")}
        <div class="score-center">
          <span class="stat-label">MATCH SCORE</span>
          <strong>${match.teamA.score} : ${match.teamB.score}</strong>
          <span id="liveTimer">${timer}</span>
        </div>
        ${renderTeamControl(match, "B")}

      </div>

      <div class="timer-controls">
        <button class="btn btn-primary" data-action="timer-start">START</button>
        <button class="btn btn-secondary" data-action="timer-pause">PAUSE</button>
        <button class="btn btn-danger" data-action="timer-reset">RESET TIMER</button>
      </div>

      <div class="panel-header" style="margin-top:25px">
        <div>
          <h3>Match Information</h3>
          <p>Additional match details</p>
        </div>
      </div>

      <div class="toolbar">
        <input id="tournamentInput" placeholder="Tournament name"
          value="${escapeHTML(match.tournament)}">
        <input id="venueInput" placeholder="Venue"
          value="${escapeHTML(match.venue)}">
      </div>

      ${renderSportControls(match)}

      <div class="panel-header" style="margin-top:25px">
        <div>
          <h3>Match Actions</h3>
          <p>Manage changes to this match</p>
        </div>
      </div>

      <div class="toolbar-actions">
        <button class="btn btn-secondary" data-action="undo">UNDO</button>
        <button class="btn btn-secondary" data-action="redo">REDO</button>
        <button class="btn btn-secondary" data-action="duplicate">DUPLICATE</button>
        <button class="btn btn-danger" data-action="reset-match">MASTER RESET</button>
      </div>

      <div class="panel-header" style="margin-top:25px">
        <div>
          <h3>Recent Match Events</h3>
          <p>Recorded events for this match</p>
        </div>
      </div>

      <div class="match-events">
        ${match.events.slice(-15).reverse().map(event => `
          <div class="system-info-item">
            <strong>${escapeHTML(event.type)}</strong>
            <span>${escapeHTML(event.detail)}</span>
            <span>${new Date(event.timestamp).toLocaleString()}</span>
          </div>
        `).join("") || "<p class='muted-text'>No events recorded.</p>"}
      </div>

    </div>
  `;

  bindLiveControls(match);
}

function renderTeamControl(match, team) {
  const data = team === "A" ? match.teamA : match.teamB;

  return `
    <div class="team-control">
      <label>TEAM ${team}</label>

      <input
        id="team${team}Name"
        value="${escapeHTML(data.name)}"
        placeholder="Team name"
      >

      <input
        id="team${team}Short"
        value="${escapeHTML(data.shortName)}"
        placeholder="Short name"
      >

      <input
        type="color"
        id="team${team}Color"
        value="${escapeHTML(data.color)}"
      >

      <div class="score-buttons">
        <button class="btn btn-danger" data-action="score-minus-${team}">−1</button>
        <strong>${data.score}</strong>
        <button class="btn btn-primary" data-action="score-plus-${team}">+1</button>
      </div>
    </div>
  `;
}

function renderSportControls(match) {
  const d = match.details;

  if (match.sport === "football" || match.sport === "hockey") {
    return `
      <div class="panel-header" style="margin-top:25px">
        <div>
          <h3>Match Statistics</h3>
          <p>Cards, fouls and corners</p>
        </div>
      </div>

      <div class="sports-grid">
        ${sportCounter("Fouls Team A", d.foulsA, "foulsA")}
        ${sportCounter("Fouls Team B", d.foulsB, "foulsB")}
        ${sportCounter("Corners Team A", d.cornersA, "cornersA")}
        ${sportCounter("Corners Team B", d.cornersB, "cornersB")}
        ${sportCounter("Yellow Cards A", d.yellowA, "yellowA")}
        ${sportCounter("Yellow Cards B", d.yellowB, "yellowB")}
        ${sportCounter("Red Cards A", d.redA, "redA")}
        ${sportCounter("Red Cards B", d.redB, "redB")}
      </div>

      <input id="periodInput" value="${escapeHTML(match.timer.period)}"
        placeholder="Match period">
    `;
  }

  if (match.sport === "cricket") {
    return `
      <div class="panel-header" style="margin-top:25px">
        <div>
          <h3>Cricket Score Details</h3>
          <p>Innings and batting information</p>
        </div>
      </div>

      <div class="sports-grid">
        ${sportCounter("Runs", d.runs, "runs")}
        ${sportCounter("Wickets", d.wickets, "wickets")}
        ${sportCounter("Overs", d.overs, "overs")}
        ${sportCounter("Extras", d.extras, "extras")}
        ${sportCounter("Innings", d.innings, "innings")}
      </div>

      <div class="toolbar">
        <input id="strikerInput" placeholder="Striker" value="${escapeHTML(d.striker)}">
        <input id="nonStrikerInput" placeholder="Non-striker" value="${escapeHTML(d.nonStriker)}">
        <input id="bowlerInput" placeholder="Bowler" value="${escapeHTML(d.bowler)}">
      </div>
    `;
  }

  return `
    <div class="panel-header" style="margin-top:25px">
      <div>
        <h3>${escapeHTML(SPORTS[match.sport])} Controls</h3>
        <p>Update the score and match details</p>
      </div>
    </div>

    <div class="sports-grid">
      ${sportCounter("Round / Set", d.round, "round")}
      ${sportCounter("Sets", d.sets, "sets")}
    </div>

    <input id="sportEventInput" placeholder="Event or match information"
      value="${escapeHTML(d.event)}">
  `;
}

function sportCounter(label, value, field) {
  return `
    <div class="stat-card">
      <span class="stat-label">${escapeHTML(label)}</span>
      <strong>${Number(value) || 0}</strong>
      <div class="score-buttons">
        <button class="btn btn-secondary" data-counter="${field}" data-change="-1">−</button>
        <button class="btn btn-primary" data-counter="${field}" data-change="1">+</button>
      </div>
    </div>
  `;
}

function bindLiveControls(match) {
  $("matchStatusControl")?.addEventListener("change", event => {
    setMatchStatus(match.id, event.target.value);
  });

  $("tournamentInput")?.addEventListener("change", event => {
    match.tournament = event.target.value;
    saveState();
  });

  $("venueInput")?.addEventListener("change", event => {
    match.venue = event.target.value;
    saveState();
  });

  for (const team of ["A", "B"]) {
    $("team" + team + "Name")?.addEventListener("change", event => {
      match["team" + team].name = event.target.value;
      saveState();
    });

    $("team" + team + "Short")?.addEventListener("change", event => {
      match["team" + team].shortName = event.target.value;
      saveState();
    });

    $("team" + team + "Color")?.addEventListener("change", event => {
      match["team" + team].color = event.target.value;
      saveState();
    });
  }

  $("periodInput")?.addEventListener("change", event => {
    match.timer.period = event.target.value;
    saveState();
  });

  for (const id of ["strikerInput", "nonStrikerInput", "bowlerInput"]) {
    $(id)?.addEventListener("change", event => {
      const field = {
        strikerInput: "striker",
        nonStrikerInput: "nonStriker",
        bowlerInput: "bowler"
      }[id];

      match.details[field] = event.target.value;
      saveState();
    });
  }

  $("sportEventInput")?.addEventListener("change", event => {
    match.details.event = event.target.value;
    saveState();
  });
}

/* =========================================
   DASHBOARD
========================================= */

function renderDashboard() {
  $("totalMatches").textContent = state.matches.length;

  $("liveMatches").textContent = state.matches.filter(
    match => match.status === "live"
  ).length;

  $("totalSports").textContent = Object.keys(SPORTS).length;

  $("graphicsStatus").textContent =
    state.masterGraphicsOn ? "ON" : "OFF";

  $("activeMatchName").textContent =
    activeMatch()?.name || "No match selected";

  $("lastUpdateTime").textContent =
    new Date(state.meta.updatedAt).toLocaleTimeString();

  const list = $("recentMatchesList");

  if (list) {
    const recent = [...state.matches]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 5);

    list.innerHTML = recent.length
      ? recent.map(match => `
          <div class="system-info-item">
            <strong>${escapeHTML(match.name)}</strong>
            <span>${escapeHTML(SPORTS[match.sport])} · ${escapeHTML(match.status)}</span>
            <button class="btn btn-secondary btn-small"
              data-open-match="${escapeHTML(match.id)}">
              OPEN MATCH
            </button>
          </div>
        `).join("")
      : `
        <div class="empty-state">
          <div class="empty-icon">⚽</div>
          <h3>No Matches Created</h3>
          <p>Create your first match to start using V2.</p>
        </div>
      `;
  }
}

/* =========================================
   MATCH LIST
========================================= */

function renderMatchList() {
  const container = $("matchList");
  if (!container) return;

  const search = ($("matchSearch")?.value || "").toLowerCase();
  const status = $("matchFilter")?.value || "all";
  const sport = $("sportFilter")?.value || "all";

  const matches = state.matches.filter(match => {
    const text = [
      match.name,
      match.teamA.name,
      match.teamB.name,
      match.tournament
    ].join(" ").toLowerCase();

    return (
      text.includes(search) &&
      (status === "all" || match.status === status) &&
      (sport === "all" || match.sport === sport)
    );
  });

  container.innerHTML = matches.length
    ? matches.map(match => `
        <div class="system-info-item">
          <strong>${escapeHTML(match.name)}</strong>
          <span>${escapeHTML(SPORTS[match.sport])}</span>
          <span>${escapeHTML(match.teamA.name)} ${match.teamA.score}
            : ${match.teamB.score} ${escapeHTML(match.teamB.name)}</span>
          <span>Status: ${escapeHTML(match.status)}</span>

          <div class="toolbar-actions">
            <button class="btn btn-primary btn-small" data-open-match="${escapeHTML(match.id)}">OPEN</button>
            <button class="btn btn-secondary btn-small" data-duplicate-match="${escapeHTML(match.id)}">DUPLICATE</button>
            <button class="btn btn-danger btn-small" data-delete-match="${escapeHTML(match.id)}">DELETE</button>
          </div>
        </div>
      `).join("")
    : `<div class="empty-state"><h3>No matching records</h3></div>`;
}

function populateSportFilter() {
  const select = $("sportFilter");
  if (!select) return;

  select.innerHTML = `
    <option value="all">All Sports</option>
    ${Object.entries(SPORTS).map(([key, name]) =>
      `<option value="${key}">${escapeHTML(name)}</option>`
    ).join("")}
  `;
}

/* =========================================
   GRAPHICS MANAGER
========================================= */

function renderGraphicsManager() {
  const container = $("graphicsLayers");
  if (!container) return;

  $("masterGraphicsToggle").checked = state.masterGraphicsOn;
  $("masterGraphicsLabel").textContent =
    state.masterGraphicsOn ? "ON" : "OFF";

  container.innerHTML = GRAPHICS.map(name => {
    const graphic = state.graphics[name];

    return `
      <div class="panel">
        <div class="panel-header">
          <h3>${escapeHTML(name)}</h3>
          <label class="switch">
            <input type="checkbox" data-graphic="${name}"
              ${graphic.enabled ? "checked" : ""}>
            <span class="switch-slider"></span>
          </label>
        </div>

        <label>Opacity</label>
        <input type="range" min="0" max="100"
          value="${graphic.opacity}"
          data-graphic-value="${name}" data-field="opacity">

        <label>Scale</label>
        <input type="range" min="50" max="200"
          value="${graphic.scale}"
          data-graphic-value="${name}" data-field="scale">

        <label>Text Color</label>
        <input type="color" value="${graphic.textColor}"
          data-graphic-value="${name}" data-field="textColor">

        <label>Background Color</label>
        <input type="color" value="${graphic.bgColor}"
          data-graphic-value="${name}" data-field="bgColor">

        <label>Horizontal Position</label>
        <input type="range" min="0" max="100" value="${graphic.x}"
          data-graphic-value="${name}" data-field="x">

        <label>Vertical Position</label>
        <input type="range" min="0" max="100" value="${graphic.y}"
          data-graphic-value="${name}" data-field="y">

        <label>
          <input type="checkbox" data-transparent="${name}"
            ${graphic.transparentBg ? "checked" : ""}>
          Transparent Background
        </label>
      </div>
    `;
  }).join("");
}

function updateGraphic(name, field, value) {
  if (!state.graphics[name]) return;

  state.graphics[name][field] = value;
  saveLocalState();
  saveRemoteState();
}

/* =========================================
   SPONSOR MANAGER
========================================= */

function renderSponsorManager() {
  const container = $("sponsorManagerContent");
  if (!container) return;

  const ad = state.announcements;

  container.innerHTML = `
    <h3>Sponsor Details</h3>

    <label>Sponsor Name</label>
    <input id="sponsorNameInput" value="${escapeHTML(ad.sponsorName)}">

    <label>Sponsor Image URL</label>
    <input id="sponsorImageInput" value="${escapeHTML(ad.sponsorImage)}">

    <label>
      <input type="checkbox" id="sponsorActiveInput"
        ${ad.sponsorActive ? "checked" : ""}>
      Sponsor Advertisement Active
    </label>

    <hr style="margin:20px 0;border-color:#263650">

    <h3>Lower Third</h3>
    <input id="lowerThirdInput" value="${escapeHTML(ad.lowerThirdText)}"
      placeholder="Lower third text">

    <label>
      <input type="checkbox" id="lowerThirdActiveInput"
        ${ad.lowerThirdActive ? "checked" : ""}>
      Show Lower Third
    </label>

    <hr style="margin:20px 0;border-color:#263650">

    <h3>Scrolling Ticker</h3>
    <input id="tickerInput" value="${escapeHTML(ad.tickerText)}"
      placeholder="Ticker message">

    <label>
      <input type="checkbox" id="tickerActiveInput"
        ${ad.tickerActive ? "checked" : ""}>
      Show Ticker
    </label>

    <hr style="margin:20px 0;border-color:#263650">

    <h3>Next Match</h3>
    <input id="nextMatchInput" value="${escapeHTML(ad.nextMatchText)}"
      placeholder="Next match announcement">

    <label>
      <input type="checkbox" id="nextMatchActiveInput"
        ${ad.nextMatchActive ? "checked" : ""}>
      Show Next Match
    </label>

    <hr style="margin:20px 0;border-color:#263650">

    <h3>Custom Announcement</h3>
    <input id="customMessageInput" value="${escapeHTML(ad.customMessage)}"
      placeholder="Custom message">

    <label>
      <input type="checkbox" id="customMessageActiveInput"
        ${ad.customMessageActive ? "checked" : ""}>
      Show Custom Message
    </label>

    <button class="btn btn-primary" id="saveSponsorSettings">
      SAVE ADVERTISEMENT SETTINGS
    </button>
  `;

  $("saveSponsorSettings")?.addEventListener("click", () => {
    ad.sponsorName = $("sponsorNameInput").value;
    ad.sponsorImage = $("sponsorImageInput").value;
    ad.sponsorActive = $("sponsorActiveInput").checked;

    ad.lowerThirdText = $("lowerThirdInput").value;
    ad.lowerThirdActive = $("lowerThirdActiveInput").checked;

    ad.tickerText = $("tickerInput").value;
    ad.tickerActive = $("tickerActiveInput").checked;

    ad.nextMatchText = $("nextMatchInput").value;
    ad.nextMatchActive = $("nextMatchActiveInput").checked;

    ad.customMessage = $("customMessageInput").value;
    ad.customMessageActive = $("customMessageActiveInput").checked;

    saveState("Sponsor settings saved");
  });
}

/* =========================================
   MATCH HISTORY
========================================= */

function renderMatchHistory() {
  const container = $("matchHistoryContent");
  if (!container) return;

  const history = [...state.history].reverse();

  container.innerHTML = history.length
    ? history.map(item => `
        <div class="system-info-item">
          <strong>${escapeHTML(item.action)}</strong>
          <span>${escapeHTML(item.matchName)}</span>
          <span>${new Date(item.timestamp).toLocaleString()}</span>
        </div>
      `).join("")
    : `<div class="empty-state"><h3>No activity yet</h3></div>`;
}

/* =========================================
   OVERLAY DESIGNER
========================================= */

function renderOverlayDesigner() {
  const controls = $("overlayDesignerControls");
  if (!controls) return;

  controls.innerHTML = `
    <h3>Overlay Branding</h3>

    <label>Brand Name</label>
    <input id="brandNameInput" value="${escapeHTML(state.branding.brandName)}">

    <label>Commentator 1</label>
    <input id="commentator1Input" value="${escapeHTML(state.branding.commentator1)}">

    <label>Commentator 2</label>
    <input id="commentator2Input" value="${escapeHTML(state.branding.commentator2)}">

    <label>Watermark Text</label>
    <input id="watermarkInput" value="${escapeHTML(state.branding.watermarkText)}">

    <label>
      <input type="checkbox" id="showBrandInput"
        ${state.branding.showBrand ? "checked" : ""}>
      Show Brand
    </label>

    <label>
      <input type="checkbox" id="youtubeIconInput"
        ${state.branding.youtubeIcon ? "checked" : ""}>
      Show YouTube Icon
    </label>

    <button class="btn btn-primary" id="saveBrandingButton">
      SAVE BRANDING
    </button>
  `;

  $("saveBrandingButton")?.addEventListener("click", () => {
    state.branding.brandName = $("brandNameInput").value;
    state.branding.commentator1 = $("commentator1Input").value;
    state.branding.commentator2 = $("commentator2Input").value;
    state.branding.watermarkText = $("watermarkInput").value;
    state.branding.showBrand = $("showBrandInput").checked;
    state.branding.youtubeIcon = $("youtubeIconInput").checked;

    saveState("Branding saved");
  });
}

/* =========================================
   BACKUP AND RESTORE
========================================= */

function exportBackup() {
  const backup = {
    application: "VSD SCOREBOARD V2",
    version: APP_VERSION,
    exportedAt: new Date().toISOString(),
    data: state
  };

  const blob = new Blob(
    [JSON.stringify(backup, null, 2)],
    { type: "application/json" }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `VSD-SCOREBOARD-V2-BACKUP-${Date.now()}.json`;

  link.click();
  URL.revokeObjectURL(url);

  showToast("Backup downloaded");
}

async function restoreBackup() {
  const file = $("restoreBackupFile")?.files?.[0];
  if (!file) {
    showToast("Select a backup JSON file first.", "error");
    return;
  }

  if (!confirm("Restore backup? Current V2 data will be replaced.")) return;

  try {
    const backup = JSON.parse(await file.text());

    if (
      backup.application !== "VSD SCOREBOARD V2" ||
      !backup.data ||
      backup.version !== APP_VERSION
    ) {
      throw new Error("Invalid or incompatible V2 backup.");
    }

    state = {
      ...createInitialState(),
      ...backup.data
    };

    await saveState("V2 backup restored");
    renderAll();
  } catch (error) {
    showToast(error.message, "error");
  }
}

async function resetV2Data() {
  if (!confirm("This will delete all V2 data. Continue?")) return;
  if (!confirm("Final confirmation: reset V2 only?")) return;

  state = createInitialState();

  undoStacks.clear();
  redoStacks.clear();

  await saveState("V2 data reset");
  renderAll();
}

/* =========================================
   MASTER RESET
========================================= */

function resetActiveMatch() {
  const match = activeMatch();
  if (!match) return;

  if (!confirm(
    "Reset the selected match only? Other matches and global settings will remain unchanged."
  )) return;

  const fresh = createMatchData(match.sport, match.name);

  fresh.tournament = match.tournament;
  fresh.venue = match.venue;

  const index = state.matches.findIndex(item => item.id === match.id);

  saveUndoSnapshot(match.id);
  state.matches[index] = fresh;

  saveState("Selected match reset");
  renderLiveControl();
}

/* =========================================
   GLOBAL EVENT HANDLERS
========================================= */

document.addEventListener("click", event => {
  const pageButton = event.target.closest("[data-page]");

  if (pageButton) {
    navigateTo(pageButton.dataset.page);
    return;
  }

  const createButton = event.target.closest('[data-action="create-match"]');

  if (createButton) {
    createMatch("football");
    return;
  }

  const openMatch = event.target.closest("[data-open-match]");

  if (openMatch) {
    selectMatch(openMatch.dataset.openMatch);
    navigateTo("liveControl");
    return;
  }

  const duplicate = event.target.closest("[data-duplicate-match]");

  if (duplicate) {
    duplicateMatch(duplicate.dataset.duplicateMatch);
    return;
  }

  const deleteButton = event.target.closest("[data-delete-match]");

  if (deleteButton) {
    deleteMatch(deleteButton.dataset.deleteMatch);
    return;
  }

  const sportCard = event.target.closest("[data-sport]");

  if (sportCard) {
    createMatch(sportCard.dataset.sport);
    return;
  }

  const actionButton = event.target.closest("[data-action]");
  if (!actionButton) return;

  const match = activeMatch();
  if (!match) return;

  const action = actionButton.dataset.action;

  if (action === "timer-start") startMatchTimer(match.id);
  if (action === "timer-pause") pauseMatchTimer(match.id);
  if (action === "timer-reset") resetMatchTimer(match.id);
  if (action === "undo") undoMatch(match.id);
  if (action === "redo") redoMatch(match.id);
  if (action === "duplicate") duplicateMatch(match.id);
  if (action === "reset-match") resetActiveMatch();

  if (action === "score-plus-A") changeScore(match.id, "A", 1);
  if (action === "score-minus-A") changeScore(match.id, "A", -1);
  if (action === "score-plus-B") changeScore(match.id, "B", 1);
  if (action === "score-minus-B") changeScore(match.id, "B", -1);

  const counter = actionButton.dataset.counter;

  if (counter) {
    const amount = Number(actionButton.dataset.change);

    mutateMatch(match.id, current => {
      current.details[counter] = Math.max(
        0,
        (Number(current.details[counter]) || 0) + amount
      );
    });
  }
});

document.addEventListener("change", event => {
  const graphicToggle = event.target.closest("[data-graphic]");

  if (graphicToggle) {
    updateGraphic(
      graphicToggle.dataset.graphic,
      "enabled",
      graphicToggle.checked
    );
  }

  const graphicValue = event.target.closest("[data-graphic-value]");

  if (graphicValue) {
    const value = graphicValue.type === "range"
      ? Number(graphicValue.value)
      : graphicValue.value;

    updateGraphic(
      graphicValue.dataset.graphicValue,
      graphicValue.dataset.field,
      value
    );
  }

  const transparency = event.target.closest("[data-transparent]");

  if (transparency) {
    updateGraphic(
      transparency.dataset.transparent,
      "transparentBg",
      transparency.checked
    );
  }
});

/* =========================================
   INITIALIZATION
========================================= */

function renderAll() {
  if (rendering) return;

  rendering = true;

  try {
    renderDashboard();
    renderMatchSelectors();
    renderMatchList();
    renderLiveControl();
    renderGraphicsManager();
    renderSponsorManager();
    renderMatchHistory();
    renderOverlayDesigner();
    populateSportFilter();
  } finally {
    rendering = false;
  }
}

function initializeUI() {
  $("loginForm")?.addEventListener("submit", handleLogin);
  $("logoutButton")?.addEventListener("click", handleLogout);

  $("sidebarToggle")?.addEventListener("click", () => {
    $("sidebar")?.classList.toggle("open");
  });

  $("activeMatchSelect")?.addEventListener("change", event => {
    if (event.target.value) selectMatch(event.target.value);
  });

  $("matchSearch")?.addEventListener("input", renderMatchList);
  $("matchFilter")?.addEventListener("change", renderMatchList);
  $("sportFilter")?.addEventListener("change", renderMatchList);

  $("masterGraphicsToggle")?.addEventListener("change", async event => {
    state.masterGraphicsOn = event.target.checked;

    $("masterGraphicsLabel").textContent =
      state.masterGraphicsOn ? "ON" : "OFF";

    await saveState("Master graphics updated");
  });

  $("exportBackupButton")?.addEventListener("click", exportBackup);
  $("restoreBackupButton")?.addEventListener("click", restoreBackup);
  $("resetV2DataButton")?.addEventListener("click", resetV2Data);

  $("saveOverlayLayout")?.addEventListener("click", () => {
    state.overlay.updatedAt = Date.now();
    saveState("Overlay layout saved");
  });

  $("resetOverlayLayout")?.addEventListener("click", () => {
    if (!confirm("Reset saved overlay layout?")) return;

    state.overlay.layout = {};
    saveState("Overlay layout reset");
  });

  startTimerDisplay();
}

function initializeApplication() {
  loadLocalState();
  initializeUI();
  populateSportFilter();
  renderAll();

  try {
    initializeAuth();
  } catch (error) {
    console.error("Application initialization failed:", error);
    showScreen("loginScreen");
    setConnection(false, "Firebase initialization failed");
    showToast("Check Firebase configuration.", "error");
  }
}

initializeApplication();
