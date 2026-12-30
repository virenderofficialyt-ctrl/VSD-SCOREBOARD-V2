
import {
  getFirebaseAuth,
  getBroadcastRef,
  onValue,
  set,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  AUTHORIZED_EMAIL
} from "./firebase-config.js";

/* =========================================
   VSD SCOREBOARD V2 - SIMPLE ONE PAGE
========================================= */

const $ = id => document.getElementById(id);

const CACHE_KEY = "vsd_scoreboard_v2_simple_cache";

let auth;
let currentUser = null;
let state = null;
let firebaseReady = false;
let unsubscribe = null;
let saveQueue = Promise.resolve();
let timerInterval = null;
let previousState = null;

/* =========================================
   DEFAULT DATA
========================================= */

const GRAPHICS = [
  "scoreboard",
  "commentators",
  "watermark",
  "eventBanner",
  "lineupStats",
  "sponsorAd",
  "lowerThird",
  "ticker",
  "nextMatch"
];

function createDefaultGraphics() {
  const result = {};

  GRAPHICS.forEach(name => {
    result[name] = {
      enabled: true,
      opacity: 100,
      scale: 100,
      x: 50,
      y: 50,
      bgColor: "#101827",
      textColor: "#ffffff",
      transparentBg: true
    };
  });

  return result;
}

function createMatch() {
  return {
    id: "vsd-match-" + Date.now(),
    name: "Live Football Match",
    sport: "football",
    status: "live",
    tournament: "",
    venue: "",
    referee: "",
    date: new Date().toISOString(),

    teamA: {
      name: "TEAM A",
      shortName: "A",
      score: 0,
      color: "#1685ff",
      logo: "",
      players: []
    },

    teamB: {
      name: "TEAM B",
      shortName: "B",
      score: 0,
      color: "#ff414f",
      logo: "",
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
  const match = createMatch();

  return {
    version: "2.0.0",
    activeMatchId: match.id,
    matches: [match],

    masterGraphicsOn: true,
    graphics: createDefaultGraphics(),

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

/* =========================================
   HELPERS
========================================= */

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function activeMatch() {
  return state?.matches?.find(
    match => match.id === state.activeMatchId
  ) || null;
}

function showStatus(message, connected = null) {
  const status = $("connectionStatus");

  if (status) {
    status.textContent = message;

    status.style.color =
      connected === true ? "#19d995" :
      connected === false ? "#ff536e" :
      "";
  }

  const save = $("saveStatus");

  if (save) {
    save.textContent = message;
  }
}

function saveLocal() {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(state));
  } catch (error) {
    console.warn("Local cache unavailable:", error);
  }
}

function getTimerSeconds(match) {
  if (!match) return 0;

  let seconds = Number(match.timer.seconds || 0);

  if (match.timer.running && match.timer.startedAt) {
    seconds += Math.floor(
      (Date.now() - match.timer.startedAt) / 1000
    );
  }

  return seconds;
}

function formatTime(seconds) {
  seconds = Math.max(0, Number(seconds) || 0);

  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;

  return (
    String(minutes).padStart(2, "0") +
    ":" +
    String(remaining).padStart(2, "0")
  );
}

function rememberPreviousState() {
  if (state) {
    previousState = clone(state);
  }
}

/* =========================================
   FIREBASE SAVE
========================================= */

async function saveState(message = "Changes saved") {
  if (!state) return;

  state.meta.updatedAt = Date.now();

  const match = activeMatch();

  if (match) {
    match.updatedAt = Date.now();
  }

  saveLocal();
  renderPage();

  if (!firebaseReady || !currentUser) {
    showStatus("Saved locally. Cloud not connected.", false);
    return;
  }

  const snapshot = clone(state);

  saveQueue = saveQueue.then(async () => {
    await set(getBroadcastRef(), snapshot);
  });

  try {
    await saveQueue;
    showStatus(message + " ✓", true);
  } catch (error) {
    console.error("Firebase save error:", error);
    showStatus("Cloud save failed", false);
  }
}

/* =========================================
   FIREBASE LIVE SYNC
========================================= */

function startFirebaseSync() {
  if (unsubscribe) unsubscribe();

  showStatus("Connecting to cloud...");

  unsubscribe = onValue(
    getBroadcastRef(),

    async snapshot => {
      const remote = snapshot.val();

      if (remote && remote.version === "2.0.0") {
        state = {
          ...createInitialState(),
          ...remote
        };

        if (!Array.isArray(state.matches)) {
          state.matches = [];
        }

        if (!state.matches.length) {
          const match = createMatch();
          state.matches.push(match);
          state.activeMatchId = match.id;
          await set(getBroadcastRef(), state);
        }

        if (!activeMatch()) {
          state.activeMatchId = state.matches[0].id;
        }

        saveLocal();
        renderPage();

      } else if (!remote) {
        state = createInitialState();
        await set(getBroadcastRef(), state);
        saveLocal();
        renderPage();

      } else {
        showStatus("Database version mismatch", false);
        return;
      }

      firebaseReady = true;
      showStatus("Cloud connected ✓", true);
    },

    error => {
      console.error("Firebase sync error:", error);
      firebaseReady = false;
      showStatus("Sync unavailable", false);
    }
  );
}

/* =========================================
   LOGIN
========================================= */

function showScreen(screenId) {
  $("loginScreen")?.classList.add("hidden");
  $("mainApp")?.classList.add("hidden");
  $("appLoading")?.classList.add("hidden");

  $(screenId)?.classList.remove("hidden");
}

async function login(event) {
  event.preventDefault();

  const email = $("loginEmail")?.value.trim().toLowerCase();
  const password = $("loginPassword")?.value;

  const errorBox = $("loginError");
  const button = event.target.querySelector(
    'button[type="submit"]'
  );

  if (errorBox) errorBox.textContent = "";

  if (email !== AUTHORIZED_EMAIL.toLowerCase()) {
    if (errorBox) {
      errorBox.textContent = "This account is not authorized.";
    }
    return;
  }

  if (button) {
    button.disabled = true;
    button.textContent = "SIGNING IN...";
  }

  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (error) {
    if (errorBox) errorBox.textContent = error.message;
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "SIGN IN";
    }
  }
}

async function logout() {
  if (!confirm("Are you sure you want to sign out?")) return;

  try {
    if (unsubscribe) unsubscribe();
    await signOut(auth);
  } catch (error) {
    alert(error.message);
  }
}

function initializeAuthentication() {
  auth = getFirebaseAuth();

  onAuthStateChanged(auth, user => {
    if (user) {
      if (
        user.email?.toLowerCase() !==
        AUTHORIZED_EMAIL.toLowerCase()
      ) {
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

      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }

      showScreen("loginScreen");
      showStatus("Not connected", false);
    }
  });
}

/* =========================================
   MATCH DETAILS
========================================= */

function updateMatchDetails() {
  const match = activeMatch();
  if (!match) return;

  const fields = {
    tournamentName: value => match.tournament = value,
    matchName: value => match.name = value,
    teamAName: value => match.teamA.name = value,
    teamBName: value => match.teamB.name = value,
    sportType: value => match.sport = value,
    matchPeriod: value => match.timer.period = value,
    venueName: value => match.venue = value,
    refereeName: value => match.referee = value,
    teamALogo: value => match.teamA.logo = value,
    teamBLogo: value => match.teamB.logo = value
  };

  Object.entries(fields).forEach(([id, setter]) => {
    const element = $(id);
    if (element) setter(element.value.trim());
  });

  saveState();
}

/* =========================================
   SCORE CONTROLS
========================================= */

function changeScore(team, amount) {
  const match = activeMatch();
  if (!match) return;

  rememberPreviousState();

  const key = team === "A" ? "teamA" : "teamB";

  match[key].score = Math.max(
    0,
    Number(match[key].score || 0) + amount
  );

  saveState("Score updated");
}

function changeCard(team, type) {
  const match = activeMatch();
  if (!match) return;

  rememberPreviousState();

  const key = type + team;
  match.details[key] = Math.max(
    0,
    Number(match.details[key] || 0) + 1
  );

  saveState(type === "yellow" ? "Yellow card added" : "Red card added");
}

/* =========================================
   TIMER
========================================= */

function startTimer() {
  const match = activeMatch();
  if (!match || match.timer.running) return;

  rememberPreviousState();

  match.timer.running = true;
  match.timer.startedAt = Date.now();

  saveState("Timer started");
}

function pauseTimer() {
  const match = activeMatch();
  if (!match || !match.timer.running) return;

  rememberPreviousState();

  match.timer.seconds = getTimerSeconds(match);
  match.timer.running = false;
  match.timer.startedAt = null;

  saveState("Timer paused");
}

function resetTimer() {
  const match = activeMatch();
  if (!match) return;

  rememberPreviousState();

  match.timer.seconds = 0;
  match.timer.running = false;
  match.timer.startedAt = null;

  saveState("Timer reset");
}

function updateTimerDisplay() {
  const match = activeMatch();
  if (!match) return;

  const display = $("timerDisplay");

  if (display) {
    display.textContent = formatTime(getTimerSeconds(match));
  }
}

/* =========================================
   RESET AND UNDO
========================================= */

function resetMatch() {
  const match = activeMatch();
  if (!match) return;

  if (!confirm("Reset the current match score, cards and timer?")) {
    return;
  }

  rememberPreviousState();

  match.teamA.score = 0;
  match.teamB.score = 0;

  match.details.yellowA = 0;
  match.details.yellowB = 0;
  match.details.redA = 0;
  match.details.redB = 0;
  match.details.foulsA = 0;
  match.details.foulsB = 0;
  match.details.cornersA = 0;
  match.details.cornersB = 0;

  match.timer.seconds = 0;
  match.timer.running = false;
  match.timer.startedAt = null;

  match.events = [];

  saveState("Match reset");
}

function undoLastAction() {
  if (!previousState) {
    alert("No previous action available.");
    return;
  }

  state = clone(previousState);
  previousState = null;

  saveState("Last action undone");
}

async function masterReset() {
  if (!confirm("WARNING: Reset ALL V2 scoreboard data?")) return;

  if (!confirm("Final confirmation: V2 data will be replaced.")) {
    return;
  }

  state = createInitialState();
  previousState = null;

  await saveState("V2 scoreboard reset");
}

/* =========================================
   GRAPHICS AND BRANDING
========================================= */

function updateMasterGraphics() {
  const control = $("masterGraphics");
  if (!control) return;

  state.masterGraphicsOn = control.checked;
  saveState("Master graphics updated");
}

function updateBranding() {
  const brand = state.branding;

  brand.brandName = "VSD ENTERTAINMENTS";
  brand.commentator1 = $("commentatorA")?.value.trim() || "";
  brand.commentator2 = $("commentatorB")?.value.trim() || "";

  saveState("Commentators updated");
}

/* =========================================
   ANNOUNCEMENTS AND SPONSOR
========================================= */

function updateAnnouncements() {
  const ad = state.announcements;

  ad.sponsorName = $("sponsorName")?.value.trim() || "";
  ad.sponsorImage = $("sponsorLogo")?.value.trim() || "";
  ad.tickerText = $("tickerText")?.value.trim() || "";

  saveState("Graphics details updated");
}

/* =========================================
   BACKUP
========================================= */

function exportBackup() {
  const backup = {
    application: "VSD SCOREBOARD V2",
    version: "2.0.0",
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
  link.download = "VSD-SCOREBOARD-V2-BACKUP.json";
  link.click();

  URL.revokeObjectURL(url);
}

/* =========================================
   PAGE RENDER
========================================= */

function renderPage() {
  if (!state) return;

  const match = activeMatch();

  if (!match) return;

  const setValue = (id, value) => {
    const element = $(id);
    if (element && document.activeElement !== element) {
      element.value = value ?? "";
    }
  };

  setValue("tournamentName", match.tournament);
  setValue("matchName", match.name);
  setValue("teamAName", match.teamA.name);
  setValue("teamBName", match.teamB.name);
  setValue("sportType", match.sport);
  setValue("matchPeriod", match.timer.period);
  setValue("venueName", match.venue);
  setValue("refereeName", match.referee);
  setValue("teamALogo", match.teamA.logo);
  setValue("teamBLogo", match.teamB.logo);

  setValue("commentatorA", state.branding.commentator1);
  setValue("commentatorB", state.branding.commentator2);

  setValue("sponsorName", state.announcements.sponsorName);
  setValue("sponsorLogo", state.announcements.sponsorImage);
  setValue("tickerText", state.announcements.tickerText);

  const scoreA = $("scoreA");
  const scoreB = $("scoreB");

  if (scoreA) scoreA.textContent = match.teamA.score;
  if (scoreB) scoreB.textContent = match.teamB.score;

  const master = $("masterGraphics");

  if (master) {
    master.checked = state.masterGraphicsOn !== false;
  }

  updateTimerDisplay();
}

/* =========================================
   BUTTONS AND INPUTS
========================================= */

function bindControls() {
  $("loginForm")?.addEventListener("submit", login);
  $("logoutButton")?.addEventListener("click", logout);

  $("addA")?.addEventListener("click", () => changeScore("A", 1));
  $("minusA")?.addEventListener("click", () => changeScore("A", -1));

  $("addB")?.addEventListener("click", () => changeScore("B", 1));
  $("minusB")?.addEventListener("click", () => changeScore("B", -1));

  $("timerStart")?.addEventListener("click", startTimer);
  $("timerPause")?.addEventListener("click", pauseTimer);
  $("timerReset")?.addEventListener("click", resetTimer);

  $("yellowCardA")?.addEventListener("click", () => changeCard("A", "yellow"));
  $("redCardA")?.addEventListener("click", () => changeCard("A", "red"));

  $("yellowCardB")?.addEventListener("click", () => changeCard("B", "yellow"));
  $("redCardB")?.addEventListener("click", () => changeCard("B", "red"));

  $("undoButton")?.addEventListener("click", undoLastAction);
  $("resetMatchButton")?.addEventListener("click", resetMatch);
  $("masterReset")?.addEventListener("click", masterReset);

  $("masterGraphics")?.addEventListener("change", updateMasterGraphics);

  $("exportBackup")?.addEventListener("click", exportBackup);

  $("openOverlayButton")?.addEventListener("click", () => {
    const url = new URL("overlay.html", window.location.href);
    window.open(url.href, "_blank");
  });

  $("copyOverlayButton")?.addEventListener("click", async () => {
    const url = new URL("overlay.html", window.location.href).href;

    try {
      await navigator.clipboard.writeText(url);
      showStatus("Overlay URL copied ✓", true);
    } catch {
      prompt("Copy your overlay URL:", url);
    }
  });

  const detailFields = [
    "tournamentName",
    "matchName",
    "teamAName",
    "teamBName",
    "sportType",
    "matchPeriod",
    "venueName",
    "refereeName",
    "teamALogo",
    "teamBLogo"
  ];

  detailFields.forEach(id => {
    $(id)?.addEventListener("change", updateMatchDetails);
  });

  ["commentatorA", "commentatorB"].forEach(id => {
    $(id)?.addEventListener("change", updateBranding);
  });

  ["sponsorName", "sponsorLogo", "tickerText"].forEach(id => {
    $(id)?.addEventListener("change", updateAnnouncements);
  });
}

/* =========================================
   START APPLICATION
========================================= */

function initializeApplication() {
  bindControls();

  try {
    auth = getFirebaseAuth();
    initializeAuthentication();
  } catch (error) {
    console.error("Initialization error:", error);
    showScreen("loginScreen");
    showStatus("Firebase initialization failed", false);
  }

  if (timerInterval) clearInterval(timerInterval);

  timerInterval = setInterval(() => {
    updateTimerDisplay();
  }, 500);
}

initializeApplication();
