
import {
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

import { push } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-database.js";

const $ = id => document.getElementById(id);
const auth = getFirebaseAuth();
const db = getBroadcastDatabase();
const root = getBroadcastRef();

let user = null;
let data = {};
let matchId = null;
let unsubscribe = null;
let timerInterval = null;
let timerSeconds = 0;
let timerRunning = false;
let lastScoreSnapshot = null;

const DEFAULT_LAYOUT = {
  scoreboard: {x:3,y:3,width:48,height:14,opacity:1,fontSize:100,bg:"#101b30",color:"#FFFFFF",visible:true},
  teamAEvents: {x:3,y:18,width:25,height:7,opacity:1,fontSize:100,bg:"#FF263D",color:"#FFFFFF",visible:true},
  teamBEvents: {x:29,y:18,width:25,height:7,opacity:1,fontSize:100,bg:"#1769FF",color:"#FFFFFF",visible:true},
  vsdLogo: {x:85,y:3,width:12,height:13,opacity:1,fontSize:100,bg:"#000000",color:"#FFFFFF",visible:true},
  commentators: {x:3,y:83,width:32,height:7,opacity:1,fontSize:100,bg:"#101b30",color:"#FFFFFF",visible:true},
  ticker: {x:0,y:94,width:100,height:6,opacity:1,fontSize:100,bg:"#101b30",color:"#FFFFFF",visible:true},
  sponsor: {x:65,y:82,width:30,height:9,opacity:1,fontSize:100,bg:"#FFD500",color:"#101010",visible:false},
  alert: {x:30,y:36,width:40,height:14,opacity:1,fontSize:100,bg:"#FF263D",color:"#FFFFFF",visible:false},
  stats: {x:70,y:20,width:27,height:20,opacity:1,fontSize:100,bg:"#101b30",color:"#FFFFFF",visible:false},
  lowerThird: {x:3,y:72,width:60,height:8,opacity:1,fontSize:100,bg:"#9747FF",color:"#FFFFFF",visible:false}
};

const GRAPHICS = [
  ["scoreboard","Main Scoreboard"],
  ["teamAEvents","Team A Events"],
  ["teamBEvents","Team B Events"],
  ["vsdLogo","VSD Logo"],
  ["commentators","Commentators"],
  ["ticker","Ticker"],
  ["sponsor","Sponsor"],
  ["alert","Event Alert"],
  ["stats","Match Statistics"],
  ["lowerThird","Lower Third"]
];

const SPORT_FIELDS = {
  football: [
    ["half","Period","1st Half"],
    ["yellowA","Team A Yellow Cards","0"],
    ["redA","Team A Red Cards","0"],
    ["yellowB","Team B Yellow Cards","0"],
    ["redB","Team B Red Cards","0"]
  ],
  cricket: [
    ["innings","Innings","1st Innings"],
    ["overs","Overs","0"],
    ["balls","Balls","0"],
    ["wicketsA","Team A Wickets","0"],
    ["wicketsB","Team B Wickets","0"],
    ["extras","Extras","0"]
  ],
  kabaddi: [
    ["raidTimer","Raid Timer","30"],
    ["raidPoints","Raid Points","0"],
    ["bonusPoints","Bonus Points","0"],
    ["tacklePoints","Tackle Points","0"]
  ],
  volleyball: [
    ["setsA","Team A Sets","0"],
    ["setsB","Team B Sets","0"],
    ["service","Serving Team","A"]
  ],
  basketball: [
    ["quarter","Quarter","Q1"],
    ["shotClock","Shot Clock","24"],
    ["foulsA","Team A Fouls","0"],
    ["foulsB","Team B Fouls","0"]
  ],
  badminton: [
    ["game","Game","1"],
    ["service","Service","A"]
  ],
  hockey: [
    ["period","Period","1st Period"],
    ["penaltyClock","Penalty Clock",""],
    ["penaltyA","Team A Penalties","0"],
    ["penaltyB","Team B Penalties","0"]
  ],
  esports: [
    ["round","Round","1"],
    ["map","Map",""],
    ["status","Match Status","Live"]
  ],
  general: [
    ["round","Round / Session","1"],
    ["status","Event Status","Live"]
  ],
  custom: [
    ["label1","Custom Label 1",""],
    ["value1","Custom Value 1",""],
    ["label2","Custom Label 2",""],
    ["value2","Custom Value 2",""]
  ]
};

const DEFAULT_STATE = {
  settings: {
    sport:"football",
    tournament:"",
    matchTitle:"",
    venue:"",
    period:"1st Half",
    timer:0,
    graphicsEnabled:true,
    teamA:{name:"TEAM A",score:0,color:"#1769FF",logo:""},
    teamB:{name:"TEAM B",score:0,color:"#FF263D",logo:""},
    vsdLogoUrl:"",
    tournamentLogoUrl:"",
    commentator1:"",
    commentator2:"",
    ticker:"",
    sponsor:"",
    sponsorLogoUrl:"",
    lowerThird:"",
    alert:""
  },
  sportData:{},
  events:{},
  layout:structuredClone(DEFAULT_LAYOUT),
  matches:{}
};

const clone = obj => JSON.parse(JSON.stringify(obj));

function path(p) {
  return ref(db, `vsd_broadcast_v2/${p}`);
}

function message(msg, good=true) {
  const el = $("connectionStatus");
  if (el) {
    el.textContent = msg;
    el.style.color = good ? "#00D995" : "#FF263D";
  }
  if ($("loginMessage") && !good) $("loginMessage").textContent = msg;
}

function input(id, fallback="") {
  return $(id)?.value ?? fallback;
}

function setInput(id, value) {
  if ($(id)) $(id).value = value ?? "";
}

function currentSettings() {
  return data.current?.settings || DEFAULT_STATE.settings;
}

function currentSportData() {
  return data.current?.sportData || {};
}

async function save(p, val) {
  if (!user) throw new Error("Not logged in");
  await set(path(p), val);
}

async function updateAt(p, val) {
  if (!user) throw new Error("Not logged in");
  await update(path(p), val);
}

function setImagePreview(inputId, imageId) {
  const url = input(inputId).trim();
  const img = $(imageId);
  if (!img) return;
  img.onerror = () => { img.style.display = "none"; };
  img.onload = () => { img.style.display = "block"; };
  if (url) {
    img.src = url;
    img.style.display = "block";
  } else {
    img.removeAttribute("src");
    img.style.display = "none";
  }
}

function updatePreviews() {
  setImagePreview("teamALogo","teamAPreview");
  setImagePreview("teamBLogo","teamBPreview");
  setImagePreview("vsdLogoUrl","vsdLogoPreview");
}

function render(dataValue) {
  data = dataValue || {};
  const s = currentSettings();

  setInput("sportSelect",s.sport || "football");
  setInput("tournamentName",s.tournament);
  setInput("matchTitle",s.matchTitle);
  setInput("venue",s.venue);
  setInput("matchPeriod",s.period);

  setInput("teamAName",s.teamA?.name || "TEAM A");
  setInput("teamBName",s.teamB?.name || "TEAM B");
  setInput("teamAColor",s.teamA?.color || "#1769FF");
  setInput("teamBColor",s.teamB?.color || "#FF263D");
  setInput("teamALogo",s.teamA?.logo || "");
  setInput("teamBLogo",s.teamB?.logo || "");
  setInput("vsdLogoUrl",s.vsdLogoUrl || "");
  setInput("tournamentLogoUrl",s.tournamentLogoUrl || "");

  setInput("scoreAValue",s.teamA?.score || 0);
  setInput("scoreBValue",s.teamB?.score || 0);

  setInput("commentator1",s.commentator1);
  setInput("commentator2",s.commentator2);
  setInput("tickerText",s.ticker);
  setInput("sponsorName",s.sponsor);
  setInput("sponsorLogoUrl",s.sponsorLogoUrl);
  setInput("lowerThirdText",s.lowerThird);
  setInput("eventAlertText",s.alert);

  if ($("masterGraphics")) $("masterGraphics").checked = s.graphicsEnabled !== false;

  timerSeconds = Number(s.timer || 0);
  setInput("matchTimer",formatTime(timerSeconds));

  $("scoreTeamAName").textContent = s.teamA?.name || "TEAM A";
  $("scoreTeamBName").textContent = s.teamB?.name || "TEAM B";

  updatePreviews();
  renderSportFields();
  renderEvents();
  renderGraphics();
  renderMatches();
}

function formatTime(total) {
  const n = Math.max(0,Number(total)||0);
  return `${String(Math.floor(n/60)).padStart(2,"0")}:${String(n%60).padStart(2,"0")}`;
}

async function saveMatchSettings() {
  const old = currentSettings();
  const settings = {
    ...old,
    sport:input("sportSelect","football"),
    tournament:input("tournamentName"),
    matchTitle:input("matchTitle"),
    venue:input("venue"),
    period:input("matchPeriod"),
    teamA:{
      ...(old.teamA||{}),
      name:input("teamAName","TEAM A"),
      color:input("teamAColor","#1769FF"),
      logo:input("teamALogo").trim()
    },
    teamB:{
      ...(old.teamB||{}),
      name:input("teamBName","TEAM B"),
      color:input("teamBColor","#FF263D"),
      logo:input("teamBLogo").trim()
    },
    vsdLogoUrl:input("vsdLogoUrl").trim(),
    tournamentLogoUrl:input("tournamentLogoUrl").trim()
  };

  await save("current/settings",settings);

  if (!matchId) matchId = push(path("matches")).key;

  const snapshot = {
    id:matchId,
    title:settings.matchTitle || `${settings.teamA.name} vs ${settings.teamB.name}`,
    sport:settings.sport,
    teamA:settings.teamA.name,
    teamB:settings.teamB.name,
    updatedAt:Date.now()
  };

  await save(`matches/${matchId}/info`,snapshot);
  await save(`matches/${matchId}/state`,{
    settings,
    sportData:currentSportData(),
    events:data.current?.events || {},
    layout:data.layout || DEFAULT_LAYOUT
  });

  message("Match settings saved");
}

async function changeScore(team,amount) {
  const s = clone(currentSettings());
  const key = team === "A" ? "teamA" : "teamB";
  lastScoreSnapshot = clone(s);
  s[key].score = Math.max(0,Number(s[key].score||0)+amount);
  await save("current/settings",s);
}

async function undoScore() {
  if (!lastScoreSnapshot) {
    message("No score change to undo",false);
    return;
  }
  await save("current/settings",lastScoreSnapshot);
  lastScoreSnapshot = null;
  message("Last score change undone");
}

function startTimer() {
  if (timerRunning) return;
  timerRunning = true;
  timerInterval = setInterval(() => {
    timerSeconds++;
    setInput("matchTimer",formatTime(timerSeconds));
  },1000);
}

async function pauseTimer() {
  timerRunning = false;
  clearInterval(timerInterval);
  const s = clone(currentSettings());
  s.timer = timerSeconds;
  await save("current/settings",s);
}

async function resetTimer() {
  await pauseTimer();
  timerSeconds = 0;
  setInput("matchTimer","00:00");
  const s = clone(currentSettings());
  s.timer = 0;
  await save("current/settings",s);
}

function renderSportFields() {
  const sport = input("sportSelect","football");
  const fields = SPORT_FIELDS[sport] || SPORT_FIELDS.custom;
  const container = $("sportControls");
  if (!container) return;

  const saved = currentSportData();
  container.innerHTML = "";

  fields.forEach(([key,label,defaultValue]) => {
    const wrapper = document.createElement("div");
    wrapper.className = "sport-field";

    const lab = document.createElement("label");
    lab.textContent = label;

    const field = document.createElement("input");
    field.dataset.sportField = key;
    field.value = saved[key] ?? defaultValue;
    field.placeholder = label;

    wrapper.append(lab,field);
    container.appendChild(wrapper);
  });
}

async function saveSportData() {
  const values = {};
  $("sportControls").querySelectorAll("[data-sport-field]").forEach(el => {
    values[el.dataset.sportField] = el.value;
  });
  await save("current/sportData",values);
  message("Sport details saved");
}

async function addEvent() {
  const team = input("eventTeam","A");
  const type = input("eventType","Custom Event");
  const event = {
    team,
    type,
    player:input("eventPlayer"),
    minute:input("eventMinute"),
    description:input("eventDescription"),
    createdAt:Date.now()
  };

  const eventRef = push(path("current/events"));
  await set(eventRef,event);

  const s = clone(currentSettings());
  if (type === "Goal" || type === "Penalty Goal") {
    const key = team === "B" ? "teamB" : "teamA";
    if (team !== "neutral") {
      lastScoreSnapshot = clone(s);
      s[key].score = Number(s[key].score||0)+1;
      await save("current/settings",s);
    }
  }

  if (type === "Yellow Card" || type === "Red Card") {
    const key = `${type === "Yellow Card" ? "yellow" : "red"}${team}`;
    if (team !== "neutral") {
      const sport = clone(currentSportData());
      sport[key] = Number(sport[key]||0)+1;
      await save("current/sportData",sport);
    }
  }

  setInput("eventPlayer","");
  setInput("eventMinute","");
  setInput("eventDescription","");
  message("Event added");
}

function renderEvents() {
  const box = $("eventHistory");
  if (!box) return;
  box.innerHTML = "";

  const events = data.current?.events || {};
  const entries = Object.entries(events).sort((a,b)=>(b[1].createdAt||0)-(a[1].createdAt||0));

  if (!entries.length) {
    box.textContent = "No events yet";
    return;
  }

  entries.forEach(([id,event]) => {
    const row = document.createElement("div");
    row.className = "history-item";

    const details = document.createElement("div");
    details.className = "details";
    const title = document.createElement("strong");
    const teamName = event.team === "A" ? currentSettings().teamA?.name :
      event.team === "B" ? currentSettings().teamB?.name : "Match";
    title.textContent = `${event.type} · ${teamName}`;
    const small = document.createElement("small");
    small.textContent = `${event.minute ? event.minute + " · " : ""}${event.player || ""} ${event.description || ""}`;
    details.append(title,small);

    const del = document.createElement("button");
    del.className = "danger";
    del.textContent = "Delete";
    del.addEventListener("click",async()=>{
      await remove(path(`current/events/${id}`));
      message("Event deleted");
    });

    row.append(details,del);
    box.appendChild(row);
  });
}

function renderGraphics() {
  const box = $("graphicsList");
  if (!box) return;
  box.innerHTML = "";

  const layout = data.layout || DEFAULT_LAYOUT;

  GRAPHICS.forEach(([key,label]) => {
    const row = document.createElement("div");
    row.className = "graphic-item";

    const name = document.createElement("strong");
    name.textContent = label;

    const visible = document.createElement("input");
    visible.type = "checkbox";
    visible.checked = layout[key]?.visible !== false;
    visible.title = "Show / Hide";
    visible.addEventListener("change",async()=>{
      await updateAt(`layout/${key}`,{visible:visible.checked});
    });

    const edit = document.createElement("button");
    edit.className = "secondary";
    edit.textContent = "EDIT";
    edit.addEventListener("click",()=>{
      setInput("graphicSelect",key);
      loadGraphic(key);
    });

    row.append(name,visible,edit);
    box.appendChild(row);
  });
}

function loadGraphic(key) {
  const g = {...DEFAULT_LAYOUT[key],...(data.layout?.[key]||{})};
  setInput("graphicX",g.x);
  setInput("graphicY",g.y);
  setInput("graphicWidth",g.width);
  setInput("graphicHeight",g.height);
  setInput("graphicOpacity",g.opacity);
  setInput("graphicFontSize",g.fontSize);
  setInput("graphicBgColor",g.bg);
  setInput("graphicBgHex",g.bg);
  setInput("graphicTextColor",g.color);
  setInput("graphicTextHex",g.color);
}

async function applyGraphic() {
  const key = input("graphicSelect","scoreboard");
  const old = {...DEFAULT_LAYOUT[key],...(data.layout?.[key]||{})};
  const g = {
    x:Math.max(0,Math.min(100,Number(input("graphicX",old.x)))),
    y:Math.max(0,Math.min(100,Number(input("graphicY",old.y)))),
    width:Math.max(1,Math.min(100,Number(input("graphicWidth",old.width)))),
    height:Math.max(1,Math.min(100,Number(input("graphicHeight",old.height)))),
    opacity:Math.max(0,Math.min(1,Number(input("graphicOpacity",old.opacity)))),
    fontSize:Math.max(30,Math.min(200,Number(input("graphicFontSize",old.fontSize)))),
    bg:input("graphicBgHex",input("graphicBgColor",old.bg)),
    color:input("graphicTextHex",input("graphicTextColor",old.color)),
    visible:old.visible
  };
  await save(`layout/${key}`,g);
  message("Graphic applied");
}

async function resetGraphic() {
  const key = input("graphicSelect","scoreboard");
  await save(`layout/${key}`,DEFAULT_LAYOUT[key]);
  loadGraphic(key);
  message("Graphic reset");
}

async function applyAllGraphics() {
  const existing = data.layout || {};
  await save("layout",{...clone(DEFAULT_LAYOUT),...existing});
  message("Graphics saved");
}

async function setMasterGraphics(enabled) {
  const s = clone(currentSettings());
  s.graphicsEnabled = enabled;
  await save("current/settings",s);
}

async function saveBroadcastDetails() {
  const s = clone(currentSettings());
  s.commentator1 = input("commentator1");
  s.commentator2 = input("commentator2");
  s.ticker = input("tickerText");
  s.sponsor = input("sponsorName");
  s.sponsorLogoUrl = input("sponsorLogoUrl").trim();
  s.lowerThird = input("lowerThirdText");
  s.alert = input("eventAlertText");
  s.tournamentLogoUrl = input("tournamentLogoUrl").trim();
  await save("current/settings",s);
  message("Broadcast details saved");
}

function renderMatches() {
  const box = $("matchHistory");
  if (!box) return;
  box.innerHTML = "";

  const matches = data.matches || {};
  const entries = Object.entries(matches).sort((a,b)=>
    (b[1].info?.updatedAt||0)-(a[1].info?.updatedAt||0)
  );

  if (!entries.length) {
    box.textContent = "No saved matches";
    return;
  }

  entries.forEach(([id,record])=>{
    const info = record.info || {};
    const row = document.createElement("div");
    row.className = "history-item";

    const details = document.createElement("div");
    details.className = "details";
    const title = document.createElement("strong");
    title.textContent = info.title || "Untitled match";
    const small = document.createElement("small");
    small.textContent = `${info.sport || ""} · ${info.teamA || ""} vs ${info.teamB || ""}`;
    details.append(title,small);

    const load = document.createElement("button");
    load.className = "primary";
    load.textContent = "LOAD";
    load.addEventListener("click",()=>loadMatch(id));

    row.append(details,load);
    box.appendChild(row);
  });
}

async function loadMatch(id) {
  const snap = await get(path(`matches/${id}/state`));
  if (!snap.exists()) {
    message("Saved match state not found",false);
    return;
  }
  matchId = id;
  await save("current",snap.val());
  message("Match loaded");
}

async function saveCurrentMatchSnapshot() {
  if (!matchId) return;
  const current = {
    settings:currentSettings(),
    sportData:currentSportData(),
    events:data.current?.events || {},
    layout:data.layout || DEFAULT_LAYOUT
  };
  await save(`matches/${matchId}/state`,current);
}

async function resetMatch() {
  if (!confirm("Reset current match? This clears current match events and settings but keeps saved match history and permanent VSD logo URL.")) return;

  const logo = currentSettings().vsdLogoUrl || "";
  const defaults = clone(DEFAULT_STATE);
  defaults.settings.vsdLogoUrl = logo;
  defaults.layout = clone(DEFAULT_LAYOUT);

  await save("current",defaults);
  matchId = null;
  timerSeconds = 0;
  timerRunning = false;
  clearInterval(timerInterval);
  message("Current match reset");
}

async function deleteCurrentMatch() {
  if (!matchId) {
    message("Load or save a match first",false);
    return;
  }
  if (!confirm("Delete this saved match and its history?")) return;

  await remove(path(`matches/${matchId}`));
  matchId = null;
  await resetMatchWithoutConfirm();
  message("Match deleted");
}

async function resetMatchWithoutConfirm() {
  const logo = currentSettings().vsdLogoUrl || "";
  const defaults = clone(DEFAULT_STATE);
  defaults.settings.vsdLogoUrl = logo;
  await save("current",defaults);
}

async function masterReset() {
  if (!confirm("MASTER RESET: This clears all V2 matches, events and layout settings. VSD logo URL is preserved. Continue?")) return;

  const logo = currentSettings().vsdLogoUrl || "";
  const defaults = clone(DEFAULT_STATE);
  defaults.settings.vsdLogoUrl = logo;

  await save("current",defaults);
  await save("matches",{});
  await save("layout",clone(DEFAULT_LAYOUT));

  matchId = null;
  timerSeconds = 0;
  timerRunning = false;
  clearInterval(timerInterval);
  message("Master reset completed");
}

function connect() {
  if (unsubscribe) unsubscribe();
  unsubscribe = onValue(root,snap=>{
    data = snap.val() || {};
    render(data);
    message("Firebase Connected");
  },err=>{
    console.error(err);
    message("Database connection error",false);
  });
}

async function login() {
  const email = input("loginEmail").trim();
  const password = input("loginPassword");

  if (!email || !password) {
    message("Enter email and password",false);
    return;
  }

  try {
    await signInWithEmailAndPassword(auth,email,password);
  } catch (err) {
    console.error(err);
    message("Login failed. Check credentials.",false);
  }
}

async function logout() {
  await signOut(auth);
}

function showLogin(loggedIn) {
  $("loginPanel").classList.toggle("hidden",loggedIn);
  $("dashboard").classList.toggle("hidden",!loggedIn);
  $("logoutBtn").classList.toggle("hidden",!loggedIn);
}

function bind(id,event,callback) {
  $(id)?.addEventListener(event,callback);
}

/* BUTTONS */

bind("loginBtn","click",login);
bind("logoutBtn","click",logout);
bind("saveMatchBtn","click",()=>saveMatchSettings().catch(err=>message(err.message,false)));

bind("scoreAPlus","click",()=>changeScore("A",1));
bind("scoreAMinus","click",()=>changeScore("A",-1));
bind("scoreBPlus","click",()=>changeScore("B",1));
bind("scoreBMinus","click",()=>changeScore("B",-1));

bind("timerStartBtn","click",startTimer);
bind("timerPauseBtn","click",()=>pauseTimer());
bind("timerResetBtn","click",()=>resetTimer());

bind("sportSelect","change",renderSportFields);
bind("saveSportDataBtn","click",saveSportData);
bind("addEventBtn","click",addEvent);

bind("masterGraphics","change",e=>setMasterGraphics(e.target.checked));
bind("graphicSelect","change",()=>loadGraphic(input("graphicSelect")));
bind("applyGraphicBtn","click",applyGraphic);
bind("resetGraphicBtn","click",resetGraphic);
bind("applyAllGraphicsBtn","click",applyAllGraphics);

bind("saveBroadcastBtn","click",saveBroadcastDetails);
bind("undoBtn","click",undoScore);
bind("resetMatchBtn","click",resetMatch);
bind("deleteMatchBtn","click",deleteCurrentMatch);
bind("masterResetBtn","click",masterReset);

bind("openOverlayBtn","click",()=>window.open("overlay.html","_blank"));
bind("openOverlayBtn2","click",()=>window.open("overlay.html","_blank"));
bind("refreshPreviewBtn","click",()=> $("overlayPreview").contentWindow.location.reload());
bind("refreshPreviewBtn2","click",()=> $("overlayPreview").contentWindow.location.reload());

bind("teamALogo","input",updatePreviews);
bind("teamBLogo","input",updatePreviews);
bind("vsdLogoUrl","input",updatePreviews);

bind("graphicBgColor","input",e=>setInput("graphicBgHex",e.target.value));
bind("graphicBgHex","input",e=>setInput("graphicBgColor",e.target.value));
bind("graphicTextColor","input",e=>setInput("graphicTextHex",e.target.value));
bind("graphicTextHex","input",e=>setInput("graphicTextColor",e.target.value));

/* PREVIEW DRAG / RESIZE UPDATES */

window.addEventListener("message",async event=>{
  if (event.origin !== location.origin) return;
  const msg = event.data;
  if (!msg || msg.type !== "VSD_LAYOUT_CHANGED" || !GRAPHICS.some(g=>g[0]===msg.key)) return;

  const key = msg.key;
  const old = {...DEFAULT_LAYOUT[key],...(data.layout?.[key]||{})};
  const layout = {...old,...msg.layout};
  await save(`layout/${key}`,layout);

  if (input("graphicSelect") === key) loadGraphic(key);
});

/* AUTH */

onAuthStateChanged(auth,loggedUser=>{
  user = loggedUser;
  showLogin(!!user);

  if (user) {
    connect();
    message("Firebase Connected");
  } else {
    if (unsubscribe) unsubscribe();
    unsubscribe = null;
    message("Not logged in",false);
  }
});
