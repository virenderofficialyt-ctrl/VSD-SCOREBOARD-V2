
import { initializeApp, getApps, getApp } from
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

/*
  VSD SCOREBOARD V2
  Independent Firebase configuration.

  IMPORTANT:
  - V1 code remains untouched.
  - V2 uses its own database root.
  - Never change this path to vsd_broadcast.
*/

export const firebaseConfig = {
  apiKey: "AIzaSyCIDSHAFN5MLn8EQm0uop0RvnwNZLOEAW4",
  authDomain: "vsd-live.firebaseapp.com",
  databaseURL: "https://vsd-live-default-rtdb.asia-southeast1.firebasedatabase.app/",
  projectId: "vsd-live",
  storageBucket: "vsd-live.firebasestorage.app",
  messagingSenderId: "856809346381",
  appId: "1:856809346381:web:9ccd489cb4c23ba3c1d304",
  measurementId: "G-Z2DBELQCRS"
};

// V2 uses a separate database root.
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
  return ref(
    getBroadcastDatabase(),
    BROADCAST_ROOT_PATH
  );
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
