
import {
  getFirebaseAuth,
  getBroadcastDatabase,
  getBroadcastRef,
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
   Main dashboard controller
========================================= */

const $ = id => document.getElementById(id);

const auth = getFirebaseAuth();
const db = getBroadcastDatabase();
const rootRef = getBroadcastRef();

let current = null;
let currentLayout = null;
let unsubscribe = null;
let timerInterval = null;
let lastSnapshot = null;
let currentMatchId = null;
let isFirstLoad = true;

const DEFAULT_LAYOUT = {
  scoreboard: {
    x: 3, y: 5, width: 48, height: 16,
    opacity: 100, fontSize: 24,
    bg: "#101820", color: "#ffffff", visible: true
  },
  teamAEvents: {
    x: 3, y: 23, width: 22, height: 8,
    opacity: 100, fontSize: 16,
    bg: "#101820", color: "#ffffff", visible: true
  },
  teamBEvents: {
    x: 27, y: 23, width: 22, height: 8,
    opacity: 100, fontSize: 16,
    bg: "#101820", color: "#ffffff", visible: true
  },
  vsdLogo: {
    x: 88, y: 4, width: 9, height: 12,
    opacity: 100, fontSize: 18,
    bg: "#101820", color: "#ffffff", visible: true
  },
  commentators: {
    x: 3, y: 84, width: 30, height: 8,
    opacity: 100, fontSize: 16,
    bg: "#101820", color: "#ffffff", visible: true
  },
  ticker: {
    x: 0, y: 94, width: 100, height: 6,
    opacity: 100, fontSize: 16,
    bg: "#101820", color: "#ffffff", visible: true
  },
  sponsor: {
    x: 78, y: 78, width: 19, height: 14,
    opacity: 100, fontSize: 16,
    bg: "#101820", color: "#ffffff", visible: true
  },
  alert: {
    x: 30, y: 35, width: 40, height: 13,
    opacity: 100, fontSize: 28,
    bg: "#d71920", color: "#ffffff", visible: true
  },
  stats: {
    x: 75, y: 5, width: 22, height: 25,
    opacity: 100, fontSize: 16,
    bg: "#101820", color: "#ffffff", visible: true
  },
  lowerThird: {
    x: 3, y: 72, width: 55, height: 9,
    opacity: 100, fontSize: 20,
    bg: "#101820", color: "#ffffff", visible: true
  }
};

const GRAPHICS = [
  ["scoreboard", "Main Scoreboard"],
  ["teamAEvents", "Team A Events"],
  ["teamBEvents", "Team B Events"],
  ["vsdLogo", "VSD Logo"],
  ["commentators", "Commentators"],
  ["ticker", "Scrolling Ticker"],
  ["sponsor", "Sponsor"],
  ["alert", "Event Alert"],
  ["stats", "Match Statistics"],
  ["lowerThird", "Lower Third"]
];

const DEFAULT_SETTINGS = {
  sport: "football",
  tournament: "",
  matchTitle: "",
  venue: "",
  period: "1st Half",
  timer: 0,
  timerState: {
    running: false,
    baseSeconds: 0,
    startedAt: null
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
};

const DEFAULT_SPORT_DATA = {
  football: {
    half: "1st Half",
    yellowA: 0,
    redA: 0,
    yellowB: 0,
    redB: 0
  },
  cricket: {
    format: "T20",
    innings: 1,
    battingTeam: "A",
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    oversLimit: 20,
    extras: 0,
    wides: 0,
    noBalls: 0,
    byes: 0,
    legByes: 0,
    fours: 0,
    sixes: 0,
    target: 0,
    striker: "",
    nonStriker: "",
    bowler: "",
    recentBalls: []
  },
  kabaddi: {
    raidTimer: 30,
    raidPointsA: 0,
    raidPointsB: 0,
    tacklePointsA: 0,
    tacklePointsB: 0,
    bonusA: 0,
    bonusB: 0,
    allOutA: 0,
    allOutB: 0
  },
  volleyball: {
    setsA: 0,
    setsB: 0,
    pointsA: 0,
    pointsB: 0,
    currentSet: 1,
    serving: "A"
  },
  basketball: {
    quarter: 1,
    foulsA: 0,
    foulsB: 0,
    shotClock: 24
  },
  badminton: {
    game: 1,
    serving: "A"
  },
  hockey: {
    period: 1,
    penaltyA: 0,
    penaltyB: 0
  },
  esports: {
    round: 1,
    map: "",
    status: "LIVE"
  },
  general: {
    round: "",
    status: "LIVE"
  },
  custom: {
    label1: "DETAIL 1",
    value1: "",
    label2: "DETAIL 2",
    value2: ""
  }
};

const clone = value => JSON.parse(JSON.stringify(value));

function defaultState() {
  return {
    settings: clone(DEFAULT_SETTINGS),
    sportData: clone(DEFAULT_SPORT_DATA),
    events: {},
    updatedAt: Date.now()
  };
}

function currentData() {
  return current || defaultState();
}

function settings() {
  return currentData().settings || clone(DEFAULT_SETTINGS);
}

function sportData() {
  const sport = settings().sport || "football";
  return currentData().sportData?.[sport] ||
    clone(DEFAULT_SPORT_DATA[sport] || {});
}

function path(name = "") {
  return name
    ? `current/${name}`
    : "current";
}

function status(message, type = "") {
  const el = $("connectionStatus");
  if (el) {
    el.textContent = message;
    el.className = "connection-status " + type;
  }
}

function loginMessage(message) {
  const el = $("loginMessage");
  if (el) el.textContent = message;
}

function notify(message) {
  const el = $("connectionStatus");
  if (!el) return;
  el.textContent = message;
  el.className = "connection-status connected";
  setTimeout(() => {
    if (el.textContent === message) {
      el.textContent = "Firebase Connected";
    }
  }, 2500);
}

async function save(name, value) {
  if (!auth.currentUser) {
    throw new Error("Please login first.");
  }

  await set(
    (await import("https://www.gstatic.com/firebasejs/11.1.0/firebase-database.js"))
      .ref(db, `vsd_broadcast_v2/${name}`),
    value
  );
}

async function updateAt(name, value) {
  if (!auth.currentUser) {
    throw new Error("Please login first.");
  }

  const firebaseModule = await import(
    "https://www.gstatic.com/firebasejs/11.1.0/firebase-database.js"
  );

  await update(
    firebaseModule.ref(db, `vsd_broadcast_v2/${name}`),
    value
  );
}

async function removeAt(name) {
  if (!auth.currentUser) {
    throw new Error("Please login first.");
  }

  const firebaseModule = await import(
    "https://www.gstatic.com/firebasejs/11.1.0/firebase-database.js"
  );

  await remove(
    firebaseModule.ref(db, `vsd_broadcast_v2/${name}`)
  );
}

function fieldValue(id) {
  return $(id)?.value?.trim() ?? "";
}

function setValue(id, value) {
  const el = $(id);
  if (!el || document.activeElement === el) return;
  el.value = value ?? "";
}

function safeImage(id, url) {
  const img = $(id);
  if (!img) return;

  if (url && /^https:\/\//i.test(url)) {
    img.src = url;
    img.style.display = "block";
    img.onerror = () => {
      img.style.display = "none";
    };
  } else {
    img.removeAttribute("src");
    img.style.display = "none";
  }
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

function getTimerSeconds() {
  const timer = settings().timerState || {};
  if (timer.running && timer.startedAt) {
    return Math.max(
      0,
      Number(timer.baseSeconds || 0) +
      Math.floor((Date.now() - timer.startedAt) / 1000)
    );
  }
  return Number(timer.baseSeconds ?? settings().timer ?? 0);
}

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function renderTimer() {
  const el = $("timerDisplay");
  if (el) el.textContent = formatTime(getTimerSeconds());
}

function populateForm() {
  const s = settings();

  setValue("sportSelect", s.sport);
  setValue("tournamentName", s.tournament);
  setValue("matchTitle", s.matchTitle);
  setValue("venue", s.venue);
  setValue("matchPeriod", s.period);

  setValue("teamAName", s.teamA?.name);
  setValue("teamAColor", s.teamA?.color || "#e53935");
  setValue("teamALogo", s.teamA?.logo);

  setValue("teamBName", s.teamB?.name);
  setValue("teamBColor", s.teamB?.color || "#1565c0");
  setValue("teamBLogo", s.teamB?.logo);

  setValue("vsdLogoUrl", s.vsdLogoUrl);
  setValue("tournamentLogoUrl", s.tournamentLogoUrl);

  setValue("commentator1", s.commentator1);
  setValue("commentator2", s.commentator2);
  setValue("tickerText", s.ticker);
  setValue("sponsorName", s.sponsor);
  setValue("sponsorLogoUrl", s.sponsorLogoUrl);
  setValue("lowerThirdText", s.lowerThird);
  setValue("eventAlertText", s.alert);

  const master = $("masterGraphics");
  if (master) master.checked = s.graphicsEnabled !== false;

  safeImage("teamAPreview", s.teamA?.logo);
  safeImage("teamBPreview", s.teamB?.logo);
  safeImage("vsdLogoPreview", s.vsdLogoUrl);
  safeImage("tournamentLogoPreview", s.tournamentLogoUrl);
  safeImage("sponsorLogoPreview", s.sponsorLogoUrl);

  const id = $("matchId");
  if (id) id.value = currentMatchId || "Current Match";

  const nameA = $("scoreTeamAName");
  const nameB = $("scoreTeamBName");
  if (nameA) nameA.textContent = s.teamA?.name || "TEAM A";
  if (nameB) nameB.textContent = s.teamB?.name || "TEAM B";

  const scoreA = $("scoreADisplay");
  const scoreB = $("scoreBDisplay");
  if (scoreA) scoreA.textContent = s.teamA?.score ?? 0;
  if (scoreB) scoreB.textContent = s.teamB?.score ?? 0;

  renderTimer();
}

function render() {
  populateForm();
  renderSportFields();
  renderEvents();
  renderGraphics();
  renderMatches();
}

async function saveMatchSettings() {
  const old = settings();

  const next = {
    ...old,
    sport: fieldValue("sportSelect") || "football",
    tournament: fieldValue("tournamentName"),
    matchTitle: fieldValue("matchTitle"),
    venue: fieldValue("venue"),
    period: fieldValue("matchPeriod"),
    teamA: {
      ...old.teamA,
      name: fieldValue("teamAName") || "TEAM A",
      color: fieldValue("teamAColor") || "#e53935",
      logo: fieldValue("teamALogo")
    },
    teamB: {
      ...old.teamB,
      name: fieldValue("teamBName") || "TEAM B",
      color: fieldValue("teamBColor") || "#1565c0",
      logo: fieldValue("teamBLogo")
    },
    vsdLogoUrl: fieldValue("vsdLogoUrl"),
    tournamentLogoUrl: fieldValue("tournamentLogoUrl")
  };

  const sport = next.sport;
  const data = currentData();

  if (!data.sportData) data.sportData = {};
  if (!data.sportData[sport]) {
    data.sportData[sport] = clone(DEFAULT_SPORT_DATA[sport] || {});
  }

  await save("current", {
    ...data,
    settings: next,
    updatedAt: Date.now()
  });

  if (!currentMatchId) {
    currentMatchId = push(
      (await import("https://www.gstatic.com/firebasejs/11.1.0/firebase-database.js"))
        .ref(db, "vsd_broadcast_v2/matches")
    ).key;
  }

  await save(`matches/${currentMatchId}`, {
    info: {
      id: currentMatchId,
      title: next.matchTitle,
      tournament: next.tournament,
      sport: next.sport,
      teamA: next.teamA.name,
      teamB: next.teamB.name,
      savedAt: Date.now()
    },
    state: {
      ...data,
      settings: next,
      updatedAt: Date.now()
    }
  });

  await save("currentMatchId", currentMatchId);
  notify("Match settings saved");
}

async function changeScore(team, amount) {
  const s = settings();
  const key = team === "A" ? "teamA" : "teamB";
  const updated = {
    ...s,
    [key]: {
      ...s[key],
      score: Math.max(0, Number(s[key]?.score || 0) + amount)
    }
  };

  await updateAt("current/settings", updated);
}

async function startTimer() {
  const timer = settings().timerState || {};
  if (timer.running) return;

  await updateAt("current/settings/timerState", {
    running: true,
    baseSeconds: getTimerSeconds(),
    startedAt: Date.now()
  });

  notify("Timer started");
}

async function pauseTimer() {
  const seconds = getTimerSeconds();

  await updateAt("current/settings", {
    ...settings(),
    timer: seconds,
    timerState: {
      running: false,
      baseSeconds: seconds,
      startedAt: null
    }
  });

  notify("Timer paused");
}

async function resetTimer() {
  await updateAt("current/settings", {
    ...settings(),
    timer: 0,
    timerState: {
      running: false,
      baseSeconds: 0,
      startedAt: null
    }
  });

  notify("Timer reset");
}

function renderSportFields() {
  const box = $("sportControls");
  if (!box) return;

  const sport = settings().sport || "football";
  const d = sportData();

  if (sport === "football") {
    box.innerHTML = `
      <h3>⚽ FOOTBALL CONTROLS</h3>
      <div class="form-grid">
        <div>
          <label>Match Half</label>
          <select id="footballHalf">
            <option>1st Half</option>
            <option>Half Time</option>
            <option>2nd Half</option>
            <option>Extra Time</option>
            <option>Penalty Shootout</option>
            <option>Full Time</option>
          </select>
        </div>
      </div>
      <div class="button-row">
        <button class="positive-action" data-action="goalA">TEAM A GOAL +1</button>
        <button class="positive-action" data-action="goalB">TEAM B GOAL +1</button>
        <button data-action="yellowA">A YELLOW CARD</button>
        <button data-action="yellowB">B YELLOW CARD</button>
        <button class="negative-action" data-action="redA">A RED CARD</button>
        <button class="negative-action" data-action="redB">B RED CARD</button>
        <button data-action="subA">A SUBSTITUTION</button>
        <button data-action="subB">B SUBSTITUTION</button>
      </div>
      <p>A: Yellow ${d.yellowA || 0} · Red ${d.redA || 0}</p>
      <p>B: Yellow ${d.yellowB || 0} · Red ${d.redB || 0}</p>
    `;
    $("footballHalf").value = d.half || "1st Half";
  }

  else if (sport === "cricket") {
    box.innerHTML = `
      <h3>🏏 CRICKET SCORE CONTROL</h3>
      <div class="form-grid">
        <div>
          <label>Format</label>
          <select id="cricketFormat">
            <option>T10</option>
            <option>T20</option>
            <option>ODI</option>
            <option>Test</option>
          </select>
        </div>
        <div>
          <label>Batting Team</label>
          <select id="battingTeam">
            <option value="A">Team A</option>
            <option value="B">Team B</option>
          </select>
        </div>
        <div>
          <label>Innings</label>
          <select id="cricketInnings">
            <option value="1">1st Innings</option>
            <option value="2">2nd Innings</option>
            <option value="3">3rd Innings</option>
            <option value="4">4th Innings</option>
          </select>
        </div>
        <div>
          <label>Overs Limit</label>
          <input id="oversLimit" type="number" min="1" value="${Number(d.oversLimit || 20)}">
        </div>
        <div>
          <label>Target</label>
          <input id="cricketTarget" type="number" min="0" value="${Number(d.target || 0)}">
        </div>
        <div>
          <label>Striker</label>
          <input id="cricketStriker" value="${escapeHTML(d.striker || "")}" placeholder="Batsman">
        </div>
        <div>
          <label>Non-Striker</label>
          <input id="cricketNonStriker" value="${escapeHTML(d.nonStriker || "")}" placeholder="Batsman">
        </div>
        <div>
          <label>Bowler</label>
          <input id="cricketBowler" value="${escapeHTML(d.bowler || "")}" placeholder="Bowler">
        </div>
      </div>

      <div class="cricket-summary">
        <strong id="cricketScoreSummary">
          ${Number(d.runs || 0)}/${Number(d.wickets || 0)}
        </strong>
        <span id="cricketOversSummary">
          ${Math.floor(Number(d.legalBalls || 0) / 6)}.${Number(d.legalBalls || 0) % 6} Overs
        </span>
      </div>

      <div class="button-row">
        <button class="positive-action" data-action="cr1">+1 RUN</button>
        <button class="positive-action" data-action="cr2">+2 RUNS</button>
        <button class="positive-action" data-action="cr3">+3 RUNS</button>
        <button class="positive-action" data-action="cr4">FOUR</button>
        <button class="positive-action" data-action="cr6">SIX</button>
        <button data-action="crWide">WIDE</button>
        <button data-action="crNoBall">NO BALL</button>
        <button data-action="crBye">BYE</button>
        <button data-action="crLegBye">LEG BYE</button>
        <button class="negative-action" data-action="crWicket">WICKET</button>
        <button data-action="crDot">DOT BALL</button>
      </div>

      <div class="cricket-summary">
        <p>Extras: ${Number(d.extras || 0)}</p>
        <p>Wides: ${Number(d.wides || 0)} · No Balls: ${Number(d.noBalls || 0)}</p>
        <p>Fours: ${Number(d.fours || 0)} · Sixes: ${Number(d.sixes || 0)}</p>
        <p>Target: ${Number(d.target || 0)}</p>
      </div>

      <div class="button-row">
        <button data-action="crSavePlayers">SAVE PLAYERS / INNINGS</button>
        <button data-action="crNewInnings">NEXT INNINGS</button>
      </div>
    `;
    $("cricketFormat").value = d.format || "T20";
    $("battingTeam").value = d.battingTeam || "A";
    $("cricketInnings").value = String(d.innings || 1);
  }

  else if (sport === "kabaddi") {
    box.innerHTML = `
      <h3>🤼 KABADDI CONTROLS</h3>
      <div class="form-grid">
        <div>
          <label>Raid Timer (seconds)</label>
          <input id="raidTimerValue" type="number" value="${Number(d.raidTimer || 30)}">
        </div>
      </div>
      <div class="button-row">
        <button data-action="raidA">A RAID POINT</button>
        <button data-action="raidB">B RAID POINT</button>
        <button data-action="tackleA">A TACKLE POINT</button>
        <button data-action="tackleB">B TACKLE POINT</button>
        <button data-action="bonusA">A BONUS</button>
        <button data-action="bonusB">B BONUS</button>
        <button data-action="alloutA">A ALL OUT</button>
        <button data-action="alloutB">B ALL OUT</button>
      </div>
      <p>A Raid: ${d.raidPointsA || 0} · B Raid: ${d.raidPointsB || 0}</p>
      <p>A Tackle: ${d.tacklePointsA || 0} · B Tackle: ${d.tacklePointsB || 0}</p>
    `;
  }

  else if (sport === "volleyball") {
    box.innerHTML = `
      <h3>🏐 VOLLEYBALL CONTROLS</h3>
      <p>Current Set: ${d.currentSet || 1}</p>
      <p>Sets: A ${d.setsA || 0} - ${d.setsB || 0}</p>
      <div class="button-row">
        <button data-action="volPointA">A POINT +1</button>
        <button data-action="volPointB">B POINT +1</button>
        <button data-action="volSetA">A WINS SET</button>
        <button data-action="volSetB">B WINS SET</button>
        <button data-action="volServeA">A SERVE</button>
        <button data-action="volServeB">B SERVE</button>
      </div>
      <p>Serving: Team ${d.serving || "A"}</p>
    `;
  }

  else if (sport === "basketball") {
    box.innerHTML = `
      <h3>🏀 BASKETBALL CONTROLS</h3>
      <p>Quarter: ${d.quarter || 1} · Shot Clock: ${d.shotClock || 24}s</p>
      <div class="button-row">
        <button data-action="basket2A">A +2</button>
        <button data-action="basket3A">A +3</button>
        <button data-action="basket1A">A FREE THROW</button>
        <button data-action="basket2B">B +2</button>
        <button data-action="basket3B">B +3</button>
        <button data-action="basket1B">B FREE THROW</button>
        <button data-action="foulA">A FOUL</button>
        <button data-action="foulB">B FOUL</button>
        <button data-action="nextQuarter">NEXT QUARTER</button>
      </div>
    `;
  }

  else if (sport === "badminton") {
    box.innerHTML = `
      <h3>🏸 BADMINTON CONTROLS</h3>
      <p>Game: ${d.game || 1} · Serving: Team ${d.serving || "A"}</p>
      <div class="button-row">
        <button data-action="badPointA">A POINT</button>
        <button data-action="badPointB">B POINT</button>
        <button data-action="badGameA">A WINS GAME</button>
        <button data-action="badGameB">B WINS GAME</button>
        <button data-action="badServeA">A SERVE</button>
        <button data-action="badServeB">B SERVE</button>
      </div>
    `;
  }

  else if (sport === "hockey") {
    box.innerHTML = `
      <h3>🏑 HOCKEY CONTROLS</h3>
      <p>Period: ${d.period || 1}</p>
      <div class="button-row">
        <button data-action="hockeyGoalA">A GOAL</button>
        <button data-action="hockeyGoalB">B GOAL</button>
        <button data-action="hockeyPenaltyA">A PENALTY</button>
        <button data-action="hockeyPenaltyB">B PENALTY</button>
        <button data-action="hockeyNextPeriod">NEXT PERIOD</button>
      </div>
    `;
  }

  else if (sport === "esports") {
    box.innerHTML = `
      <h3>🎮 ESPORTS CONTROLS</h3>
      <div class="form-grid">
        <div>
          <label>Map Name</label>
          <input id="esportMap" value="${escapeHTML(d.map || "")}">
        </div>
        <div>
          <label>Round</label>
          <input id="esportRound" type="number" value="${Number(d.round || 1)}">
        </div>
        <div>
          <label>Status</label>
          <select id="esportStatus">
            <option>LIVE</option>
            <option>PAUSED</option>
            <option>FINISHED</option>
          </select>
        </div>
      </div>
      <button data-action="saveEsports">SAVE ESPORTS DETAILS</button>
    `;
    $("esportStatus").value = d.status || "LIVE";
  }

  else if (sport === "general" || sport === "custom") {
    box.innerHTML = `
      <h3>📊 ${sport.toUpperCase()} CONTROLS</h3>
      <div class="form-grid">
        <div>
          <label>Round / Stage</label>
          <input id="generalRound" value="${escapeHTML(d.round || "")}">
        </div>
        <div>
          <label>Status</label>
          <input id="generalStatus" value="${escapeHTML(d.status || "LIVE")}">
        </div>
      </div>
      <button data-action="saveGeneral">SAVE DETAILS</button>
    `;
  }

  const half = $("footballHalf");
  if (half) {
    half.addEventListener("change", () => {
      updateSportData({ half: half.value });
    });
  }
}

async function updateSportData(changes) {
  const sport = settings().sport || "football";
  const old = sportData();

  await updateAt(`current/sportData/${sport}`, {
    ...old,
    ...changes
  });
}

async function cricketAction(action) {
  const d = { ...sportData() };
  const batting = d.battingTeam || "A";
  const teamKey = batting === "A" ? "teamA" : "teamB";
  const s = settings();
  const legal = () => {
    d.legalBalls = Number(d.legalBalls || 0) + 1;
  };

  let runs = 0;
  let ball = true;
  let label = "";

  switch (action) {
    case "cr1": runs = 1; label = "1"; break;
    case "cr2": runs = 2; label = "2"; break;
    case "cr3": runs = 3; label = "3"; break;
    case "cr4": runs = 4; d.fours = (d.fours || 0) + 1; label = "4"; break;
    case "cr6": runs = 6; d.sixes = (d.sixes || 0) + 1; label = "6"; break;
    case "crWide":
      runs = 1; ball = false;
      d.wides = (d.wides || 0) + 1;
      d.extras = (d.extras || 0) + 1;
      label = "Wd";
      break;
    case "crNoBall":
      runs = 1; ball = false;
      d.noBalls = (d.noBalls || 0) + 1;
      d.extras = (d.extras || 0) + 1;
      label = "Nb";
      break;
    case "crBye":
      runs = 1;
      d.byes = (d.byes || 0) + 1;
      d.extras = (d.extras || 0) + 1;
      label = "B";
      break;
    case "crLegBye":
      runs = 1;
      d.legByes = (d.legByes || 0) + 1;
      d.extras = (d.extras || 0) + 1;
      label = "Lb";
      break;
    case "crWicket":
      d.wickets = Math.min(10, Number(d.wickets || 0) + 1);
      legal();
      label = "W";
      break;
    case "crDot":
      legal();
      label = "0";
      break;
  }

  if (runs > 0) {
    d.runs = Number(d.runs || 0) + runs;
    s[teamKey] = {
      ...s[teamKey],
      score: d.runs
    };
  }

  if (action !== "crWicket" && action !== "crDot" && ball) {
    legal();
  }

  d.recentBalls = [
    ...(d.recentBalls || []),
    label
  ].slice(-12);

  await save("current", {
    ...currentData(),
    settings: s,
    sportData: {
      ...currentData().sportData,
      cricket: d
    },
    updatedAt: Date.now()
  });

  await addEventRecord({
    team: batting,
    type: label === "W" ? "Wicket" : `Cricket ${label}`,
    player: d.striker || "",
    minute: `${Math.floor(d.legalBalls / 6)}.${d.legalBalls % 6}`,
    description: label
  });

  notify("Cricket score updated");
}

async function saveCricketPlayers() {
  const d = {
    ...sportData(),
    format: fieldValue("cricketFormat"),
    battingTeam: fieldValue("battingTeam"),
    innings: Number(fieldValue("cricketInnings") || 1),
    oversLimit: Number(fieldValue("oversLimit") || 20),
    target: Number(fieldValue("cricketTarget") || 0),
    striker: fieldValue("cricketStriker"),
    nonStriker: fieldValue("cricketNonStriker"),
    bowler: fieldValue("cricketBowler")
  };

  await updateSportData(d);
  notify("Cricket details saved");
}

async function nextCricketInnings() {
  const d = sportData();
  const nextInnings = Math.min(4, Number(d.innings || 1) + 1);
  const battingTeam = d.battingTeam === "A" ? "B" : "A";

  const newData = {
    ...d,
    innings: nextInnings,
    battingTeam,
    target: Number(d.runs || 0) + 1,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: 0,
    wides: 0,
    noBalls: 0,
    byes: 0,
    legByes: 0,
    fours: 0,
    sixes: 0,
    recentBalls: []
  };

  const s = settings();
  s[battingTeam === "A" ? "teamA" : "teamB"].score = 0;

  await save("current", {
    ...currentData(),
    settings: s,
    sportData: {
      ...currentData().sportData,
      cricket: newData
    }
  });

  notify("Next innings started");
}

async function addEventRecord(event) {
  const eventRef = push(
    (await import("https://www.gstatic.com/firebasejs/11.1.0/firebase-database.js"))
      .ref(db, "vsd_broadcast_v2/current/events")
  );

  await set(eventRef, {
    ...event,
    id: eventRef.key,
    createdAt: Date.now()
  });
}

async function addEvent() {
  const team = fieldValue("eventTeam");
  const type = fieldValue("eventType");
  const player = fieldValue("eventPlayer");
  const minute = fieldValue("eventMinute");
  const description = fieldValue("eventDescription");

  await addEventRecord({
    team,
    type,
    player,
    minute,
    description
  });

  if (type === "Goal" || type === "Penalty Goal") {
    if (team === "A" || team === "B") {
      await changeScore(team, 1);
    }
  }

  if (type === "Own Goal") {
    if (team === "A") await changeScore("B", 1);
    if (team === "B") await changeScore("A", 1);
  }

  const alertText = type + (player ? ` - ${player}` : "");
  await updateAt("current/settings", {
    ...settings(),
    alert: alertText,
    alertUntil: Date.now() + 5000
  });

  setValue("eventPlayer", "");
  setValue("eventMinute", "");
  setValue("eventDescription", "");

  notify("Event added");
}

function renderEvents() {
  const box = $("eventHistory");
  if (!box) return;

  const events = Object.values(currentData().events || {})
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));

  if (!events.length) {
    box.textContent = "No events yet.";
    return;
  }

  box.innerHTML = events.slice(0, 40).map(event => `
    <div class="event-item">
      <div>
        <strong>${escapeHTML(event.type || "Event")}</strong>
        <small>
          Team ${escapeHTML(event.team || "")}
          ${event.player ? " · " + escapeHTML(event.player) : ""}
          ${event.minute ? " · " + escapeHTML(event.minute) : ""}
        </small>
        <small>${escapeHTML(event.description || "")}</small>
      </div>
    </div>
  `).join("");
}

async function renderGraphics() {
  const box = $("graphicsList");
  if (!box) return;

  const layout = currentLayout || DEFAULT_LAYOUT;

  box.innerHTML = GRAPHICS.map(([key, title]) => `
    <div class="graphic-item">
      <label>
        <input type="checkbox" data-graphic="${key}"
          ${layout[key]?.visible !== false ? "checked" : ""}>
        ${title}
      </label>
      <button type="button" data-edit-graphic="${key}">EDIT</button>
    </div>
  `).join("");

  box.querySelectorAll("[data-graphic]").forEach(input => {
    input.addEventListener("change", async () => {
      const key = input.dataset.graphic;
      const old = currentLayout?.[key] || clone(DEFAULT_LAYOUT[key]);
      await updateAt(`layout/${key}`, {
        ...old,
        visible: input.checked
      });
    });
  });

  box.querySelectorAll("[data-edit-graphic]").forEach(button => {
    button.addEventListener("click", () => {
      $("graphicSelect").value = button.dataset.editGraphic;
      loadGraphic();
    });
  });
}

function loadGraphic() {
  const key = fieldValue("graphicSelect");
  const item = currentLayout?.[key] || clone(DEFAULT_LAYOUT[key]);
  if (!item) return;

  setValue("graphicX", item.x);
  setValue("graphicY", item.y);
  setValue("graphicWidth", item.width);
  setValue("graphicHeight", item.height);
  setValue("graphicOpacity", item.opacity);
  setValue("graphicFontSize", item.fontSize);
  setValue("graphicBgColor", item.bg || "#101820");
  setValue("graphicBgHex", item.bg || "#101820");
  setValue("graphicTextColor", item.color || "#ffffff");
  setValue("graphicTextHex", item.color || "#ffffff");
}

async function applyGraphic() {
  const key = fieldValue("graphicSelect");
  const old = currentLayout?.[key] || clone(DEFAULT_LAYOUT[key]);

  const next = {
    ...old,
    x: Number(fieldValue("graphicX") || 0),
    y: Number(fieldValue("graphicY") || 0),
    width: Number(fieldValue("graphicWidth") || 20),
    height: Number(fieldValue("graphicHeight") || 10),
    opacity: Number(fieldValue("graphicOpacity") || 100),
    fontSize: Number(fieldValue("graphicFontSize") || 16),
    bg: fieldValue("graphicBgHex") || fieldValue("graphicBgColor"),
    color: fieldValue("graphicTextHex") || fieldValue("graphicTextColor")
  };

  await updateAt(`layout/${key}`, next);
  notify("Graphic updated");
}

async function resetGraphic() {
  const key = fieldValue("graphicSelect");
  await updateAt(`layout/${key}`, clone(DEFAULT_LAYOUT[key]));
  loadGraphic();
  notify("Graphic reset");
}

async function saveAllGraphics() {
  await save("layout", currentLayout || clone(DEFAULT_LAYOUT));
  notify("All graphics saved");
}

async function saveBroadcastDetails() {
  await updateAt("current/settings", {
    ...settings(),
    commentator1: fieldValue("commentator1"),
    commentator2: fieldValue("commentator2"),
    ticker: fieldValue("tickerText"),
    sponsor: fieldValue("sponsorName"),
    sponsorLogoUrl: fieldValue("sponsorLogoUrl"),
    lowerThird: fieldValue("lowerThirdText"),
    alert: fieldValue("eventAlertText"),
    tournamentLogoUrl: fieldValue("tournamentLogoUrl")
  });

  notify("Broadcast details saved");
}

async function renderMatches() {
  const box = $("matchHistory");
  if (!box) return;

  const matches = currentData().matches || {};
  const rootMatches = await get(
    (await import("https://www.gstatic.com/firebasejs/11.1.0/firebase-database.js"))
      .ref(db, "vsd_broadcast_v2/matches")
  ).catch(() => null);

  const data = rootMatches?.exists() ? rootMatches.val() : matches;
  const entries = Object.entries(data || {})
    .sort((a, b) =>
      Number(b[1]?.info?.savedAt || 0) -
      Number(a[1]?.info?.savedAt || 0)
    );

  if (!entries.length) {
    box.textContent = "No saved matches.";
    return;
  }

  box.innerHTML = entries.map(([id, match]) => `
    <div class="match-item">
      <div>
        <strong>${escapeHTML(match.info?.title || "Untitled Match")}</strong>
        <small>
          ${escapeHTML(match.info?.sport || "")}
          · ${escapeHTML(match.info?.teamA || "Team A")}
          vs ${escapeHTML(match.info?.teamB || "Team B")}
        </small>
      </div>
      <button type="button" data-load-match="${escapeHTML(id)}">LOAD</button>
    </div>
  `).join("");

  box.querySelectorAll("[data-load-match]").forEach(button => {
    button.addEventListener("click", () => loadMatch(button.dataset.loadMatch));
  });
}

async function loadMatch(id) {
  const snapshot = await get(
    (await import("https://www.gstatic.com/firebasejs/11.1.0/firebase-database.js"))
      .ref(db, `vsd_broadcast_v2/matches/${id}`)
  );

  if (!snapshot.exists()) {
    notify("Match not found");
    return;
  }

  const match = snapshot.val();
  currentMatchId = id;

  await save("current", match.state || defaultState());
  await save("currentMatchId", id);

  if (match.state?.layout) {
    await save("layout", match.state.layout);
  }

  notify("Match loaded");
}

async function undoLastAction() {
  if (!lastSnapshot) {
    notify("No recent action to undo");
    return;
  }

  await save("current", lastSnapshot);
  lastSnapshot = null;
  notify("Last action undone");
}

async function resetMatch() {
  if (!confirm("Reset current match? This will clear the current match data.")) {
    return;
  }

  const oldSettings = settings();
  const preservedLogo = oldSettings.vsdLogoUrl || "";

  const fresh = defaultState();
  fresh.settings.vsdLogoUrl = preservedLogo;

  await save("current", fresh);
  await save("currentMatchId", null);

  currentMatchId = null;
  notify("Current match reset");
}

async function deleteMatch() {
  if (!currentMatchId) {
    notify("No saved match selected");
    return;
  }

  if (!confirm("Permanently delete this saved match?")) return;

  await removeAt(`matches/${currentMatchId}`);
  currentMatchId = null;
  await save("currentMatchId", null);
  notify("Saved match deleted");
}

async function masterReset() {
  if (!confirm("MASTER RESET? This clears V2 match data and graphics settings. Continue?")) {
    return;
  }

  const preservedLogo = settings().vsdLogoUrl || "";

  await save("current", {
    ...defaultState(),
    settings: {
      ...clone(DEFAULT_SETTINGS),
      vsdLogoUrl: preservedLogo
    }
  });

  await save("layout", clone(DEFAULT_LAYOUT));
  await save("currentMatchId", null);

  currentMatchId = null;
  notify("V2 master reset completed");
}

async function saveSportAction(action) {
  const d = { ...sportData() };
  const s = settings();

  switch (action) {
    case "goalA":
      await changeScore("A", 1);
      await addEventRecord({ team: "A", type: "Goal" });
      return;
    case "goalB":
      await changeScore("B", 1);
      await addEventRecord({ team: "B", type: "Goal" });
      return;
    case "yellowA": d.yellowA = (d.yellowA || 0) + 1; break;
    case "yellowB": d.yellowB = (d.yellowB || 0) + 1; break;
    case "redA": d.redA = (d.redA || 0) + 1; break;
    case "redB": d.redB = (d.redB || 0) + 1; break;
    case "subA":
      await addEventRecord({ team: "A", type: "Substitution" });
      return;
    case "subB":
      await addEventRecord({ team: "B", type: "Substitution" });
      return;

    case "raidA": d.raidPointsA = (d.raidPointsA || 0) + 1; await changeScore("A", 1); break;
    case "raidB": d.raidPointsB = (d.raidPointsB || 0) + 1; await changeScore("B", 1); break;
    case "tackleA": d.tacklePointsA = (d.tacklePointsA || 0) + 1; await changeScore("A", 1); break;
    case "tackleB": d.tacklePointsB = (d.tacklePointsB || 0) + 1; await changeScore("B", 1); break;
    case "bonusA": d.bonusA = (d.bonusA || 0) + 1; await changeScore("A", 1); break;
    case "bonusB": d.bonusB = (d.bonusB || 0) + 1; await changeScore("B", 1); break;
    case "alloutA": d.allOutA = (d.allOutA || 0) + 1; await changeScore("A", 2); break;
    case "alloutB": d.allOutB = (d.allOutB || 0) + 1; await changeScore("B", 2); break;

    case "volPointA": d.pointsA = (d.pointsA || 0) + 1; await changeScore("A", 1); break;
    case "volPointB": d.pointsB = (d.pointsB || 0) + 1; await changeScore("B", 1); break;
    case "volSetA":
      d.setsA = (d.setsA || 0) + 1;
      d.pointsA = 0; d.pointsB = 0;
      d.currentSet = (d.currentSet || 1) + 1;
      break;
    case "volSetB":
      d.setsB = (d.setsB || 0) + 1;
      d.pointsA = 0; d.pointsB = 0;
      d.currentSet = (d.currentSet || 1) + 1;
      break;
    case "volServeA": d.serving = "A"; break;
    case "volServeB": d.serving = "B"; break;

    case "basket2A": await changeScore("A", 2); return;
    case "basket3A": await changeScore("A", 3); return;
    case "basket1A": await changeScore("A", 1); return;
    case "basket2B": await changeScore("B", 2); return;
    case "basket3B": await changeScore("B", 3); return;
    case "basket1B": await changeScore("B", 1); return;
    case "foulA": d.foulsA = (d.foulsA || 0) + 1; break;
    case "foulB": d.foulsB = (d.foulsB || 0) + 1; break;
    case "nextQuarter": d.quarter = (d.quarter || 1) + 1; break;

    case "badPointA": await changeScore("A", 1); return;
    case "badPointB": await changeScore("B", 1); return;
    case "badGameA": d.game = (d.game || 1) + 1; break;
    case "badGameB": d.game = (d.game || 1) + 1; break;
    case "badServeA": d.serving = "A"; break;
    case "badServeB": d.serving = "B"; break;

    case "hockeyGoalA": await changeScore("A", 1); return;
    case "hockeyGoalB": await changeScore("B", 1); return;
    case "hockeyPenaltyA": d.penaltyA = (d.penaltyA || 0) + 1; break;
    case "hockeyPenaltyB": d.penaltyB = (d.penaltyB || 0) + 1; break;
    case "hockeyNextPeriod": d.period = (d.period || 1) + 1; break;

    case "saveEsports":
      d.map = fieldValue("esportMap");
      d.round = Number(fieldValue("esportRound") || 1);
      d.status = fieldValue("esportStatus");
      break;

    case "saveGeneral":
      d.round = fieldValue("generalRound");
      d.status = fieldValue("generalStatus");
      break;

    default:
      return;
  }

  const sport = settings().sport;

  await updateAt(`current/sportData/${sport}`, d);
  notify("Sport score updated");
}

async function handleSportAction(action) {
  if (action.startsWith("cr")) {
    if (action === "crSavePlayers") return saveCricketPlayers();
    if (action === "crNewInnings") return nextCricketInnings();
    return cricketAction(action);
  }

  if (action === "raidA" || action === "raidB" ||
      action === "tackleA" || action === "tackleB" ||
      action === "bonusA" || action === "bonusB" ||
      action === "alloutA" || action === "alloutB") {
    const team = action.endsWith("A") ? "A" : "B";
    await addEventRecord({
      team,
      type: action.replace(/[AB]$/, "")
    });
  }

  await saveSportAction(action);
}

function bind(id, event, callback) {
  const el = $(id);
  if (el) el.addEventListener(event, async e => {
    try {
      await callback(e);
    } catch (error) {
      console.error(error);
      notify(error.message || "Action failed");
    }
  });
}

function bindControls() {
  bind("loginForm", "submit", async e => {
    e.preventDefault();
    loginMessage("Signing in...");
    await signInWithEmailAndPassword(
      auth,
      fieldValue("loginEmail"),
      fieldValue("loginPassword")
    );
  });

  bind("logoutBtn", "click", () => signOut(auth));
  bind("saveMatchSettingsBtn", "click", saveMatchSettings);
  bind("scoreAPlus", "click", () => changeScore("A", 1));
  bind("scoreAMinus", "click", () => changeScore("A", -1));
  bind("scoreBPlus", "click", () => changeScore("B", 1));
  bind("scoreBMinus", "click", () => changeScore("B", -1));

  bind("timerStart", "click", startTimer);
  bind("timerPause", "click", pauseTimer);
  bind("timerReset", "click", resetTimer);

  bind("saveSportDataBtn", "click", async () => {
    if (settings().sport === "cricket") {
      await saveCricketPlayers();
    } else {
      notify("Use the sport controls to save or update values");
    }
  });

  bind("addEventBtn", "click", addEvent);
  bind("saveBroadcastBtn", "click", saveBroadcastDetails);

  bind("masterGraphics", "change", async e => {
    await updateAt("current/settings", {
      ...settings(),
      graphicsEnabled: e.target.checked
    });
  });

  bind("graphicSelect", "change", loadGraphic);
  bind("applyGraphicBtn", "click", applyGraphic);
  bind("resetGraphicBtn", "click", resetGraphic);
  bind("saveAllGraphicsBtn", "click", saveAllGraphics);

  bind("undoBtn", "click", undoLastAction);
  bind("resetMatchBtn", "click", resetMatch);
  bind("deleteMatchBtn", "click", deleteMatch);
  bind("masterResetBtn", "click", masterReset);

  bind("openOverlayBtn", "click", () => {
    window.open("overlay.html", "_blank");
  });

  bind("openOverlayBtn2", "click", () => {
    window.open("overlay.html", "_blank");
  });

  bind("refreshPreviewBtn", "click", () => {
    const frame = $("overlayPreview");
    if (frame) frame.src = "overlay.html?preview=1";
  });

  bind("sportSelect", "change", async () => {
    const sport = fieldValue("sportSelect");
    const old = settings();

    if (!currentData().sportData?.[sport]) {
      await updateAt(`current/sportData/${sport}`,
        clone(DEFAULT_SPORT_DATA[sport] || {})
      );
    }

    await updateAt("current/settings", {
      ...old,
      sport
    });

    notify(`${sport.toUpperCase()} selected`);
  });

  document.addEventListener("click", async e => {
    const button = e.target.closest("[data-action]");
    if (!button) return;

    try {
      await handleSportAction(button.dataset.action);
    } catch (error) {
      console.error(error);
      notify(error.message || "Sport action failed");
    }
  });

  const previewIds = [
    ["teamALogo", "teamAPreview"],
    ["teamBLogo", "teamBPreview"],
    ["vsdLogoUrl", "vsdLogoPreview"],
    ["tournamentLogoUrl", "tournamentLogoPreview"],
    ["sponsorLogoUrl", "sponsorLogoPreview"]
  ];

  previewIds.forEach(([inputId, imageId]) => {
    bind(inputId, "input", () => {
      safeImage(imageId, fieldValue(inputId));
    });
  });

  bind("graphicBgColor", "input", () => {
    setValue("graphicBgHex", fieldValue("graphicBgColor"));
  });

  bind("graphicTextColor", "input", () => {
    setValue("graphicTextHex", fieldValue("graphicTextColor"));
  });

  bind("graphicBgHex", "input", () => {
    const value = fieldValue("graphicBgHex");
    if (/^#[0-9a-f]{6}$/i.test(value)) {
      setValue("graphicBgColor", value);
    }
  });

  bind("graphicTextHex", "input", () => {
    const value = fieldValue("graphicTextHex");
    if (/^#[0-9a-f]{6}$/i.test(value)) {
      setValue("graphicTextColor", value);
    }
  });

  window.addEventListener("message", async event => {
    if (event.origin !== location.origin) return;
    if (event.data?.type !== "VSD_LAYOUT_CHANGED") return;

    const { key, layout } = event.data;
    if (!GRAPHICS.some(item => item[0] === key)) return;

    await updateAt(`layout/${key}`, layout);
  });
}

async function connect() {
  status("Connecting...");

  const firebaseModule = await import(
    "https://www.gstatic.com/firebasejs/11.1.0/firebase-database.js"
  );

  const layoutRef = firebaseModule.ref(db, "vsd_broadcast_v2/layout");
  const currentIdRef = firebaseModule.ref(db, "vsd_broadcast_v2/currentMatchId");

  const [layoutSnap, idSnap] = await Promise.all([
    get(layoutRef),
    get(currentIdRef)
  ]);

  currentLayout = layoutSnap.exists()
    ? layoutSnap.val()
    : clone(DEFAULT_LAYOUT);

  if (!layoutSnap.exists()) {
    await save("layout", currentLayout);
  }

  currentMatchId = idSnap.exists() ? idSnap.val() : null;

  if (unsubscribe) unsubscribe();

  unsubscribe = onValue(rootRef, snapshot => {
    if (!snapshot.exists()) return;

    const data = snapshot.val();

    current = data.current || defaultState();
    currentLayout = data.layout || clone(DEFAULT_LAYOUT);
    currentMatchId = data.currentMatchId || currentMatchId;

    if (isFirstLoad) {
      isFirstLoad = false;
      render();
      loadGraphic();
    } else {
      render();
      loadGraphic();
    }

    status("Firebase Connected", "connected");
  }, error => {
    console.error(error);
    status("Firebase Error", "error");
  });

  if (timerInterval) clearInterval(timerInterval);
  timerInterval = setInterval(renderTimer, 500);
}

onAuthStateChanged(auth, async user => {
  if (user) {
    if (user.email !== "virenderofficialyt@gmail.com") {
      await signOut(auth);
      loginMessage("Unauthorized account.");
      return;
    }

    $("loginPanel")?.classList.add("hidden");
    $("dashboard")?.classList.remove("hidden");
    loginMessage("");

    try {
      await connect();
      notify("Dashboard ready");
    } catch (error) {
      console.error(error);
      status("Connection failed", "error");
    }
  } else {
    $("dashboard")?.classList.add("hidden");
    $("loginPanel")?.classList.remove("hidden");
    status("Not connected");
  }
});

bindControls();
