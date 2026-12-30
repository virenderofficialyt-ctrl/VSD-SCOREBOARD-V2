
import { initializeApp, getApps } from
  "https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js";

import {
  getDatabase,
  ref,
  onValue,
  set,
  update,
  get,
  remove
} from "https://www.gstatic.com/firebasejs/11.1.0/firebase-database.js";

import {
  getAuth,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js";

export const firebaseConfig = {
  apiKey: "AIzaSyAJAJPqAC_Rz2ytmQF9xgBZBJ2Dtm0Vyig",
  authDomain: "vsd-entertainments-live.firebaseapp.com",
  databaseURL: "https://vsd-entertainments-live-default-rtdb.firebaseio.com",
  projectId: "vsd-entertainments-live",
  storageBucket: "vsd-entertainments-live.firebasestorage.app",
  messagingSenderId: "1074932189607",
  appId: "1:1074932189607:web:f0c6ab5ab4a7c075a2ce82",
  measurementId: "G-ZN6J2X6M4M"
};

export const BROADCAST_ROOT_PATH = "vsd_broadcast_v2";
export const AUTHORIZED_EMAIL = "virenderofficialyt@gmail.com";

export function getFirebaseApp() {
  const existingApp = getApps().find(
    app => app.name === "VSD_SCOREBOARD_V2"
  );

  return existingApp || initializeApp(
    firebaseConfig,
    "VSD_SCOREBOARD_V2"
  );
}

export function getBroadcastDatabase() {
  return getDatabase(getFirebaseApp());
}

export function getFirebaseAuth() {
  return getAuth(getFirebaseApp());
}

export function getBroadcastRef() {
  return ref(getBroadcastDatabase(), BROADCAST_ROOT_PATH);
}

export {
  ref,
  onValue,
  set,
  update,
  get,
  remove,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
};
