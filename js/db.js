/**
 * Lapisan Data Real-time (Cloud Firestore + Fallback Mode Demo Lokal)
 *
 * Koleksi Firestore yang digunakan:
 * - accounts/{accountId} : 4 akun tetap (qori, marini, kaivan, zafira)
 * - tasks/{taskId}       : Daftar tugas harian & nominal hadiah (Rp)
 * - claims/{claimId}     : Riwayat klaim tugas oleh anak (pending / accepted / declined)
 * - cashouts/{cashoutId} : Riwayat pencairan saldo tunai oleh orang tua
 * - meta/init            : Penanda inisialisasi awal agar tugas contoh hanya dibuat sekali
 */

import { firebaseConfig, isFirebaseConfigured } from "./firebase-config.js";
import {
  formatDateTime,
  getPasswordCooldownInfo,
  hashPassword
} from "./utils.js";

const FIREBASE_VERSION = "11.0.2";
const DEFAULT_INITIAL_PASSWORD = "123456";
const DEMO_STORAGE_KEY = "family_reward_demo_db_v1";

/**
 * Definisi 4 akun keluarga tetap sesuai spesifikasi.
 */
export const FIXED_ACCOUNTS = [
  {
    id: "qori",
    name: "Qori",
    role: "parent",
    roleLabel: "Orang Tua",
    initial: "Q",
    order: 1
  },
  {
    id: "marini",
    name: "Marini",
    role: "parent",
    roleLabel: "Orang Tua",
    initial: "M",
    order: 2
  },
  {
    id: "kaivan",
    name: "Kaivan",
    role: "child",
    roleLabel: "Anak",
    initial: "K",
    order: 3
  },
  {
    id: "zafira",
    name: "Zafira",
    role: "child",
    roleLabel: "Anak",
    initial: "Z",
    order: 4
  }
];

const STARTER_TASKS = [
  {
    title: "Merapikan Tempat Tidur",
    reward: 2000,
    targetChild: "both",
    description: "Lipat selimut dan rapikan bantal setiap pagi.",
    createdBy: "qori"
  },
  {
    title: "Belajar / Mengerjakan PR 30 Menit",
    reward: 5000,
    targetChild: "both",
    description: "Selesaikan tugas sekolah atau membaca buku dengan fokus.",
    createdBy: "marini"
  },
  {
    title: "Merapikan Mainan & Meja Belajar",
    reward: 3000,
    targetChild: "kaivan",
    description: "Kembalikan seluruh mainan ke kotak setelah selesai bermain.",
    createdBy: "qori"
  },
  {
    title: "Membantu Menyiram Tanaman",
    reward: 3000,
    targetChild: "zafira",
    description: "Siram tanaman di halaman pagi atau sore hari.",
    createdBy: "marini"
  }
];

let mode = "demo"; // 'firebase' | 'demo'
let fsApi = null;
let firestoreDb = null;

// Demo mode subscribers & broadcast channel
let demoSubscribers = [];
let demoChannel = null;

function generateId(prefix = "id") {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

async function buildDefaultAccountDoc(meta) {
  const passwordHash = await hashPassword(meta.id, DEFAULT_INITIAL_PASSWORD);
  const base = {
    id: meta.id,
    name: meta.name,
    role: meta.role,
    order: meta.order,
    passwordHash,
    lastPasswordChangedAt: null,
    createdAt: Date.now()
  };

  if (meta.role === "child") {
    base.balance = 0;
    base.wishlist = null;
  }
  return base;
}

/* ============================================================================
   DEMO LOCAL STORE (Otomatis aktif jika firebaseConfig belum diisi)
   ============================================================================ */

async function loadDemoDb() {
  const raw = localStorage.getItem(DEMO_STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.accounts && parsed.tasks && parsed.claims && parsed.cashouts) {
        return parsed;
      }
    } catch {
      // Abaikan JSON rusak dan buat ulang
    }
  }

  const accounts = {};
  for (const meta of FIXED_ACCOUNTS) {
    accounts[meta.id] = await buildDefaultAccountDoc(meta);
  }

  const now = Date.now();
  const tasks = STARTER_TASKS.map((t, idx) => ({
    id: generateId("task"),
    ...t,
    createdAt: now - (STARTER_TASKS.length - idx) * 1000,
    updatedAt: now - (STARTER_TASKS.length - idx) * 1000
  }));

  const dbObj = {
    accounts,
    tasks,
    claims: [],
    cashouts: []
  };

  saveDemoDb(dbObj, false);
  return dbObj;
}

function saveDemoDb(dbObj, broadcast = true) {
  localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(dbObj));
  emitDemoSnapshot(dbObj);
  if (broadcast && demoChannel) {
    demoChannel.postMessage({ type: "sync" });
  }
}

function formatDemoSnapshot(dbObj) {
  const accountsList = FIXED_ACCOUNTS.map((meta) => ({
    ...meta,
    ...(dbObj.accounts[meta.id] || {})
  }));

  const tasks = [...(dbObj.tasks || [])].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const claims = [...(dbObj.claims || [])].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const cashouts = [...(dbObj.cashouts || [])].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  return { accounts: accountsList, tasks, claims, cashouts };
}

function emitDemoSnapshot(dbObj) {
  const snap = formatDemoSnapshot(dbObj);
  for (const cb of demoSubscribers) {
    cb(snap);
  }
}

/* ============================================================================
   INISIALISASI DATABASE (FIREBASE FIRESTORE ATAU MODE DEMO)
   ============================================================================ */

export async function initDatabase() {
  if (!isFirebaseConfigured()) {
    mode = "demo";
    await loadDemoDb();

    if (typeof BroadcastChannel !== "undefined") {
      demoChannel = new BroadcastChannel("family_reward_demo_sync");
      demoChannel.onmessage = async () => {
        const latest = await loadDemoDb();
        emitDemoSnapshot(latest);
      };
    }

    window.addEventListener("storage", async (e) => {
      if (e.key === DEMO_STORAGE_KEY) {
        const latest = await loadDemoDb();
        emitDemoSnapshot(latest);
      }
    });

    return { mode: "demo" };
  }

  // Muat Firebase Modular SDK v11 dari CDN resmi Google
  try {
    const [appMod, fsMod] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-firestore.js`)
    ]);

    const app = appMod.initializeApp(firebaseConfig);
    firestoreDb = fsMod.getFirestore(app);
    fsApi = fsMod;
    mode = "firebase";

    await seedFirestoreIfNeeded();
    return { mode: "firebase" };
  } catch (err) {
    console.error("Gagal menginisialisasi Firebase Firestore:", err);
    return {
      mode: "error",
      error: err?.message || "Gagal terhubung ke Firebase Firestore."
    };
  }
}

/**
 * Memastikan 4 akun keluarga tetap sudah ada di Firestore,
 * serta membuat contoh tugas awal hanya pada inisialisasi pertama kali.
 */
async function seedFirestoreIfNeeded() {
  const { doc, getDoc, setDoc, collection, addDoc } = fsApi;

  // 1. Pastikan 4 dokumen akun selalu tersedia
  for (const meta of FIXED_ACCOUNTS) {
    const ref = doc(firestoreDb, "accounts", meta.id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const accountDoc = await buildDefaultAccountDoc(meta);
      await setDoc(ref, accountDoc);
    }
  }

  // 2. Buat tugas contoh 1 kali saja jika database baru pertama kali dijalankan
  const initRef = doc(firestoreDb, "meta", "init");
  const initSnap = await getDoc(initRef);
  if (!initSnap.exists()) {
    const now = Date.now();
    for (let i = 0; i < STARTER_TASKS.length; i++) {
      const t = STARTER_TASKS[i];
      await addDoc(collection(firestoreDb, "tasks"), {
        ...t,
        createdAt: now - (STARTER_TASKS.length - i) * 1000,
        updatedAt: now - (STARTER_TASKS.length - i) * 1000
      });
    }
    await setDoc(initRef, { seededAt: Date.now(), version: 1 });
  }
}

export function getDatabaseMode() {
  return mode;
}

/* ============================================================================
   REAL-TIME SUBSCRIPTION
   ============================================================================ */

export function subscribeData(onUpdate, onError) {
  if (mode === "demo") {
    demoSubscribers.push(onUpdate);
    loadDemoDb().then((dbObj) => onUpdate(formatDemoSnapshot(dbObj)));
    return () => {
      demoSubscribers = demoSubscribers.filter((fn) => fn !== onUpdate);
    };
  }

  const { collection, onSnapshot } = fsApi;

  const state = {
    accountsMap: {},
    tasks: [],
    claims: [],
    cashouts: []
  };

  const emit = () => {
    const accounts = FIXED_ACCOUNTS.map((meta) => ({
      ...meta,
      ...(state.accountsMap[meta.id] || {})
    }));
    const tasks = [...state.tasks].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const claims = [...state.claims].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const cashouts = [...state.cashouts].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    onUpdate({ accounts, tasks, claims, cashouts });
  };

  const handleErr = (err) => {
    console.error("Firestore listener error:", err);
    if (onError) onError(err);
  };

  const unsubAccounts = onSnapshot(
    collection(firestoreDb, "accounts"),
    (snap) => {
      const map = {};
      snap.forEach((docSnap) => {
        map[docSnap.id] = { id: docSnap.id, ...docSnap.data() };
      });
      state.accountsMap = map;
      emit();
    },
    handleErr
  );

  const unsubTasks = onSnapshot(
    collection(firestoreDb, "tasks"),
    (snap) => {
      state.tasks = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      emit();
    },
    handleErr
  );

  const unsubClaims = onSnapshot(
    collection(firestoreDb, "claims"),
    (snap) => {
      state.claims = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      emit();
    },
    handleErr
  );

  const unsubCashouts = onSnapshot(
    collection(firestoreDb, "cashouts"),
    (snap) => {
      state.cashouts = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      emit();
    },
    handleErr
  );

  return () => {
    unsubAccounts();
    unsubTasks();
    unsubClaims();
    unsubCashouts();
  };
}

/* ============================================================================
   AUTENTIKASI & UBAH PASSWORD (DIBATASI 1 KALI PER 7 HARI)
   ============================================================================ */

export async function verifyLogin(accountId, rawPassword) {
  const inputHash = await hashPassword(accountId, rawPassword);

  if (mode === "demo") {
    const dbObj = await loadDemoDb();
    const acc = dbObj.accounts[accountId];
    if (!acc) return { ok: false, error: "Akun tidak ditemukan." };
    if (acc.passwordHash !== inputHash) {
      return { ok: false, error: "Password atau PIN salah. Silakan coba lagi." };
    }
    return { ok: true, account: acc };
  }

  const { doc, getDoc } = fsApi;
  const snap = await getDoc(doc(firestoreDb, "accounts", accountId));
  if (!snap.exists()) {
    return { ok: false, error: "Akun belum terdaftar di database." };
  }
  const acc = { id: snap.id, ...snap.data() };
  if (acc.passwordHash !== inputHash) {
    return { ok: false, error: "Password atau PIN salah. Silakan coba lagi." };
  }
  return { ok: true, account: acc };
}

export async function changePassword(accountId, currentPassword, newPassword) {
  if (!newPassword || newPassword.length < 4) {
    throw new Error("Password baru minimal harus terdiri dari 4 karakter.");
  }
  if (currentPassword === newPassword) {
    throw new Error("Password baru tidak boleh sama dengan password saat ini.");
  }

  const currentHash = await hashPassword(accountId, currentPassword);
  const newHash = await hashPassword(accountId, newPassword);
  const now = Date.now();

  if (mode === "demo") {
    const dbObj = await loadDemoDb();
    const acc = dbObj.accounts[accountId];
    if (!acc) throw new Error("Akun tidak ditemukan.");
    if (acc.passwordHash !== currentHash) {
      throw new Error("Password saat ini tidak cocok.");
    }
    const cooldown = getPasswordCooldownInfo(acc.lastPasswordChangedAt, now);
    if (!cooldown.allowed) {
      throw new Error(
        `Ganti password dibatasi 1x dalam 7 hari. Anda dapat menggantinya lagi pada ${formatDateTime(
          cooldown.nextAllowedAt
        )} (sisa ${cooldown.remainingText}).`
      );
    }
    acc.passwordHash = newHash;
    acc.lastPasswordChangedAt = now;
    saveDemoDb(dbObj);
    return { lastPasswordChangedAt: now };
  }

  const { doc, runTransaction } = fsApi;
  const accRef = doc(firestoreDb, "accounts", accountId);

  await runTransaction(firestoreDb, async (tx) => {
    const snap = await tx.get(accRef);
    if (!snap.exists()) throw new Error("Akun tidak ditemukan di database.");
    const acc = snap.data();

    if (acc.passwordHash !== currentHash) {
      throw new Error("Password saat ini tidak cocok.");
    }

    const cooldown = getPasswordCooldownInfo(acc.lastPasswordChangedAt, now);
    if (!cooldown.allowed) {
      throw new Error(
        `Ganti password dibatasi 1x dalam 7 hari. Anda dapat menggantinya lagi pada ${formatDateTime(
          cooldown.nextAllowedAt
        )} (sisa ${cooldown.remainingText}).`
      );
    }

    tx.update(accRef, {
      passwordHash: newHash,
      lastPasswordChangedAt: now
    });
  });

  return { lastPasswordChangedAt: now };
}

/* ============================================================================
   MANAJEMEN TUGAS (ORANG TUA)
   ============================================================================ */

export async function createTask({ title, reward, targetChild, description, createdBy }) {
  const cleanReward = Math.round(Number(reward));
  if (!title.trim()) throw new Error("Nama tugas wajib diisi.");
  if (!Number.isFinite(cleanReward) || cleanReward <= 0) {
    throw new Error("Nominal hadiah harus lebih dari Rp 0.");
  }

  const payload = {
    title: title.trim(),
    reward: cleanReward,
    targetChild: ["kaivan", "zafira", "both"].includes(targetChild) ? targetChild : "both",
    description: (description || "").trim(),
    createdBy,
    createdAt: Date.now(),
    updatedAt: Date.now()
  };

  if (mode === "demo") {
    const dbObj = await loadDemoDb();
    dbObj.tasks.unshift({ id: generateId("task"), ...payload });
    saveDemoDb(dbObj);
    return;
  }

  const { collection, addDoc } = fsApi;
  await addDoc(collection(firestoreDb, "tasks"), payload);
}

export async function updateTask(taskId, { title, reward, targetChild, description }) {
  const cleanReward = Math.round(Number(reward));
  if (!title.trim()) throw new Error("Nama tugas wajib diisi.");
  if (!Number.isFinite(cleanReward) || cleanReward <= 0) {
    throw new Error("Nominal hadiah harus lebih dari Rp 0.");
  }

  const patch = {
    title: title.trim(),
    reward: cleanReward,
    targetChild: ["kaivan", "zafira", "both"].includes(targetChild) ? targetChild : "both",
    description: (description || "").trim(),
    updatedAt: Date.now()
  };

  if (mode === "demo") {
    const dbObj = await loadDemoDb();
    const idx = dbObj.tasks.findIndex((t) => t.id === taskId);
    if (idx === -1) throw new Error("Tugas tidak ditemukan.");
    dbObj.tasks[idx] = { ...dbObj.tasks[idx], ...patch };
    saveDemoDb(dbObj);
    return;
  }

  const { doc, updateDoc } = fsApi;
  await updateDoc(doc(firestoreDb, "tasks", taskId), patch);
}

export async function deleteTask(taskId) {
  if (mode === "demo") {
    const dbObj = await loadDemoDb();
    dbObj.tasks = dbObj.tasks.filter((t) => t.id !== taskId);
    saveDemoDb(dbObj);
    return;
  }

  const { doc, deleteDoc } = fsApi;
  await deleteDoc(doc(firestoreDb, "tasks", taskId));
}

/* ============================================================================
   KLAIM TUGAS (ANAK) & VERIFIKASI APPROVAL (ORANG TUA)
   ============================================================================ */

export async function submitClaim({ task, childId, childName, childNote }) {
  const payload = {
    taskId: task.id,
    taskTitle: task.title,
    reward: Math.round(Number(task.reward) || 0),
    childId,
    childName,
    childNote: (childNote || "").trim(),
    status: "pending",
    createdAt: Date.now(),
    reviewedAt: null,
    reviewedBy: null,
    parentNote: ""
  };

  if (mode === "demo") {
    const dbObj = await loadDemoDb();
    dbObj.claims.unshift({ id: generateId("claim"), ...payload });
    saveDemoDb(dbObj);
    return;
  }

  const { collection, addDoc } = fsApi;
  await addDoc(collection(firestoreDb, "claims"), payload);
}

/**
 * Menyetujui (accepted) atau menolak (declined) klaim secara atomik.
 * Saldo anak HANYA bertambah apabila status diubah menjadi 'accepted'.
 */
export async function reviewClaim({ claimId, decision, parentName, parentNote = "" }) {
  if (!["accepted", "declined"].includes(decision)) {
    throw new Error("Keputusan verifikasi tidak valid.");
  }
  const now = Date.now();
  const cleanNote = (parentNote || "").trim();

  if (mode === "demo") {
    const dbObj = await loadDemoDb();
    const claim = dbObj.claims.find((c) => c.id === claimId);
    if (!claim) throw new Error("Data klaim tidak ditemukan.");
    if (claim.status !== "pending") {
      throw new Error("Klaim ini sudah diproses sebelumnya.");
    }

    claim.status = decision;
    claim.reviewedAt = now;
    claim.reviewedBy = parentName;
    claim.parentNote = cleanNote;

    if (decision === "accepted") {
      const childAcc = dbObj.accounts[claim.childId];
      if (!childAcc) throw new Error("Akun anak tidak ditemukan.");
      childAcc.balance = (Number(childAcc.balance) || 0) + (Number(claim.reward) || 0);
    }

    saveDemoDb(dbObj);
    return;
  }

  const { doc, runTransaction } = fsApi;
  const claimRef = doc(firestoreDb, "claims", claimId);

  await runTransaction(firestoreDb, async (tx) => {
    const claimSnap = await tx.get(claimRef);
    if (!claimSnap.exists()) throw new Error("Data klaim tidak ditemukan.");

    const claim = claimSnap.data();
    if (claim.status !== "pending") {
      throw new Error("Klaim ini sudah diproses oleh orang tua lain.");
    }

    if (decision === "accepted") {
      const childRef = doc(firestoreDb, "accounts", claim.childId);
      const childSnap = await tx.get(childRef);
      if (!childSnap.exists()) throw new Error("Akun anak tidak ditemukan.");

      const currentBalance = Number(childSnap.data().balance) || 0;
      const newBalance = currentBalance + (Number(claim.reward) || 0);
      tx.update(childRef, { balance: newBalance });
    }

    tx.update(claimRef, {
      status: decision,
      reviewedAt: now,
      reviewedBy: parentName,
      parentNote: cleanNote
    });
  });
}

/* ============================================================================
   PENCAIRAN SALDO / CASH OUT (ORANG TUA)
   ============================================================================ */

export async function cashOutBalance({ childId, amount, note, parentName }) {
  const cleanAmount = Math.round(Number(amount));
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    throw new Error("Nominal pencairan harus lebih dari Rp 0.");
  }

  const now = Date.now();
  const cleanNote = (note || "").trim();

  if (mode === "demo") {
    const dbObj = await loadDemoDb();
    const childAcc = dbObj.accounts[childId];
    if (!childAcc) throw new Error("Akun anak tidak ditemukan.");
    const currentBalance = Number(childAcc.balance) || 0;
    if (cleanAmount > currentBalance) {
      throw new Error("Nominal pencairan melebihi saldo aktif anak.");
    }

    const remainingBalance = currentBalance - cleanAmount;
    childAcc.balance = remainingBalance;

    dbObj.cashouts.unshift({
      id: generateId("cashout"),
      childId,
      childName: childAcc.name,
      amount: cleanAmount,
      previousBalance: currentBalance,
      remainingBalance,
      note: cleanNote,
      processedBy: parentName,
      createdAt: now
    });

    saveDemoDb(dbObj);
    return;
  }

  const { doc, collection, runTransaction } = fsApi;
  const childRef = doc(firestoreDb, "accounts", childId);
  const cashoutRef = doc(collection(firestoreDb, "cashouts"));

  await runTransaction(firestoreDb, async (tx) => {
    const childSnap = await tx.get(childRef);
    if (!childSnap.exists()) throw new Error("Akun anak tidak ditemukan.");

    const childData = childSnap.data();
    const currentBalance = Number(childData.balance) || 0;
    if (cleanAmount > currentBalance) {
      throw new Error("Nominal pencairan melebihi saldo aktif anak.");
    }

    const remainingBalance = currentBalance - cleanAmount;
    tx.update(childRef, { balance: remainingBalance });
    tx.set(cashoutRef, {
      childId,
      childName: childData.name,
      amount: cleanAmount,
      previousBalance: currentBalance,
      remainingBalance,
      note: cleanNote,
      processedBy: parentName,
      createdAt: now
    });
  });
}

/* ============================================================================
   TARGET TABUNGAN / WISHLIST SEDERHANA (ANAK)
   ============================================================================ */

export async function updateWishlist(childId, wishlist) {
  let payload = null;
  if (wishlist) {
    const cleanPrice = Math.round(Number(wishlist.targetPrice));
    if (!wishlist.itemName.trim()) {
      throw new Error("Nama barang target tabungan wajib diisi.");
    }
    if (!Number.isFinite(cleanPrice) || cleanPrice <= 0) {
      throw new Error("Harga target harus lebih dari Rp 0.");
    }
    payload = {
      itemName: wishlist.itemName.trim(),
      targetPrice: cleanPrice,
      updatedAt: Date.now()
    };
  }

  if (mode === "demo") {
    const dbObj = await loadDemoDb();
    if (!dbObj.accounts[childId]) throw new Error("Akun anak tidak ditemukan.");
    dbObj.accounts[childId].wishlist = payload;
    saveDemoDb(dbObj);
    return;
  }

  const { doc, updateDoc } = fsApi;
  await updateDoc(doc(firestoreDb, "accounts", childId), {
    wishlist: payload
  });
}
