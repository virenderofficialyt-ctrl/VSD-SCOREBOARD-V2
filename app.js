
import {
  getBroadcastRef,
  getFirebaseAuth,
  getBroadcastDatabase,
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
  push
} from "https://www.gstatic.com/firebasejs/11.1.0/firebase-database.js";

/* =========================================
   VSD ENTERTAINMENTS SCOREBOARD V2
   Dashboard + Firebase Engine
========================================= */

const $ = id => document.getElementById(id);

const ROOT = "vsd_broadcast_v2";
const CURRENT = `${ROOT}/current`;
const SETTINGS = `${CURRENT}/settings`;
const EVENTS = `${CURRENT}/events`;
const SPORT_DATA = `${CURRENT}/sportData`;
const LAYOUT = `${ROOT}/layout`;
const MATCHES = `${ROOT}/matches`;

const DEFAULT_LAYOUT = {
  scoreboard: { x: 3, y: 4, width: 48, height: 15, opacity: 100, fontSize: 24, bgColor: "#101820", textColor: "#ffffff", visible: true },
  teamAEvents: { x: 3, y: 21, width: 25, height: 6, opacity: 100, fontSize: 16, bgColor: "#101820", textColor: "#ffffff", visible: true },
  teamBEvents: { x: 28, y: 21, width: 25, height: 6, opacity: 100, fontSize: 16, bgColor: "#101820", textColor: "#ffffff", visible: true },
  vsdLogo: { x: 88, y: 3, width: 9, height: 12, opacity: 100, fontSize: 18, bgColor: "#101820", textColor: "#ffffff", visible: true },
  commentators: { x: 3, y: 84, width: 35, height: 8, opacity: 100, fontSize: 16, bgColor: "#101820", textColor: "#ffffff", visible: true },
  ticker: { x: 0, y: 94, width: 100, height: 6, opacity: 100, fontSize: 17, bgColor: "#101820", textColor: "#ffffff", visible: true },
  sponsor: { x: 78, y: 82, width: 19, height: 12, opacity: 100, fontSize: 16, bgColor: "#101820", textColor: "#ffffff", visible: true },
  alert: { x: 30, y: 36, width: 40, height: 12, opacity: 100, fontSize: 28, bgColor: "#c62828", textColor: "#ffffff", visible: true },
  stats: { x: 77, y: 25, width: 20, height: 25, opacity: 100, fontSize: 16, bgColor: "#101820", textColor: "#ffffff", visible: true },
  lowerThird: { x: 20, y: 75, width: 60, height: 9, opacity: 100, fontSize: 22, bgColor: "#101820", textColor: "#ffffff", visible: true }
};

const DEFAULT_STATE = {
  settings: {
    sport: "football",
    tournament: "",
    matchTitle: "",
    venue: "",
    period: "1st Half",
    timer: 0,
    timerState: {
      running: false,
      baseSeconds: 0,
      startedAt: 0
    },
    graphicsEnabled: true,
    teamA: {
      name: "TEAM A",
      score: 0,
      color: "#e53935",
      logo: ""
    },
    teamB: {
      name: "TEAM B",
      score: 0,
      color: "#1565c0",
      logo: ""
    },
    vsdLogoUrl: "",
    tournamentLogoUrl: "",
    commentator1: "",
    commentator2: "",
    ticker: "",
    sponsor: "",
    sponsorLogoUrl: "",
    lowerThird: "",
    alert: "",
    alertUntil: 0
  },
  sportData: {},
  events: {},
  layout: DEFAULT_LAYOUT
};

let state = structuredClone(DEFAULT_STATE);
let currentUser = null;
let currentMatchId = null;
let firebaseUnsubscribe = null;
let timerInterval = null;
let lastSnapshot = null;
let undoSnapshot = null;
let isFirstLoad = true;

/* =========================================
   HELPERS
========================================= */

function showMessage(message, type = "info") {
  const status = $("connectionStatus");

  if (status) {
    status.textContent = message;
    status.className = "connection-status";

    if (type === "success") status.classList.add("connected");
    if (type === "error") status.classList.add("error");
  }

  const loginMessage = $("loginMessage");
  if (loginMessage && !currentUser) {
    loginMessage.textContent = message;
  }
}

function cleanNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function currentSeconds() {
  const timer = state.settings.timerState || {};
  const base = cleanNumber(timer.baseSeconds, state.settings.timer || 0);

  if (timer.running && timer.startedAt) {
    return base + Math.max(0, Math.floor((Date.now() - timer.startedAt) / 1000));
  }

  return base;
}

function formatClock(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;

  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function getSportData(sport = state.settings.sport) {
  if (!state.sportData) state.sportData = {};
  if (!state.sportData[sport]) state.sportData[sport] = {};
  return state.sportData[sport];
}

function currentLayout() {
  return state.layout || DEFAULT_LAYOUT;
}

function safeImage(id, url) {
  const image = $(id);
  if (!image) return;

  if (url && /^https?:\/\//i.test(url)) {
    image.src = url;
    image.style.display = "block";
    image.onerror = () => {
      image.style.display = "none";
    };
  } else {
    image.removeAttribute("src");
    image.style.display = "none";
  }
}

function setInputValue(id, value) {
  const element = $(id);
  if (!element || document.activeElement === element) return;

  element.value = value ?? "";
}

function getSettings() {
  return state.settings || DEFAULT_STATE.settings;
}

async function save(path, value) {
  if (!currentUser) throw new Error("Please login first.");

  await set(ref(getBroadcastDatabase(), path), value);
}

async function updateAt(path, value) {
  if (!currentUser) throw new Error("Please login first.");

  await update(ref(getBroadcastDatabase(), path), value);
}

async function saveCurrent() {
  await save(CURRENT, state);
}

function rememberUndo() {
  undoSnapshot = structuredClone(state);
}

function getTeam(team) {
  return team === "B" ? state.settings.teamB : state.settings.teamA;
}

function setTeamScore(team, score) {
  const key = team === "B" ? "teamB" : "teamA";
  state.settings[key].score = Math.max(0, cleanNumber(score));
}

/* =========================================
   FORM RENDERING
========================================= */

function renderForm() {
  const s = getSettings();

  setInputValue("sportSelect", s.sport);
  setInputValue("tournamentName", s.tournament);
  setInputValue("matchTitle", s.matchTitle);
  setInputValue("venue", s.venue);
  setInputValue("matchPeriod", s.period);

  setInputValue("teamAName", s.teamA?.name);
  setInputValue("teamAColor", s.teamA?.color || "#e53935");
  setInputValue("teamALogo", s.teamA?.logo);

  setInputValue("teamBName", s.teamB?.name);
  setInputValue("teamBColor", s.teamB?.color || "#1565c0");
  setInputValue("teamBLogo", s.teamB?.logo);

  setInputValue("vsdLogoUrl", s.vsdLogoUrl);
  setInputValue("tournamentLogoUrl", s.tournamentLogoUrl);

  setInputValue("commentator1", s.commentator1);
  setInputValue("commentator2", s.commentator2);
  setInputValue("tickerText", s.ticker);
  setInputValue("sponsorName", s.sponsor);
  setInputValue("sponsorLogoUrl", s.sponsorLogoUrl);
  setInputValue("lowerThirdText", s.lowerThird);
  setInputValue("eventAlertText", s.alert);

  setInputValue("scoreADisplay", s.teamA?.score ?? 0);
  setInputValue("scoreBDisplay", s.teamB?.score ?? 0);

  if ($("scoreTeamAName")) {
    $("scoreTeamAName").textContent = s.teamA?.name || "TEAM A";
  }

  if ($("scoreTeamBName")) {
    $("scoreTeamBName").textContent = s.teamB?.name || "TEAM B";
  }

  if ($("matchId")) {
    $("matchId").value = currentMatchId || "";
  }

  safeImage("teamAPreview", s.teamA?.logo);
  safeImage("teamBPreview", s.teamB?.logo);
  safeImage("vsdLogoPreview", s.vsdLogoUrl);
  safeImage("tournamentLogoPreview", s.tournamentLogoUrl);
  safeImage("sponsorLogoPreview", s.sponsorLogoUrl);

  if ($("masterGraphics")) {
    $("masterGraphics").checked = s.graphicsEnabled !== false;
  }

  renderTimer();
}

function readMatchForm() {
  const s = state.settings;

  s.sport = $("sportSelect")?.value || "football";
  s.tournament = $("tournamentName")?.value.trim() || "";
  s.matchTitle = $("matchTitle")?.value.trim() || "";
  s.venue = $("venue")?.value.trim() || "";
  s.period = $("matchPeriod")?.value.trim() || "";

  s.teamA.name = $("teamAName")?.value.trim() || "TEAM A";
  s.teamA.color = $("teamAColor")?.value || "#e53935";
  s.teamA.logo = $("teamALogo")?.value.trim() || "";

  s.teamB.name = $("teamBName")?.value.trim() || "TEAM B";
  s.teamB.color = $("teamBColor")?.value || "#1565c0";
  s.teamB.logo = $("teamBLogo")?.value.trim() || "";

  s.vsdLogoUrl = $("vsdLogoUrl")?.value.trim() || "";
  s.tournamentLogoUrl = $("tournamentLogoUrl")?.value.trim() || "";
}

async function saveMatchSettings() {
  try {
    rememberUndo();
    readMatchForm();

    await save(`${CURRENT}/settings`, state.settings);

    if (!currentMatchId) {
      currentMatchId = push(ref(getBroadcastDatabase(), MATCHES)).key;
    }

    await updateAt(`${MATCHES}/${currentMatchId}`, {
      info: {
        title: state.settings.matchTitle,
        tournament: state.settings.tournament,
        sport: state.settings.sport,
        teamA: state.settings.teamA.name,
        teamB: state.settings.teamB.name,
        updatedAt: Date.now()
      },
      state: state
    });

    render();
    showMessage("Match settings saved", "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
}

/* =========================================
   SCORE CONTROL
========================================= */

async function changeScore(team, amount) {
  try {
    rememberUndo();

    const current = getTeam(team).score || 0;
    setTeamScore(team, current + amount);

    await save(`${SETTINGS}/team${team}/score`, getTeam(team).score);

    render();
    showMessage("Score updated", "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
}

/* =========================================
   TIMER ENGINE
========================================= */

function renderTimer() {
  if ($("timerDisplay")) {
    $("timerDisplay").textContent = formatClock(currentSeconds());
  }
}

async function startTimer() {
  try {
    const timer = state.settings.timerState || {};

    if (timer.running) return;

    const baseSeconds = currentSeconds();

    state.settings.timerState = {
      running: true,
      baseSeconds,
      startedAt: Date.now()
    };

    await save(`${SETTINGS}/timerState`, state.settings.timerState);

    showMessage("Timer started", "success");
    renderTimer();
  } catch (error) {
    showMessage(error.message, "error");
  }
}

async function pauseTimer() {
  try {
    const seconds = currentSeconds();

    state.settings.timerState = {
      running: false,
      baseSeconds: seconds,
      startedAt: 0
    };

    state.settings.timer = seconds;

    await updateAt(SETTINGS, {
      timer: seconds,
      timerState: state.settings.timerState
    });

    showMessage("Timer paused", "success");
    renderTimer();
  } catch (error) {
    showMessage(error.message, "error");
  }
}

async function resetTimer() {
  try {
    state.settings.timer = 0;
    state.settings.timerState = {
      running: false,
      baseSeconds: 0,
      startedAt: 0
    };

    await updateAt(SETTINGS, {
      timer: 0,
      timerState: state.settings.timerState
    });

    renderTimer();
    showMessage("Timer reset", "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
}

/* =========================================
   SPORT CONTROLS
========================================= */

const SPORT_LABELS = {
  football: "FOOTBALL MATCH CONTROL",
  cricket: "CRICKET MATCH CONTROL",
  kabaddi: "KABADDI MATCH CONTROL",
  volleyball: "VOLLEYBALL MATCH CONTROL",
  basketball: "BASKETBALL MATCH CONTROL",
  badminton: "BADMINTON MATCH CONTROL",
  hockey: "HOCKEY MATCH CONTROL",
  esports: "ESPORTS MATCH CONTROL",
  general: "GENERAL EVENT CONTROL",
  custom: "CUSTOM SCORE CONTROL"
};

function actionButton(label, action, css = "sport-action") {
  return `<button type="button" class="${css}" data-sport-action="${action}">${label}</button>`;
}

function renderSportFields() {
  const container = $("sportControls");
  if (!container) return;

  const sport = state.settings.sport;
  const data = getSportData(sport);

  let html = `<h3>${SPORT_LABELS[sport] || "SPORT CONTROL"}</h3>`;

  if (sport === "cricket") {
    html += `
      <div class="form-grid">
        <div>
          <label>Batting Team</label>
          <select id="cricketBattingTeam">
            <option value="A" ${data.battingTeam !== "B" ? "selected" : ""}>Team A</option>
            <option value="B" ${data.battingTeam === "B" ? "selected" : ""}>Team B</option>
          </select>
        </div>
        <div>
          <label>Format</label>
          <select id="cricketFormat">
            ${["T10","T20","ODI","TEST"].map(x =>
              `<option value="${x}" ${(data.format || "T20") === x ? "selected" : ""}>${x}</option>`
            ).join("")}
          </select>
        </div>
        <div>
          <label>Innings</label>
          <input id="cricketInnings" type="number" min="1" value="${data.innings || 1}">
        </div>
        <div>
          <label>Overs Limit</label>
          <input id="cricketOversLimit" type="number" min="1" value="${data.oversLimit || 20}">
        </div>
        <div>
          <label>Target</label>
          <input id="cricketTarget" type="number" min="0" value="${data.target || 0}">
        </div>
        <div>
          <label>Striker</label>
          <input id="cricketStriker" value="${escapeHTML(data.striker || "")}" placeholder="Batsman">
        </div>
        <div>
          <label>Non-striker</label>
          <input id="cricketNonStriker" value="${escapeHTML(data.nonStriker || "")}" placeholder="Batsman">
        </div>
        <div>
          <label>Bowler</label>
          <input id="cricketBowler" value="${escapeHTML(data.bowler || "")}" placeholder="Bowler">
        </div>
      </div>

      <div class="cricket-score-summary">
        <h3>INNINGS SCORE</h3>
        <strong>${data.runs || 0}/${data.wickets || 0}</strong>
        <p>Overs: ${Math.floor((data.legalBalls || 0) / 6)}.${(data.legalBalls || 0) % 6}</p>
        <p>Extras: ${data.extras || 0} | 4s: ${data.fours || 0} | 6s: ${data.sixes || 0}</p>
        <p>CRR: ${getCRR(data).toFixed(2)} | RRR: ${getRRR(data).toFixed(2)}</p>
      </div>

      <label>RUNS</label>
      <div class="button-row">
        ${actionButton("+1","cricket-1","positive-action")}
        ${actionButton("+2","cricket-2","positive-action")}
        ${actionButton("+3","cricket-3","positive-action")}
        ${actionButton("FOUR","cricket-4","positive-action")}
        ${actionButton("SIX","cricket-6","positive-action")}
      </div>

      <label>EXTRAS & WICKET</label>
      <div class="button-row">
        ${actionButton("WIDE","cricket-wide")}
        ${actionButton("NO BALL","cricket-noball")}
        ${actionButton("BYE","cricket-bye")}
        ${actionButton("LEG BYE","cricket-legbye")}
        ${actionButton("WICKET","cricket-wicket","negative-action")}
      </div>

      <div class="button-row">
        ${actionButton("CHANGE STRIKE","cricket-strike")}
        ${actionButton("UNDO BALL","cricket-undo","negative-action")}
        ${actionButton("NEW INNINGS","cricket-innings")}
      </div>
    `;
  } else if (sport === "football") {
    html += `
      <div class="button-row">
        ${actionButton("GOAL TEAM A","football-goal-A","positive-action")}
        ${actionButton("GOAL TEAM B","football-goal-B","positive-action")}
        ${actionButton("YELLOW A","football-yellow-A")}
        ${actionButton("YELLOW B","football-yellow-B")}
        ${actionButton("RED A","football-red-A","negative-action")}
        ${actionButton("RED B","football-red-B","negative-action")}
      </div>
      <div class="form-grid">
        <div>
          <label>Half / Period</label>
          <select id="footballPeriod">
            <option>1st Half</option>
            <option>Half Time</option>
            <option>2nd Half</option>
            <option>Extra Time</option>
            <option>Penalty Shootout</option>
            <option>Full Time</option>
          </select>
        </div>
      </div>
      <p>Yellow cards: A ${data.yellowA || 0} / B ${data.yellowB || 0}</p>
      <p>Red cards: A ${data.redA || 0} / B ${data.redB || 0}</p>
    `;
  } else if (sport === "kabaddi") {
    html += `
      <div class="button-row">
        ${actionButton("RAID POINT A","kabaddi-raid-A","positive-action")}
        ${actionButton("RAID POINT B","kabaddi-raid-B","positive-action")}
        ${actionButton("TACKLE A","kabaddi-tackle-A")}
        ${actionButton("TACKLE B","kabaddi-tackle-B")}
        ${actionButton("BONUS A","kabaddi-bonus-A")}
        ${actionButton("BONUS B","kabaddi-bonus-B")}
        ${actionButton("ALL OUT A","kabaddi-allout-A")}
        ${actionButton("ALL OUT B","kabaddi-allout-B")}
      </div>
      <p>Raid points: A ${data.raidA || 0} / B ${data.raidB || 0}</p>
      <p>Bonus: A ${data.bonusA || 0} / B ${data.bonusB || 0}</p>
    `;
  } else if (sport === "volleyball") {
    html += `
      <div class="button-row">
        ${actionButton("POINT A","volleyball-point-A","positive-action")}
        ${actionButton("POINT B","volleyball-point-B","positive-action")}
        ${actionButton("SET A","volleyball-set-A")}
        ${actionButton("SET B","volleyball-set-B")}
        ${actionButton("SWITCH SERVE","volleyball-serve")}
      </div>
      <p>Sets: A ${data.setsA || 0} / B ${data.setsB || 0}</p>
      <p>Points: A ${data.pointsA || 0} / B ${data.pointsB || 0}</p>
      <p>Serving: ${data.serve || "A"}</p>
    `;
  } else if (sport === "basketball") {
    html += `
      <div class="button-row">
        ${actionButton("+2 A","basketball-2-A","positive-action")}
        ${actionButton("+3 A","basketball-3-A","positive-action")}
        ${actionButton("FREE THROW A","basketball-1-A")}
        ${actionButton("+2 B","basketball-2-B","positive-action")}
        ${actionButton("+3 B","basketball-3-B","positive-action")}
        ${actionButton("FREE THROW B","basketball-1-B")}
      </div>
      <div class="form-grid">
        <div>
          <label>Quarter</label>
          <select id="basketballQuarter">
            <option>Q1</option><option>Q2</option>
            <option>Q3</option><option>Q4</option>
            <option>OT</option>
          </select>
        </div>
        <div>
          <label>Shot Clock (seconds)</label>
          <input id="basketballShotClock" type="number" min="0" value="${data.shotClock || 24}">
        </div>
      </div>
      <p>Fouls: A ${data.foulsA || 0} / B ${data.foulsB || 0}</p>
    `;
  } else if (sport === "badminton") {
    html += `
      <div class="button-row">
        ${actionButton("POINT A","badminton-point-A","positive-action")}
        ${actionButton("POINT B","badminton-point-B","positive-action")}
        ${actionButton("GAME A","badminton-game-A")}
        ${actionButton("GAME B","badminton-game-B")}
        ${actionButton("SWITCH SERVE","badminton-serve")}
      </div>
      <p>Games: A ${data.gamesA || 0} / B ${data.gamesB || 0}</p>
      <p>Serving: ${data.serve || "A"}</p>
    `;
  } else if (sport === "hockey") {
    html += `
      <div class="button-row">
        ${actionButton("GOAL A","hockey-goal-A","positive-action")}
        ${actionButton("GOAL B","hockey-goal-B","positive-action")}
        ${actionButton("PENALTY A","hockey-penalty-A")}
        ${actionButton("PENALTY B","hockey-penalty-B")}
      </div>
      <div class="form-grid">
        <div>
          <label>Period</label>
          <select id="hockeyPeriod">
            <option>P1</option><option>P2</option>
            <option>P3</option><option>OT</option>
            <option>SO</option>
          </select>
        </div>
        <div>
          <label>Penalty Clock</label>
          <input id="hockeyPenaltyClock" type="number" min="0" value="${data.penaltyClock || 0}">
        </div>
      </div>
    `;
  } else if (sport === "esports") {
    html += `
      <div class="form-grid">
        <div><label>Map</label><input id="esportsMap" value="${escapeHTML(data.map || "")}"></div>
        <div><label>Round</label><input id="esportsRound" value="${escapeHTML(data.round || "")}"></div>
        <div><label>Status</label><input id="esportsStatus" value="${escapeHTML(data.status || "LIVE")}"></div>
      </div>
      <div class="button-row">
        ${actionButton("ROUND A","esports-round-A","positive-action")}
        ${actionButton("ROUND B","esports-round-B","positive-action")}
      </div>
    `;
  } else {
    html += `
      <div class="form-grid">
        <div><label>Round / Stage</label><input id="generalRound" value="${escapeHTML(data.round || "")}"></div>
        <div><label>Status</label><input id="generalStatus" value="${escapeHTML(data.status || "")}"></div>
        <div><label>Custom Label</label><input id="customLabel" value="${escapeHTML(data.label || "")}"></div>
        <div><label>Custom Value</label><input id="customValue" value="${escapeHTML(data.value || "")}"></div>
      </div>
      <div class="button-row">
        ${actionButton("+1 A","generic-1-A","positive-action")}
        ${actionButton("+1 B","generic-1-B","positive-action")}
        ${actionButton("−1 A","generic-minus-A","negative-action")}
        ${actionButton("−1 B","generic-minus-B","negative-action")}
      </div>
    `;
  }

  container.innerHTML = html;
  attachSportControlValues();
}

function getCRR(data) {
  const balls = cleanNumber(data.legalBalls);
  if (!balls) return 0;
  return cleanNumber(data.runs) / (balls / 6);
}

function getRRR(data) {
  const target = cleanNumber(data.target);
  const runs = cleanNumber(data.runs);
  const balls = cleanNumber(data.legalBalls);
  const limit = cleanNumber(data.oversLimit, 20) * 6;
  const remaining = Math.max(0, limit - balls);

  if (!target || !remaining) return 0;
  return Math.max(0, target - runs) / (remaining / 6);
}

function attachSportControlValues() {
  const data = getSportData();

  const fields = {
    footballPeriod: state.settings.period,
    basketballQuarter: data.quarter,
    hockeyPeriod: data.period,
    cricketBattingTeam: data.battingTeam,
    cricketFormat: data.format,
    cricketInnings: data.innings,
    cricketOversLimit: data.oversLimit,
    cricketTarget: data.target,
    cricketStriker: data.striker,
    cricketNonStriker: data.nonStriker,
    cricketBowler: data.bowler,
    basketballShotClock: data.shotClock,
    hockeyPenaltyClock: data.penaltyClock
  };

  Object.entries(fields).forEach(([id, value]) => {
    if (value !== undefined && $(id)) $(id).value = value;
  });
}

/* =========================================
   CRICKET SCORING ENGINE
========================================= */

function cricketDefaults() {
  return {
    format: "T20",
    innings: 1,
    oversLimit: 20,
    battingTeam: "A",
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: 0,
    fours: 0,
    sixes: 0,
    target: 0,
    striker: "",
    nonStriker: "",
    bowler: "",
    recentBalls: [],
    inningsHistory: []
  };
}

function ensureCricket() {
  const data = getSportData("cricket");
  Object.assign(data, cricketDefaults(), data);
  return data;
}

async function cricketBall(type, runs = 0) {
  try {
    rememberUndo();

    const data = ensureCricket();
    const battingTeam = data.battingTeam === "B" ? "B" : "A";

    const legal = !["wide", "noball"].includes(type);
    let total = runs;

    if (type === "wide") total = 1;
    if (type === "noball") total = 1 + runs;
    if (type === "bye" || type === "legbye") total = runs;

    data.runs += total;

    if (["wide", "noball", "bye", "legbye"].includes(type)) {
      data.extras += total;
    }

    if (legal) data.legalBalls++;

    if (type === "4") data.fours++;
    if (type === "6") data.sixes++;

    const label = type === "noball" ? "NB" :
      type === "wide" ? "WD" :
      type === "bye" ? `${runs}B` :
      type === "legbye" ? `${runs}LB` :
      type === "wicket" ? "W" :
      String(runs);

    data.recentBalls = [...(data.recentBalls || []), label].slice(-6);

    state.settings[`team${battingTeam}`].score = data.runs;

    if (data.legalBalls > 0 && data.legalBalls % 6 === 0) {
      const striker = data.striker;
      data.striker = data.nonStriker;
      data.nonStriker = striker;
    }

    await save(SPORT_DATA, state.sportData);
    await save(`${SETTINGS}/team${battingTeam}/score`, data.runs);

    await addEventRecord({
      team: battingTeam,
      type: label,
      description: `Cricket: ${label}`,
      player: data.striker || "",
      minute: `${Math.floor(data.legalBalls / 6)}.${data.legalBalls % 6} overs`
    }, false);

    render();
    showMessage("Cricket score updated", "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
}

async function cricketWicket() {
  try {
    rememberUndo();

    const data = ensureCricket();

    if (data.wickets >= 10) return;

    data.wickets++;
    data.legalBalls++;

    data.recentBalls = [...(data.recentBalls || []), "W"].slice(-6);

    const team = data.battingTeam === "B" ? "B" : "A";
    state.settings[`team${team}`].score = data.runs;

    await save(SPORT_DATA, state.sportData);

    await addEventRecord({
      team,
      type: "Wicket",
      description: "WICKET!",
      player: data.striker || "",
      minute: `${Math.floor(data.legalBalls / 6)}.${data.legalBalls % 6} overs`
    }, true);

    render();
    showMessage("Wicket recorded", "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
}

async function cricketNewInnings() {
  try {
    rememberUndo();

    const data = ensureCricket();

    data.inningsHistory.push({
      innings: data.innings,
      battingTeam: data.battingTeam,
      runs: data.runs,
      wickets: data.wickets,
      legalBalls: data.legalBalls
    });

    data.innings++;
    data.battingTeam = data.battingTeam === "A" ? "B" : "A";
    data.target = data.runs + 1;
    data.runs = 0;
    data.wickets = 0;
    data.legalBalls = 0;
    data.extras = 0;
    data.fours = 0;
    data.sixes = 0;
    data.recentBalls = [];

    state.settings[`team${data.battingTeam}`].score = 0;

    await save(SPORT_DATA, state.sportData);
    await save(`${SETTINGS}/team${data.battingTeam}/score`, 0);

    render();
    showMessage("New innings started", "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
}

async function cricketUndo() {
  if (!undoSnapshot) {
    showMessage("No recent action to undo", "error");
    return;
  }

  state = structuredClone(undoSnapshot);
  undoSnapshot = null;

  try {
    await saveCurrent();
    render();
    showMessage("Last action undone", "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
}

/* =========================================
   SPORT ACTION HANDLER
========================================= */

async function sportAction(action) {
  try {
    rememberUndo();

    const data = getSportData();

    if (action.startsWith("cricket-")) {
      const type = action.replace("cricket-", "");

      if (["1", "2", "3", "4", "6", "wide", "noball", "bye", "legbye"].includes(type)) {
        const runs = ["1", "2", "3", "4", "6"].includes(type) ? Number(type) :
          ["bye", "legbye"].includes(type) ? 1 : 0;

        return await cricketBall(type, runs);
      }

      if (type === "wicket") return await cricketWicket();
      if (type === "innings") return await cricketNewInnings();

      if (type === "strike") {
        const striker = data.striker;
        data.striker = data.nonStriker || "";
        data.nonStriker = striker || "";
      }

      if (type === "undo") return await cricketUndo();

      await save(SPORT_DATA, state.sportData);
      render();
      return;
    }

    if (action.startsWith("football-")) {
      const [, type, team] = action.split("-");

      const d = getSportData("football");
      const key = type === "yellow" ? "yellow" :
        type === "red" ? "red" : "";

      if (type === "goal") {
        setTeamScore(team, getTeam(team).score + 1);
        await save(`${SETTINGS}/team${team}/score`, getTeam(team).score);
        await addEventRecord({ team, type: "Goal", description: "GOAL!" }, true);
      } else if (key) {
        const field = `${key}${team}`;
        d[field] = (d[field] || 0) + 1;
        await save(SPORT_DATA, state.sportData);
        await addEventRecord({
          team,
          type: key === "yellow" ? "Yellow Card" : "Red Card",
          description: key === "yellow" ? "YELLOW CARD" : "RED CARD"
        }, true);
      }

      render();
      return;
    }

    if (action.startsWith("kabaddi-")) {
      const [, type, team] = action.split("-");
      const key = type === "raid" ? "raid" :
        type === "tackle" ? "tackle" :
        type === "bonus" ? "bonus" : "allout";

      const points = type === "allout" ? 2 : 1;
      const field = `${key}${team}`;

      data[field] = (data[field] || 0) + points;
      setTeamScore(team, getTeam(team).score + points);

      await save(SPORT_DATA, state.sportData);
      await save(`${SETTINGS}/team${team}/score`, getTeam(team).score);
    }

    if (action.startsWith("volleyball-")) {
      const [, type, team] = action.split("-");

      if (type === "point") {
        const key = `points${team}`;
        data[key] = (data[key] || 0) + 1;
        setTeamScore(team, getTeam(team).score + 1);
      } else if (type === "set") {
        const key = `sets${team}`;
        data[key] = (data[key] || 0) + 1;
      } else if (type === "serve") {
        data.serve = data.serve === "A" ? "B" : "A";
      }

      await save(SPORT_DATA, state.sportData);
      await save(`${SETTINGS}/team${team}/score`, getTeam(team).score);
    }

    if (action.startsWith("basketball-")) {
      const [, type, team] = action.split("-");
      const points = Number(type);

      setTeamScore(team, getTeam(team).score + points);

      await save(`${SETTINGS}/team${team}/score`, getTeam(team).score);
    }

    if (action.startsWith("badminton-")) {
      const [, type, team] = action.split("-");

      if (type === "point") {
        setTeamScore(team, getTeam(team).score + 1);
        await save(`${SETTINGS}/team${team}/score`, getTeam(team).score);
      }

      if (type === "game") {
        const key = `games${team}`;
        data[key] = (data[key] || 0) + 1;
      }

      if (type === "serve") {
        data.serve = data.serve === "A" ? "B" : "A";
      }

      await save(SPORT_DATA, state.sportData);
    }

    if (action.startsWith("hockey-")) {
      const [, type, team] = action.split("-");

      if (type === "goal") {
        setTeamScore(team, getTeam(team).score + 1);
        await save(`${SETTINGS}/team${team}/score`, getTeam(team).score);
        await addEventRecord({ team, type: "Goal", description: "HOCKEY GOAL!" }, true);
      }

      if (type === "penalty") {
        const key = `penalty${team}`;
        data[key] = (data[key] || 0) + 1;
        await save(SPORT_DATA, state.sportData);
      }
    }

    if (action.startsWith("esports-round-")) {
      const team = action.endsWith("-B") ? "B" : "A";
      const key = `rounds${team}`;
      data[key] = (data[key] || 0) + 1;
      setTeamScore(team, getTeam(team).score + 1);
      await save(`${SETTINGS}/team${team}/score`, getTeam(team).score);
      await save(SPORT_DATA, state.sportData);
    }

    if (action.startsWith("generic-")) {
      const [, type, team] = action.split("-");
      const amount = type === "minus" ? -1 : 1;

      setTeamScore(team, getTeam(team).score + amount);
      await save(`${SETTINGS}/team${team}/score`, getTeam(team).score);
    }

    render();
    showMessage("Sport score updated", "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
}

/* =========================================
   SPORT FORM SAVE
========================================= */

async function saveSportData() {
  try {
    const sport = state.settings.sport;
    const data = getSportData(sport);

    if (sport === "cricket") {
      data.battingTeam = $("cricketBattingTeam")?.value || "A";
      data.format = $("cricketFormat")?.value || "T20";
      data.innings = cleanNumber($("cricketInnings")?.value, 1);
      data.oversLimit = cleanNumber($("cricketOversLimit")?.value, 20);
      data.target = cleanNumber($("cricketTarget")?.value);
      data.striker = $("cricketStriker")?.value || "";
      data.nonStriker = $("cricketNonStriker")?.value || "";
      data.bowler = $("cricketBowler")?.value || "";
    }

    if (sport === "football") {
      state.settings.period = $("footballPeriod")?.value || state.settings.period;
    }

    if (sport === "basketball") {
      data.quarter = $("basketballQuarter")?.value || "Q1";
      data.shotClock = cleanNumber($("basketballShotClock")?.value, 24);
    }

    if (sport === "hockey") {
      data.period = $("hockeyPeriod")?.value || "P1";
      data.penaltyClock = cleanNumber($("hockeyPenaltyClock")?.value);
    }

    if (sport === "esports") {
      data.map = $("esportsMap")?.value || "";
      data.round = $("esportsRound")?.value || "";
      data.status = $("esportsStatus")?.value || "";
    }

    if (["general", "custom"].includes(sport)) {
      data.round = $("generalRound")?.value || "";
      data.status = $("generalStatus")?.value || "";
      data.label = $("customLabel")?.value || "";
      data.value = $("customValue")?.value || "";
    }

    await save(SPORT_DATA, state.sportData);
    await save(`${SETTINGS}/period`, state.settings.period);

    render();
    showMessage("Sport data saved", "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
}

/* =========================================
   EVENTS
========================================= */

async function addEventRecord(event, createAlert = true) {
  const eventRef = push(ref(getBroadcastDatabase(), EVENTS));

  const item = {
    id: eventRef.key,
    team: event.team || "both",
    type: event.type || "Event",
    player: event.player || "",
    minute: event.minute || "",
    description: event.description || "",
    createdAt: Date.now()
  };

  await set(eventRef, item);

  if (createAlert && item.description) {
    state.settings.alert = item.description;
    state.settings.alertUntil = Date.now() + 5000;

    await updateAt(SETTINGS, {
      alert: item.description,
      alertUntil: state.settings.alertUntil
    });
  }
}

async function addEvent() {
  try {
    rememberUndo();

    const event = {
      team: $("eventTeam")?.value || "A",
      type: $("eventType")?.value || "Custom Event",
      player: $("eventPlayer")?.value.trim() || "",
      minute: $("eventMinute")?.value.trim() || "",
      description: $("eventDescription")?.value.trim() || ""
    };

    if (!event.description) event.description = event.type;

    await addEventRecord(event, true);

    if (event.type === "Goal" || event.type === "Penalty Goal") {
      if (event.team === "A" || event.team === "B") {
        setTeamScore(event.team, getTeam(event.team).score + 1);
        await save(`${SETTINGS}/team${event.team}/score`, getTeam(event.team).score);
      }
    }

    if (event.type === "Wicket" && state.settings.sport === "cricket") {
      const data = getSportData("cricket");
      data.wickets = (data.wickets || 0) + 1;
      await save(SPORT_DATA, state.sportData);
    }

    if ($("eventPlayer")) $("eventPlayer").value = "";
    if ($("eventMinute")) $("eventMinute").value = "";
    if ($("eventDescription")) $("eventDescription").value = "";

    render();
    showMessage("Event added", "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
}

function renderEvents() {
  const container = $("eventHistory");
  if (!container) return;

  const events = Object.values(state.events || {})
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  if (!events.length) {
    container.textContent = "No events yet.";
    return;
  }

  container.innerHTML = events.slice(0, 50).map(event => `
    <div class="event-item">
      <div>
        <strong>${escapeHTML(event.type)}</strong>
        <small>
          ${escapeHTML(event.team || "")}
          ${escapeHTML(event.player || "")}
          ${escapeHTML(event.minute || "")}
        </small>
        <small>${escapeHTML(event.description || "")}</small>
      </div>
      <button type="button" data-delete-event="${escapeHTML(event.id)}">×</button>
    </div>
  `).join("");
}

async function deleteEvent(id) {
  try {
    await remove(ref(getBroadcastDatabase(), `${EVENTS}/${id}`));
    showMessage("Event deleted", "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
}

/* =========================================
   BROADCAST DETAILS
========================================= */

async function saveBroadcastDetails() {
  try {
    const values = {
      commentator1: $("commentator1")?.value.trim() || "",
      commentator2: $("commentator2")?.value.trim() || "",
      ticker: $("tickerText")?.value.trim() || "",
      sponsor: $("sponsorName")?.value.trim() || "",
      sponsorLogoUrl: $("sponsorLogoUrl")?.value.trim() || "",
      lowerThird: $("lowerThirdText")?.value.trim() || "",
      alert: $("eventAlertText")?.value.trim() || "",
      tournamentLogoUrl: $("tournamentLogoUrl")?.value.trim() || ""
    };

    Object.assign(state.settings, values);

    await updateAt(SETTINGS, values);

    render();
    showMessage("Broadcast details saved", "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
}

/* =========================================
   GRAPHICS
========================================= */

function renderGraphics() {
  const container = $("graphicsList");
  if (!container) return;

  const layout = currentLayout();

  container.innerHTML = Object.keys(DEFAULT_LAYOUT).map(key => `
    <div class="graphic-item">
      <label>${escapeHTML(key)}</label>
      <input type="checkbox"
        data-graphic-visible="${key}"
        ${layout[key]?.visible !== false ? "checked" : ""}>
      <button type="button" data-edit-graphic="${key}">EDIT</button>
    </div>
  `).join("");
}

function loadGraphic(key) {
  const item = currentLayout()[key] || DEFAULT_LAYOUT[key];
  if (!item) return;

  $("graphicSelect").value = key;

  $("graphicX").value = item.x ?? 0;
  $("graphicY").value = item.y ?? 0;
  $("graphicWidth").value = item.width ?? 20;
  $("graphicHeight").value = item.height ?? 10;
  $("graphicOpacity").value = item.opacity ?? 100;
  $("graphicFontSize").value = item.fontSize ?? 18;
  $("graphicBgColor").value = item.bgColor || "#101820";
  $("graphicBgHex").value = item.bgColor || "#101820";
  $("graphicTextColor").value = item.textColor || "#ffffff";
  $("graphicTextHex").value = item.textColor || "#ffffff";
}

async function applyGraphic() {
  try {
    const key = $("graphicSelect").value;

    const item = {
      x: cleanNumber($("graphicX").value),
      y: cleanNumber($("graphicY").value),
      width: cleanNumber($("graphicWidth").value, 20),
      height: cleanNumber($("graphicHeight").value, 10),
      opacity: cleanNumber($("graphicOpacity").value, 100),
      fontSize: cleanNumber($("graphicFontSize").value, 18),
      bgColor: $("graphicBgHex").value || $("graphicBgColor").value,
      textColor: $("graphicTextHex").value || $("graphicTextColor").value,
      visible: currentLayout()[key]?.visible !== false
    };

    state.layout ||= structuredClone(DEFAULT_LAYOUT);
    state.layout[key] = item;

    await save(LAYOUT, state.layout);
    renderGraphics();
    showMessage("Graphic applied", "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
}

async function resetGraphic() {
  const key = $("graphicSelect").value;

  state.layout ||= structuredClone(DEFAULT_LAYOUT);
  state.layout[key] = structuredClone(DEFAULT_LAYOUT[key]);

  try {
    await save(`${LAYOUT}/${key}`, state.layout[key]);
    loadGraphic(key);
    renderGraphics();
    showMessage("Graphic reset", "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
}

async function saveAllGraphics() {
  try {
    await save(LAYOUT, state.layout || DEFAULT_LAYOUT);
    showMessage("All graphics saved", "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
}

async function setGraphicVisibility(key, visible) {
  try {
    state.layout ||= structuredClone(DEFAULT_LAYOUT);
    state.layout[key] ||= structuredClone(DEFAULT_LAYOUT[key]);
    state.layout[key].visible = visible;

    await save(`${LAYOUT}/${key}/visible`, visible);
    showMessage(`${key} visibility updated`, "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
}

async function setMasterGraphics(enabled) {
  try {
    state.settings.graphicsEnabled = enabled;
    await save(`${SETTINGS}/graphicsEnabled`, enabled);
    showMessage(enabled ? "Graphics enabled" : "Graphics disabled", "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
}

/* =========================================
   MATCH HISTORY
========================================= */

async function saveMatchHistory() {
  try {
    if (!currentMatchId) {
      currentMatchId = push(ref(getBroadcastDatabase(), MATCHES)).key;
    }

    await updateAt(`${MATCHES}/${currentMatchId}`, {
      info: {
        title: state.settings.matchTitle,
        tournament: state.settings.tournament,
        sport: state.settings.sport,
        teamA: state.settings.teamA.name,
        teamB: state.settings.teamB.name,
        updatedAt: Date.now()
      },
      state: structuredClone(state)
    });

    renderMatches();
  } catch (error) {
    showMessage(error.message, "error");
  }
}

function renderMatches() {
  const container = $("matchHistory");
  if (!container) return;

  const matches = state.matches || {};

  const items = Object.entries(matches)
    .sort((a, b) =>
      (b[1]?.info?.updatedAt || 0) - (a[1]?.info?.updatedAt || 0)
    );

  if (!items.length) {
    container.textContent = "No saved matches.";
    return;
  }

  container.innerHTML = items.map(([id, match]) => `
    <div class="match-item">
      <div>
        <strong>${escapeHTML(match.info?.title || "Untitled Match")}</strong>
        <small>
          ${escapeHTML(match.info?.sport || "")} |
          ${escapeHTML(match.info?.teamA || "TEAM A")} vs
          ${escapeHTML(match.info?.teamB || "TEAM B")}
        </small>
      </div>
      <button type="button" data-load-match="${escapeHTML(id)}">LOAD</button>
    </div>
  `).join("");
}

async function loadMatch(id) {
  try {
    const snapshot = await get(ref(getBroadcastDatabase(), `${MATCHES}/${id}/state`));

    if (!snapshot.exists()) {
      showMessage("Match data not found", "error");
      return;
    }

    rememberUndo();

    const loaded = snapshot.val();
    currentMatchId = id;

    state = {
      ...structuredClone(DEFAULT_STATE),
      ...loaded,
      settings: {
        ...structuredClone(DEFAULT_STATE.settings),
        ...(loaded.settings || {})
      },
      sportData: loaded.sportData || {},
      events: loaded.events || {},
      layout: loaded.layout || state.layout || DEFAULT_LAYOUT
    };

    await save(CURRENT, state);
    await save(LAYOUT, state.layout);

    render();
    showMessage("Match loaded", "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
}

/* =========================================
   RESET / DELETE
========================================= */

async function resetMatch() {
  if (!confirm("Reset current match? VSD logo will be preserved.")) return;

  try {
    rememberUndo();

    const preservedLogo = state.settings.vsdLogoUrl;

    state = structuredClone(DEFAULT_STATE);
    state.settings.vsdLogoUrl = preservedLogo;

    await save(CURRENT, state);
    await save(LAYOUT, DEFAULT_LAYOUT);

    currentMatchId = null;
    render();
    showMessage("Current match reset", "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
}

async function deleteMatch() {
  if (!currentMatchId) {
    showMessage("No saved match selected", "error");
    return;
  }

  if (!confirm("Delete this saved match permanently?")) return;

  try {
    await remove(ref(getBroadcastDatabase(), `${MATCHES}/${currentMatchId}`));
    currentMatchId = null;
    showMessage("Match deleted", "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
}

async function masterReset() {
  if (!confirm("MASTER RESET? This clears V2 match data and history. VSD logo will be preserved.")) return;

  try {
    const preservedLogo = state.settings.vsdLogoUrl;

    state = structuredClone(DEFAULT_STATE);
    state.settings.vsdLogoUrl = preservedLogo;

    await save(CURRENT, state);
    await save(LAYOUT, DEFAULT_LAYOUT);
    await remove(ref(getBroadcastDatabase(), MATCHES));

    currentMatchId = null;
    render();

    showMessage("V2 master reset completed", "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
}

async function undoLastAction() {
  if (!undoSnapshot) {
    showMessage("No action available to undo", "error");
    return;
  }

  try {
    state = structuredClone(undoSnapshot);
    undoSnapshot = null;

    await saveCurrent();
    await save(LAYOUT, state.layout || DEFAULT_LAYOUT);

    render();
    showMessage("Last action undone", "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
}

/* =========================================
   MAIN RENDER
========================================= */

function render() {
  renderForm();
  renderSportFields();
  renderEvents();
  renderGraphics();
  renderMatches();
  renderTimer();

  const preview = $("overlayPreview");
  if (preview && preview.contentWindow) {
    preview.contentWindow.postMessage({
      type: "VSD_REFRESH"
    }, location.origin);
  }
}

/* =========================================
   FIREBASE CONNECTION
========================================= */

function connect() {
  if (firebaseUnsubscribe) firebaseUnsubscribe();

  const rootRef = getBroadcastRef();

  firebaseUnsubscribe = onValue(rootRef, snapshot => {
    const data = snapshot.val() || {};

    const current = data.current || {};

    state = {
      ...structuredClone(DEFAULT_STATE),
      ...current,
      settings: {
        ...structuredClone(DEFAULT_STATE.settings),
        ...(current.settings || {}),
        teamA: {
          ...DEFAULT_STATE.settings.teamA,
          ...(current.settings?.teamA || {})
        },
        teamB: {
          ...DEFAULT_STATE.settings.teamB,
          ...(current.settings?.teamB || {})
        }
      },
      sportData: current.sportData || {},
      events: current.events || {},
      layout: data.layout || current.layout || structuredClone(DEFAULT_LAYOUT),
      matches: data.matches || {}
    };

    if (isFirstLoad) {
      isFirstLoad = false;
      render();
    } else {
      render();
    }

    showMessage("Firebase Connected", "success");
  }, error => {
    showMessage(error.message || "Firebase connection failed", "error");
  });
}

/* =========================================
   LOGIN
========================================= */

async function login(event) {
  event.preventDefault();

  const email = $("loginEmail")?.value.trim();
  const password = $("loginPassword")?.value;

  if (!email || !password) {
    showMessage("Enter email and password", "error");
    return;
  }

  try {
    await signInWithEmailAndPassword(getFirebaseAuth(), email, password);
  } catch (error) {
    showMessage(error.message, "error");
  }
}

async function logout() {
  try {
    if (firebaseUnsubscribe) firebaseUnsubscribe();
    firebaseUnsubscribe = null;

    await signOut(getFirebaseAuth());
  } catch (error) {
    showMessage(error.message, "error");
  }
}

onAuthStateChanged(getFirebaseAuth(), user => {
  currentUser = user;

  if (user) {
    if ($("loginPanel")) $("loginPanel").classList.add("hidden");
    if ($("dashboard")) $("dashboard").classList.remove("hidden");

    connect();
  } else {
    if ($("loginPanel")) $("loginPanel").classList.remove("hidden");
    if ($("dashboard")) $("dashboard").classList.add("hidden");

    if (firebaseUnsubscribe) firebaseUnsubscribe();
    firebaseUnsubscribe = null;
  }
});

/* =========================================
   EVENT LISTENERS
========================================= */

$("loginForm")?.addEventListener("submit", login);
$("logoutBtn")?.addEventListener("click", logout);

$("saveMatchSettingsBtn")?.addEventListener("click", saveMatchSettings);

$("scoreAPlus")?.addEventListener("click", () => changeScore("A", 1));
$("scoreAMinus")?.addEventListener("click", () => changeScore("A", -1));
$("scoreBPlus")?.addEventListener("click", () => changeScore("B", 1));
$("scoreBMinus")?.addEventListener("click", () => changeScore("B", -1));

$("timerStart")?.addEventListener("click", startTimer);
$("timerPause")?.addEventListener("click", pauseTimer);
$("timerReset")?.addEventListener("click", resetTimer);

$("sportSelect")?.addEventListener("change", async event => {
  state.settings.sport = event.target.value;
  renderSportFields();

  try {
    await save(`${SETTINGS}/sport`, state.settings.sport);
  } catch (error) {
    showMessage(error.message, "error");
  }
});

$("saveSportDataBtn")?.addEventListener("click", saveSportData);

$("sportControls")?.addEventListener("click", event => {
  const button = event.target.closest("[data-sport-action]");
  if (!button) return;

  sportAction(button.dataset.sportAction);
});

$("addEventBtn")?.addEventListener("click", addEvent);
$("saveBroadcastBtn")?.addEventListener("click", saveBroadcastDetails);

$("eventHistory")?.addEventListener("click", event => {
  const button = event.target.closest("[data-delete-event]");
  if (button) deleteEvent(button.dataset.deleteEvent);
});

$("graphicsList")?.addEventListener("click", event => {
  const button = event.target.closest("[data-edit-graphic]");
  if (button) loadGraphic(button.dataset.editGraphic);
});

$("graphicsList")?.addEventListener("change", event => {
  const checkbox = event.target.closest("[data-graphic-visible]");
  if (checkbox) {
    setGraphicVisibility(checkbox.dataset.graphicVisible, checkbox.checked);
  }
});

$("graphicSelect")?.addEventListener("change", event => {
  loadGraphic(event.target.value);
});

$("graphicBgColor")?.addEventListener("input", event => {
  $("graphicBgHex").value = event.target.value;
});

$("graphicTextColor")?.addEventListener("input", event => {
  $("graphicTextHex").value = event.target.value;
});

$("graphicBgHex")?.addEventListener("change", event => {
  if (/^#[0-9a-f]{6}$/i.test(event.target.value)) {
    $("graphicBgColor").value = event.target.value;
  }
});

$("graphicTextHex")?.addEventListener("change", event => {
  if (/^#[0-9a-f]{6}$/i.test(event.target.value)) {
    $("graphicTextColor").value = event.target.value;
  }
});

$("applyGraphicBtn")?.addEventListener("click", applyGraphic);
$("resetGraphicBtn")?.addEventListener("click", resetGraphic);
$("saveAllGraphicsBtn")?.addEventListener("click", saveAllGraphics);

$("masterGraphics")?.addEventListener("change", event => {
  setMasterGraphics(event.target.checked);
});

$("undoBtn")?.addEventListener("click", undoLastAction);
$("resetMatchBtn")?.addEventListener("click", resetMatch);
$("deleteMatchBtn")?.addEventListener("click", deleteMatch);
$("masterResetBtn")?.addEventListener("click", masterReset);

$("matchHistory")?.addEventListener("click", event => {
  const button = event.target.closest("[data-load-match]");
  if (button) loadMatch(button.dataset.loadMatch);
});

$("openOverlayBtn")?.addEventListener("click", () => {
  window.open("overlay.html", "_blank");
});

$("openOverlayBtn2")?.addEventListener("click", () => {
  window.open("overlay.html", "_blank");
});

$("refreshPreviewBtn")?.addEventListener("click", () => {
  const frame = $("overlayPreview");
  if (frame) frame.src = "overlay.html?preview=1";
});

/* =========================================
   IMAGE PREVIEWS
========================================= */

[
  ["teamALogo", "teamAPreview"],
  ["teamBLogo", "teamBPreview"],
  ["vsdLogoUrl", "vsdLogoPreview"],
  ["tournamentLogoUrl", "tournamentLogoPreview"],
  ["sponsorLogoUrl", "sponsorLogoPreview"]
].forEach(([inputId, imageId]) => {
  $(inputId)?.addEventListener("input", event => {
    safeImage(imageId, event.target.value.trim());
  });
});

/* =========================================
   TIMER DISPLAY
========================================= */

timerInterval = setInterval(() => {
  renderTimer();
}, 500);

/* =========================================
   PREVIEW MESSAGE
========================================= */

window.addEventListener("message", async event => {
  if (event.origin !== location.origin) return;

  const message = event.data || {};

  if (message.type === "VSD_LAYOUT_CHANGED" && message.key && message.layout) {
    try {
      state.layout ||= structuredClone(DEFAULT_LAYOUT);
      state.layout[message.key] = message.layout;

      await save(`${LAYOUT}/${message.key}`, message.layout);
      renderGraphics();
    } catch (error) {
      showMessage(error.message, "error");
    }
  }
});

/* =========================================
   INITIAL UI
========================================= */

renderGraphics();
loadGraphic("scoreboard");
