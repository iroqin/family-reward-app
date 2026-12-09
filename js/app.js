/**
 * Aplikasi Utama: Tabungan Tugas Keluarga (Reward Rupiah)
 * Mengatur autentikasi 4 akun tetap, dasbor Orang Tua (Qori & Marini),
 * dasbor Anak (Kaivan & Zafira), dan sinkronisasi UI real-time.
 */

import {
  FIXED_ACCOUNTS,
  cashOutBalance,
  changePassword,
  createTask,
  deleteTask,
  getDatabaseMode,
  initDatabase,
  reviewClaim,
  submitClaim,
  subscribeData,
  updateTask,
  updateWishlist,
  verifyLogin
} from "./db.js";

import {
  escapeHTML,
  formatDateTime,
  formatRupiah,
  getPasswordCooldownInfo,
  getStatusLabel,
  getTargetLabel
} from "./utils.js";

const SESSION_KEY = "family_reward_active_account_id";

const appState = {
  dbMode: "demo",
  accounts: [],
  tasks: [],
  claims: [],
  cashouts: [],
  selectedLoginAccountId: null,
  currentUserId: null,
  activeParentTab: "approvals",
  activeChildTab: "tasks",
  parentFilterChild: "all",
  parentFilterStatus: "all",
  childHistoryFilter: "all",
  confirmCallback: null
};

/* ============================================================================
   DOM HELPERS & TOAST
   ============================================================================ */

const $ = (id) => document.getElementById(id);

function showToast(message, type = "info") {
  const container = $("toast-container");
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  const icon = type === "success" ? "✅" : type === "error" ? "⚠️" : type === "warning" ? "ℹ️" : "✨";
  toast.innerHTML = `<span>${icon}</span><span>${escapeHTML(message)}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transition = "opacity 0.25s ease";
    setTimeout(() => toast.remove(), 260);
  }, 3600);
}

function openModal(modalId) {
  const el = $(modalId);
  if (!el) return;
  el.classList.remove("hidden");
}

function closeModal(modalId) {
  const el = $(modalId);
  if (!el) return;
  el.classList.add("hidden");
}

function openConfirmModal(title, message, onConfirm) {
  $("modal-confirm-title").textContent = title;
  $("modal-confirm-message").textContent = message;
  appState.confirmCallback = onConfirm;
  openModal("modal-confirm");
}

function getAccountById(id) {
  return (
    appState.accounts.find((a) => a.id === id) ||
    FIXED_ACCOUNTS.find((a) => a.id === id) ||
    null
  );
}

function getCurrentUser() {
  if (!appState.currentUserId) return null;
  return getAccountById(appState.currentUserId);
}

/* ============================================================================
   TEMA & STATUS SINKRONISASI
   ============================================================================ */

function applyThemeForUser(user) {
  document.body.classList.remove(
    "theme-neutral",
    "theme-parent",
    "theme-child-kaivan",
    "theme-child-zafira"
  );

  if (!user) {
    document.body.classList.add("theme-neutral");
    return;
  }

  if (user.role === "parent") {
    document.body.classList.add("theme-parent");
  } else if (user.id === "kaivan") {
    document.body.classList.add("theme-child-kaivan");
  } else {
    document.body.classList.add("theme-child-zafira");
  }
}

function updateSyncIndicators(mode, errorMsg = "") {
  const loginPill = $("login-sync-pill");
  const loginText = $("login-sync-text");
  const topbarSync = $("topbar-sync-status");
  const topbarText = $("topbar-sync-text");
  const banner = $("mode-banner");

  loginPill.classList.remove("sync-online", "sync-demo", "sync-error");
  topbarSync.classList.remove("sync-online", "sync-demo", "sync-error");
  banner.classList.remove("error");

  if (mode === "firebase") {
    loginPill.classList.add("sync-online");
    topbarSync.classList.add("sync-online");
    loginText.textContent = "Cloud Sync Aktif • Firebase Firestore";
    topbarText.textContent = "Cloud Sync • Firestore";
    banner.classList.add("hidden");
  } else if (mode === "demo") {
    loginPill.classList.add("sync-demo");
    topbarSync.classList.add("sync-demo");
    loginText.textContent = "Mode Demo Lokal (Browser)";
    topbarText.textContent = "Mode Demo Lokal";
    banner.innerHTML =
      '<strong>Mode Demo Lokal Aktif:</strong> Data saat ini tersimpan di browser perangkat ini saja. Untuk sinkronisasi cloud antar perangkat, isi <code>firebaseConfig</code> di file <code>js/firebase-config.js</code>.';
    banner.classList.remove("hidden");
  } else {
    loginPill.classList.add("sync-error");
    topbarSync.classList.add("sync-error");
    loginText.textContent = "Koneksi Firebase Bermasalah";
    topbarText.textContent = "Koneksi Terputus";
    banner.classList.add("error");
    banner.innerHTML = `<strong>Gagal terhubung ke Firestore:</strong> ${escapeHTML(
      errorMsg || "Periksa kembali firebaseConfig dan Firestore Rules Anda."
    )}`;
    banner.classList.remove("hidden");
  }
}

/* ============================================================================
   RENDER LOGIN VIEW (4 AKUN TETAP)
   ============================================================================ */

function renderAccountSelector() {
  const grid = $("account-selector-section");
  const accounts = appState.accounts.length > 0 ? appState.accounts : FIXED_ACCOUNTS;

  grid.innerHTML = accounts
    .map((acc) => {
      const roleClass = acc.role === "parent" ? "parent" : "child";
      const roleLabel = acc.role === "parent" ? "Orang Tua" : "Anak";
      const subText =
        acc.role === "parent"
          ? "Kelola tugas, verifikasi & pencairan"
          : `Saldo aktif: ${formatRupiah(acc.balance || 0)}`;

      return `
        <button type="button" class="account-card" data-select-account="${escapeHTML(acc.id)}">
          <div class="account-avatar avatar-${escapeHTML(acc.id)}">${acc.emoji || "👤"}</div>
          <div class="account-card-info">
            <span class="role-badge ${roleClass}">${roleLabel}</span>
            <div class="account-card-name">${escapeHTML(acc.name)}</div>
            <div class="account-card-sub">${escapeHTML(subText)}</div>
          </div>
          <span class="account-card-arrow" aria-hidden="true">→</span>
        </button>
      `;
    })
    .join("");
}

function selectAccountForLogin(accountId) {
  const acc = getAccountById(accountId);
  if (!acc) return;

  appState.selectedLoginAccountId = accountId;

  const avatar = $("selected-avatar");
  avatar.className = `account-avatar lg avatar-${acc.id}`;
  avatar.textContent = acc.emoji || "👤";

  const roleBadge = $("selected-role-badge");
  roleBadge.className = `role-badge ${acc.role}`;
  roleBadge.textContent = acc.role === "parent" ? "Orang Tua" : "Anak";

  $("selected-name").textContent = acc.name;
  $("login-password").value = "";
  $("login-password").type = "password";
  $("login-error").classList.add("hidden");
  $("login-error").textContent = "";

  $("account-selector-section").classList.add("hidden");
  $("password-panel").classList.remove("hidden");

  setTimeout(() => $("login-password").focus(), 40);
}

function backToAccountSelector() {
  appState.selectedLoginAccountId = null;
  $("password-panel").classList.add("hidden");
  $("account-selector-section").classList.remove("hidden");
}

/* ============================================================================
   NAVIGASI VIEW UTAMA
   ============================================================================ */

function renderApp() {
  const user = getCurrentUser();
  applyThemeForUser(user);

  if (!user) {
    $("app-shell").classList.add("hidden");
    $("login-view").classList.remove("hidden");
    renderAccountSelector();
    return;
  }

  $("login-view").classList.add("hidden");
  $("app-shell").classList.remove("hidden");

  // Update Topbar
  const topAvatar = $("topbar-avatar");
  topAvatar.className = `account-avatar sm avatar-${user.id}`;
  topAvatar.textContent = user.emoji || "👤";
  $("topbar-name").textContent = user.name;

  const topRole = $("topbar-role-badge");
  topRole.className = `role-badge ${user.role}`;
  topRole.textContent = user.role === "parent" ? "Orang Tua" : "Anak";

  if (user.role === "parent") {
    $("child-dashboard").classList.add("hidden");
    $("parent-dashboard").classList.remove("hidden");
    renderParentDashboard();
  } else {
    $("parent-dashboard").classList.add("hidden");
    $("child-dashboard").classList.remove("hidden");
    renderChildDashboard(user);
  }
}

/* ============================================================================
   RENDER DASBOR ORANG TUA (QORI & MARINI)
   ============================================================================ */

function renderParentDashboard() {
  renderParentChildBalances();
  renderParentPendingApprovals();
  renderParentTasks();
  renderParentHistory();
  renderParentCashouts();
}

function renderParentChildBalances() {
  const container = $("parent-child-balances");
  const children = ["kaivan", "zafira"].map((id) => getAccountById(id)).filter(Boolean);

  container.innerHTML = children
    .map((child) => {
      const childPending = appState.claims.filter(
        (c) => c.childId === child.id && c.status === "pending"
      );
      const pendingSum = childPending.reduce((sum, c) => sum + (Number(c.reward) || 0), 0);
      const balance = Number(child.balance) || 0;

      const wishlistLine = child.wishlist
        ? `Target: ${escapeHTML(child.wishlist.itemName)} (${formatRupiah(
            child.wishlist.targetPrice
          )})`
        : "Belum ada target wishlist";

      return `
        <article class="child-balance-card ${escapeHTML(child.id)}">
          <div class="child-balance-head">
            <div class="child-balance-id">
              <div class="account-avatar sm avatar-${escapeHTML(child.id)}">${child.emoji}</div>
              <div>
                <h3>${escapeHTML(child.name)}</h3>
                <span class="muted small-text">Saldo Aktif Disetujui</span>
              </div>
            </div>
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              data-open-cashout="${escapeHTML(child.id)}"
              ${balance <= 0 ? "disabled" : ""}
              title="${balance <= 0 ? "Saldo masih Rp 0" : "Cairkan saldo tunai"}"
            >
              💵 Cairkan Saldo
            </button>
          </div>

          <div class="balance-amount-big">${formatRupiah(balance)}</div>

          <div class="balance-meta-row">
            <span>🎯 ${wishlistLine}</span>
            <span class="pending-chip">
              ⏳ ${childPending.length} pending (${formatRupiah(pendingSum)})
            </span>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderParentPendingApprovals() {
  const pendingClaims = appState.claims.filter((c) => c.status === "pending");
  const badge = $("pending-count-badge");
  badge.textContent = String(pendingClaims.length);
  badge.classList.toggle("hidden", pendingClaims.length === 0);

  const list = $("parent-pending-list");
  if (pendingClaims.length === 0) {
    list.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">🎉</div>
        <h3>Semua Klaim Sudah Diverifikasi</h3>
        <p>Belum ada pengajuan tugas baru yang menunggu konfirmasi dari Kaivan atau Zafira.</p>
      </div>
    `;
    return;
  }

  list.innerHTML = pendingClaims
    .map(
      (claim) => `
      <article class="item-card status-pending">
        <div class="item-main">
          <div class="item-top-row">
            <span class="target-badge target-${escapeHTML(claim.childId)}">${escapeHTML(
        claim.childName
      )}</span>
            <span class="status-badge pending">⏳ Menunggu Konfirmasi</span>
          </div>
          <div class="item-title">${escapeHTML(claim.taskTitle)}</div>
          <div class="item-meta">
            <span>🕒 Diajukan: ${formatDateTime(claim.createdAt)}</span>
          </div>
          ${
            claim.childNote
              ? `<div class="note-box"><strong>Catatan ${escapeHTML(
                  claim.childName
                )}:</strong> ${escapeHTML(claim.childNote)}</div>`
              : ""
          }
        </div>
        <div class="item-right">
          <div class="item-amount positive">+ ${formatRupiah(claim.reward)}</div>
          <div class="approval-actions">
            <button type="button" class="btn btn-success btn-sm" data-accept-claim="${escapeHTML(
              claim.id
            )}">
              ✓ Accept (Terima)
            </button>
            <button type="button" class="btn btn-danger-outline btn-sm" data-decline-claim="${escapeHTML(
              claim.id
            )}">
              ✕ Decline (Tolak)
            </button>
          </div>
        </div>
      </article>
    `
    )
    .join("");
}

function renderParentTasks() {
  const container = $("parent-tasks-list");
  if (appState.tasks.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">📋</div>
        <h3>Belum Ada Tugas</h3>
        <p>Klik tombol <strong>+ Tambah Tugas</strong> untuk membuat tugas harian pertama.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = appState.tasks
    .map(
      (task) => `
      <article class="task-card">
        <div>
          <div class="task-card-top">
            <h3 class="task-title">${escapeHTML(task.title)}</h3>
            <span class="reward-pill">${formatRupiah(task.reward)}</span>
          </div>
          ${
            task.description
              ? `<p class="task-desc">${escapeHTML(task.description)}</p>`
              : ""
          }
        </div>

        <div class="task-card-footer">
          <span class="target-badge target-${escapeHTML(task.targetChild)}">
            ${escapeHTML(getTargetLabel(task.targetChild))}
          </span>
          <div class="card-actions">
            <button type="button" class="btn btn-ghost btn-sm" data-edit-task="${escapeHTML(
              task.id
            )}">
              ✏️ Edit
            </button>
            <button type="button" class="btn btn-ghost btn-sm danger-text" data-delete-task="${escapeHTML(
              task.id
            )}">
              🗑️ Hapus
            </button>
          </div>
        </div>
      </article>
    `
    )
    .join("");
}

function renderParentHistory() {
  const filtered = appState.claims.filter((c) => {
    const matchChild =
      appState.parentFilterChild === "all" || c.childId === appState.parentFilterChild;
    const matchStatus =
      appState.parentFilterStatus === "all" || c.status === appState.parentFilterStatus;
    return matchChild && matchStatus;
  });

  const totalNominal = filtered.reduce((sum, c) => sum + (Number(c.reward) || 0), 0);
  $("filter-summary").textContent = `Menampilkan ${filtered.length} riwayat • Total nilai: ${formatRupiah(
    totalNominal
  )}`;

  const list = $("parent-history-list");
  if (filtered.length === 0) {
    list.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">🔍</div>
        <h3>Tidak Ada Riwayat yang Cocok</h3>
        <p>Coba ubah filter anak atau status di atas untuk melihat data lainnya.</p>
      </div>
    `;
    return;
  }

  list.innerHTML = filtered
    .map((claim) => {
      const reviewMeta = claim.reviewedAt
        ? `<span>👤 Ditinjau oleh <strong>${escapeHTML(
            claim.reviewedBy || "Orang Tua"
          )}</strong> • ${formatDateTime(claim.reviewedAt)}</span>`
        : "";

      return `
        <article class="item-card status-${escapeHTML(claim.status)}">
          <div class="item-main">
            <div class="item-top-row">
              <span class="target-badge target-${escapeHTML(claim.childId)}">${escapeHTML(
        claim.childName
      )}</span>
              <span class="status-badge ${escapeHTML(claim.status)}">${escapeHTML(
        getStatusLabel(claim.status)
      )}</span>
            </div>
            <div class="item-title">${escapeHTML(claim.taskTitle)}</div>
            <div class="item-meta">
              <span>🕒 Diajukan: ${formatDateTime(claim.createdAt)}</span>
              ${reviewMeta}
            </div>
            ${
              claim.childNote
                ? `<div class="note-box"><strong>Catatan ${escapeHTML(
                    claim.childName
                  )}:</strong> ${escapeHTML(claim.childNote)}</div>`
                : ""
            }
            ${
              claim.parentNote
                ? `<div class="note-box ${
                    claim.status === "declined" ? "decline-reason" : ""
                  }"><strong>Catatan Orang Tua:</strong> ${escapeHTML(claim.parentNote)}</div>`
                : ""
            }
          </div>
          <div class="item-right">
            <div class="item-amount ${claim.status === "accepted" ? "positive" : ""}">
              ${claim.status === "accepted" ? "+ " : ""}${formatRupiah(claim.reward)}
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderParentCashouts() {
  const list = $("parent-cashouts-list");
  if (appState.cashouts.length === 0) {
    list.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">💵</div>
        <h3>Belum Ada Riwayat Pencairan</h3>
        <p>Ketika uang tunai asli sudah diberikan kepada Kaivan atau Zafira, gunakan tombol <strong>Cairkan Saldo</strong> agar pencatatan tetap akurat.</p>
      </div>
    `;
    return;
  }

  list.innerHTML = appState.cashouts
    .map(
      (item) => `
      <article class="item-card cashout-item">
        <div class="item-main">
          <div class="item-top-row">
            <span class="target-badge target-${escapeHTML(item.childId)}">${escapeHTML(
        item.childName
      )}</span>
            <span class="status-badge accepted">💵 Pencairan Tunai</span>
          </div>
          <div class="item-title">Dicairkan oleh ${escapeHTML(item.processedBy)}</div>
          <div class="item-meta">
            <span>🕒 ${formatDateTime(item.createdAt)}</span>
            <span>Saldo: ${formatRupiah(item.previousBalance)} → ${formatRupiah(
        item.remainingBalance
      )}</span>
          </div>
          ${
            item.note
              ? `<div class="note-box"><strong>Catatan:</strong> ${escapeHTML(item.note)}</div>`
              : ""
          }
        </div>
        <div class="item-right">
          <div class="item-amount negative">- ${formatRupiah(item.amount)}</div>
        </div>
      </article>
    `
    )
    .join("");
}

/* ============================================================================
   RENDER DASBOR ANAK (KAIVAN & ZAFIRA)
   ============================================================================ */

function renderChildDashboard(child) {
  const myClaims = appState.claims.filter((c) => c.childId === child.id);
  const myPendingClaims = myClaims.filter((c) => c.status === "pending");
  const myCashouts = appState.cashouts.filter((c) => c.childId === child.id);

  const approvedBalance = Number(child.balance) || 0;
  const pendingBalance = myPendingClaims.reduce((sum, c) => sum + (Number(c.reward) || 0), 0);

  $("child-greeting").textContent = `Halo, ${child.name}! ${child.emoji || "🌟"}`;
  $("child-approved-balance").textContent = formatRupiah(approvedBalance);
  $("child-pending-balance").textContent = formatRupiah(pendingBalance);
  $("child-pending-count-text").textContent = `${myPendingClaims.length} tugas menunggu konfirmasi Orang Tua`;

  renderChildWishlist(child, approvedBalance);
  renderChildTasks(child);
  renderChildHistory(myClaims);
  renderChildCashouts(myCashouts);
}

function renderChildWishlist(child, approvedBalance) {
  const wishlist = child.wishlist;
  const titleEl = $("wishlist-title");
  const subtitleEl = $("wishlist-subtitle");
  const progressWrap = $("wishlist-progress-wrap");

  if (!wishlist || !wishlist.itemName || !wishlist.targetPrice) {
    titleEl.textContent = "Belum ada target tabungan";
    subtitleEl.textContent =
      "Tulis 1 barang atau keinginan beserta harganya untuk melihat persentase progres tabunganmu.";
    progressWrap.classList.add("hidden");
    return;
  }

  const targetPrice = Number(wishlist.targetPrice);
  const rawPct = targetPrice > 0 ? (approvedBalance / targetPrice) * 100 : 0;
  const clampedPct = Math.min(100, Math.max(0, Math.round(rawPct)));
  const remaining = Math.max(0, targetPrice - approvedBalance);

  titleEl.textContent = wishlist.itemName;
  subtitleEl.textContent = `Harga target: ${formatRupiah(targetPrice)}`;
  progressWrap.classList.remove("hidden");

  $("wishlist-current-of-target").textContent = `${formatRupiah(approvedBalance)} / ${formatRupiah(
    targetPrice
  )}`;
  $("wishlist-percent").textContent = `${clampedPct}%`;

  const fill = $("wishlist-progress-fill");
  fill.style.width = `${clampedPct}%`;
  fill.classList.toggle("complete", clampedPct >= 100);
  $("wishlist-progressbar").setAttribute("aria-valuenow", String(clampedPct));

  const remEl = $("wishlist-remaining-text");
  if (remaining === 0) {
    remEl.textContent = "🎉 Hore! Saldo tabunganmu sudah cukup untuk mencapai target ini!";
    remEl.classList.add("achieved");
  } else {
    remEl.textContent = `Kurang ${formatRupiah(remaining)} lagi untuk mencapai target. Semangat!`;
    remEl.classList.remove("achieved");
  }
}

function renderChildTasks(child) {
  const availableTasks = appState.tasks.filter(
    (t) => t.targetChild === "both" || t.targetChild === child.id
  );

  const container = $("child-tasks-list");
  if (availableTasks.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">⭐</div>
        <h3>Belum Ada Tugas Tersedia</h3>
        <p>Tunggu Ayah atau Ibu menambahkan daftar tugas harian ya!</p>
      </div>
    `;
    return;
  }

  container.innerHTML = availableTasks
    .map(
      (task) => `
      <article class="task-card">
        <div>
          <div class="task-card-top">
            <h3 class="task-title">${escapeHTML(task.title)}</h3>
            <span class="reward-pill">${formatRupiah(task.reward)}</span>
          </div>
          ${
            task.description
              ? `<p class="task-desc">${escapeHTML(task.description)}</p>`
              : ""
          }
        </div>
        <div class="task-card-footer">
          <span class="target-badge target-${escapeHTML(task.targetChild)}">
            ${escapeHTML(getTargetLabel(task.targetChild))}
          </span>
          <button type="button" class="btn btn-primary btn-sm" data-open-claim="${escapeHTML(
            task.id
          )}">
            ✓ Klaim Selesai
          </button>
        </div>
      </article>
    `
    )
    .join("");
}

function renderChildHistory(myClaims) {
  const filtered =
    appState.childHistoryFilter === "all"
      ? myClaims
      : myClaims.filter((c) => c.status === appState.childHistoryFilter);

  const list = $("child-history-list");
  if (filtered.length === 0) {
    list.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">📜</div>
        <h3>Belum Ada Riwayat Klaim</h3>
        <p>Selesaikan tugas di tab <strong>Tugas Tersedia</strong> lalu klik <strong>Klaim Selesai</strong>.</p>
      </div>
    `;
    return;
  }

  list.innerHTML = filtered
    .map((claim) => {
      const reviewInfo = claim.reviewedAt
        ? `<span>👤 Ditinjau ${escapeHTML(claim.reviewedBy || "Orang Tua")} • ${formatDateTime(
            claim.reviewedAt
          )}</span>`
        : "<span>⏳ Menunggu dicek oleh Qori / Marini</span>";

      return `
        <article class="item-card status-${escapeHTML(claim.status)}">
          <div class="item-main">
            <div class="item-top-row">
              <span class="status-badge ${escapeHTML(claim.status)}">${escapeHTML(
        getStatusLabel(claim.status)
      )}</span>
            </div>
            <div class="item-title">${escapeHTML(claim.taskTitle)}</div>
            <div class="item-meta">
              <span>🕒 Diklaim: ${formatDateTime(claim.createdAt)}</span>
              ${reviewInfo}
            </div>
            ${
              claim.childNote
                ? `<div class="note-box"><strong>Catatanku:</strong> ${escapeHTML(
                    claim.childNote
                  )}</div>`
                : ""
            }
            ${
              claim.parentNote
                ? `<div class="note-box ${
                    claim.status === "declined" ? "decline-reason" : ""
                  }"><strong>Pesan Orang Tua:</strong> ${escapeHTML(claim.parentNote)}</div>`
                : ""
            }
          </div>
          <div class="item-right">
            <div class="item-amount ${claim.status === "accepted" ? "positive" : ""}">
              ${claim.status === "accepted" ? "+ " : ""}${formatRupiah(claim.reward)}
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderChildCashouts(myCashouts) {
  const list = $("child-cashouts-list");
  if (myCashouts.length === 0) {
    list.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">💵</div>
        <h3>Belum Ada Pencairan Uang Tunai</h3>
        <p>Riwayat pencairan akan muncul di sini saat Orang Tua mencairkan saldo tabunganmu menjadi uang tunai.</p>
      </div>
    `;
    return;
  }

  list.innerHTML = myCashouts
    .map(
      (item) => `
      <article class="item-card cashout-item">
        <div class="item-main">
          <div class="item-top-row">
            <span class="status-badge accepted">💵 Uang Tunai Diterima</span>
          </div>
          <div class="item-title">Diberikan oleh ${escapeHTML(item.processedBy)}</div>
          <div class="item-meta">
            <span>🕒 ${formatDateTime(item.createdAt)}</span>
            <span>Sisa saldo: ${formatRupiah(item.remainingBalance)}</span>
          </div>
          ${
            item.note
              ? `<div class="note-box"><strong>Catatan:</strong> ${escapeHTML(item.note)}</div>`
              : ""
          }
        </div>
        <div class="item-right">
          <div class="item-amount negative">${formatRupiah(item.amount)}</div>
        </div>
      </article>
    `
    )
    .join("");
}

/* ============================================================================
   MODAL OPENERS & FORM HANDLERS
   ============================================================================ */

function openTaskModal(taskId = null) {
  const isEdit = Boolean(taskId);
  const task = isEdit ? appState.tasks.find((t) => t.id === taskId) : null;

  $("modal-task-title").textContent = isEdit ? "Edit Tugas" : "Tambah Tugas Baru";
  $("task-id").value = task ? task.id : "";
  $("task-title").value = task ? task.title : "";
  $("task-reward").value = task ? String(task.reward) : "";
  $("task-target").value = task ? task.targetChild : "both";
  $("task-desc").value = task ? task.description || "" : "";
  $("task-reward-preview").textContent = `Format: ${formatRupiah(task ? task.reward : 0)}`;

  openModal("modal-task");
  setTimeout(() => $("task-title").focus(), 40);
}

function openDeclineModal(claimId) {
  const claim = appState.claims.find((c) => c.id === claimId);
  if (!claim) return;

  $("decline-claim-id").value = claim.id;
  $("decline-claim-summary").textContent = `Menolak klaim "${claim.taskTitle}" (${formatRupiah(
    claim.reward
  )}) yang diajukan oleh ${claim.childName}. Saldo anak tidak akan bertambah.`;
  $("decline-note").value = "";
  openModal("modal-decline");
  setTimeout(() => $("decline-note").focus(), 40);
}

function openCashoutModal(childId) {
  const child = getAccountById(childId);
  if (!child) return;

  const balance = Number(child.balance) || 0;
  if (balance <= 0) {
    showToast(`Saldo aktif ${child.name} saat ini masih Rp 0.`, "warning");
    return;
  }

  $("cashout-child-id").value = child.id;
  $("cashout-child-name").textContent = child.name;
  $("cashout-available-balance").textContent = formatRupiah(balance);
  $("cashout-amount").value = "";
  $("cashout-amount").max = String(balance);
  $("cashout-note").value = "";
  $("cashout-error").classList.add("hidden");
  $("cashout-amount-preview").textContent = `Sisa saldo setelah dicairkan: ${formatRupiah(balance)}`;

  openModal("modal-cashout");
  setTimeout(() => $("cashout-amount").focus(), 40);
}

function openClaimModal(taskId) {
  const task = appState.tasks.find((t) => t.id === taskId);
  if (!task) return;

  $("claim-task-id").value = task.id;
  $("claim-task-name").textContent = task.title;
  $("claim-task-reward").textContent = formatRupiah(task.reward);
  $("claim-child-note").value = "";
  openModal("modal-claim");
  setTimeout(() => $("claim-child-note").focus(), 40);
}

function openWishlistModal() {
  const child = getCurrentUser();
  if (!child || child.role !== "child") return;

  const wl = child.wishlist;
  $("wishlist-item-name").value = wl ? wl.itemName : "";
  $("wishlist-target-price").value = wl ? String(wl.targetPrice) : "";
  $("wishlist-price-preview").textContent = `Format: ${formatRupiah(wl ? wl.targetPrice : 0)}`;
  $("btn-clear-wishlist").classList.toggle("hidden", !wl);

  openModal("modal-wishlist");
  setTimeout(() => $("wishlist-item-name").focus(), 40);
}

function openChangePasswordModal() {
  const user = getCurrentUser();
  if (!user) return;

  $("old-password").value = "";
  $("new-password").value = "";
  $("confirm-password").value = "";
  $("change-password-error").classList.add("hidden");

  const cooldown = getPasswordCooldownInfo(user.lastPasswordChangedAt);
  const banner = $("password-cooldown-banner");
  const submitBtn = $("btn-submit-password");
  const inputs = [$("old-password"), $("new-password"), $("confirm-password")];

  if (!cooldown.allowed) {
    banner.innerHTML = `<strong>Batas Ganti Password Aktif:</strong> Anda terakhir mengganti password pada <strong>${formatDateTime(
      user.lastPasswordChangedAt
    )}</strong>. Anda dapat menggantinya lagi pada <strong>${formatDateTime(
      cooldown.nextAllowedAt
    )}</strong> (sisa ${escapeHTML(cooldown.remainingText)}).`;
    banner.classList.remove("hidden");
    submitBtn.disabled = true;
    inputs.forEach((el) => (el.disabled = true));
  } else {
    banner.classList.add("hidden");
    submitBtn.disabled = false;
    inputs.forEach((el) => (el.disabled = false));
  }

  openModal("modal-password");
}

/* ============================================================================
   EVENT LISTENERS
   ============================================================================ */

function bindEvents() {
  // Pilih akun di halaman login
  $("account-selector-section").addEventListener("click", (e) => {
    const card = e.target.closest("[data-select-account]");
    if (!card) return;
    selectAccountForLogin(card.getAttribute("data-select-account"));
  });

  $("btn-back-accounts").addEventListener("click", backToAccountSelector);

  // Toggle tampil/sembunyi password
  document.addEventListener("click", (e) => {
    const eyeBtn = e.target.closest("[data-toggle-password]");
    if (!eyeBtn) return;
    const targetInput = $(eyeBtn.getAttribute("data-toggle-password"));
    if (!targetInput) return;
    targetInput.type = targetInput.type === "password" ? "text" : "password";
  });

  // Submit login
  $("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const accountId = appState.selectedLoginAccountId;
    const rawPassword = $("login-password").value;
    const errBox = $("login-error");

    if (!accountId) return;
    if (!rawPassword) {
      errBox.textContent = "Silakan masukkan password atau PIN terlebih dahulu.";
      errBox.classList.remove("hidden");
      return;
    }

    const submitBtn = $("btn-login-submit");
    submitBtn.disabled = true;
    submitBtn.textContent = "Memeriksa...";
    errBox.classList.add("hidden");

    try {
      const res = await verifyLogin(accountId, rawPassword);
      if (!res.ok) {
        errBox.textContent = res.error || "Password salah. Silakan coba lagi.";
        errBox.classList.remove("hidden");
        const panel = $("password-panel");
        panel.classList.remove("shake");
        void panel.offsetWidth;
        panel.classList.add("shake");
        $("login-password").select();
        return;
      }

      appState.currentUserId = accountId;
      sessionStorage.setItem(SESSION_KEY, accountId);
      backToAccountSelector();
      renderApp();
      showToast(`Selamat datang, ${res.account.name}!`, "success");
    } catch (err) {
      errBox.textContent = err.message || "Terjadi kesalahan saat memverifikasi login.";
      errBox.classList.remove("hidden");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Masuk ke Dasbor";
    }
  });

  // Logout & buka modal ubah password
  $("btn-logout").addEventListener("click", () => {
    appState.currentUserId = null;
    sessionStorage.removeItem(SESSION_KEY);
    renderApp();
    showToast("Anda telah keluar dari akun.", "info");
  });

  $("btn-open-password-modal").addEventListener("click", openChangePasswordModal);

  // Tab switching Orang Tua
  document.querySelectorAll("[data-parent-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetTab = btn.getAttribute("data-parent-tab");
      appState.activeParentTab = targetTab;

      document.querySelectorAll("[data-parent-tab]").forEach((b) => {
        const active = b.getAttribute("data-parent-tab") === targetTab;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });

      ["approvals", "tasks", "history", "cashouts"].forEach((tab) => {
        $(`parent-tab-${tab}`).classList.toggle("hidden", tab !== targetTab);
      });
    });
  });

  // Tab switching Anak
  document.querySelectorAll("[data-child-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetTab = btn.getAttribute("data-child-tab");
      appState.activeChildTab = targetTab;

      document.querySelectorAll("[data-child-tab]").forEach((b) => {
        const active = b.getAttribute("data-child-tab") === targetTab;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });

      ["tasks", "history", "cashouts"].forEach((tab) => {
        $(`child-tab-${tab}`).classList.toggle("hidden", tab !== targetTab);
      });
    });
  });

  // Filter riwayat Orang Tua
  $("filter-child").addEventListener("change", (e) => {
    appState.parentFilterChild = e.target.value;
    renderParentHistory();
  });

  $("filter-status").addEventListener("change", (e) => {
    appState.parentFilterStatus = e.target.value;
    renderParentHistory();
  });

  // Filter riwayat Anak
  $("child-history-filter").addEventListener("change", (e) => {
    appState.childHistoryFilter = e.target.value;
    const user = getCurrentUser();
    if (user && user.role === "child") {
      const myClaims = appState.claims.filter((c) => c.childId === user.id);
      renderChildHistory(myClaims);
    }
  });

  // Tombol tambah tugas & atur wishlist
  $("btn-add-task").addEventListener("click", () => openTaskModal(null));
  $("btn-edit-wishlist").addEventListener("click", openWishlistModal);

  // Event delegation untuk aksi dinamis (Accept, Decline, Edit/Hapus Tugas, Cashout, Klaim)
  document.addEventListener("click", async (e) => {
    // Tutup modal
    const closeBtn = e.target.closest("[data-close-modal]");
    if (closeBtn) {
      closeModal(closeBtn.getAttribute("data-close-modal"));
      return;
    }

    // Klik backdrop untuk menutup modal
    if (e.target.classList.contains("modal-backdrop")) {
      e.target.classList.add("hidden");
      return;
    }

    // Cairkan saldo
    const cashoutBtn = e.target.closest("[data-open-cashout]");
    if (cashoutBtn) {
      openCashoutModal(cashoutBtn.getAttribute("data-open-cashout"));
      return;
    }

    // Accept klaim
    const acceptBtn = e.target.closest("[data-accept-claim]");
    if (acceptBtn) {
      const claimId = acceptBtn.getAttribute("data-accept-claim");
      const user = getCurrentUser();
      if (!user || user.role !== "parent") return;

      acceptBtn.disabled = true;
      try {
        await reviewClaim({
          claimId,
          decision: "accepted",
          parentName: user.name
        });
        showToast("Klaim disetujui! Saldo anak telah bertambah.", "success");
      } catch (err) {
        showToast(err.message || "Gagal menyetujui klaim.", "error");
      } finally {
        acceptBtn.disabled = false;
      }
      return;
    }

    // Decline klaim (buka modal alasan opsional)
    const declineBtn = e.target.closest("[data-decline-claim]");
    if (declineBtn) {
      openDeclineModal(declineBtn.getAttribute("data-decline-claim"));
      return;
    }

    // Edit tugas
    const editBtn = e.target.closest("[data-edit-task]");
    if (editBtn) {
      openTaskModal(editBtn.getAttribute("data-edit-task"));
      return;
    }

    // Hapus tugas
    const delBtn = e.target.closest("[data-delete-task]");
    if (delBtn) {
      const taskId = delBtn.getAttribute("data-delete-task");
      const task = appState.tasks.find((t) => t.id === taskId);
      if (!task) return;
      openConfirmModal(
        "Hapus Tugas?",
        `Tugas "${task.title}" (${formatRupiah(
          task.reward
        )}) akan dihapus dari daftar. Riwayat klaim sebelumnya tetap aman tersimpan.`,
        async () => {
          try {
            await deleteTask(taskId);
            showToast("Tugas berhasil dihapus.", "success");
          } catch (err) {
            showToast(err.message || "Gagal menghapus tugas.", "error");
          }
        }
      );
      return;
    }

    // Anak klik klaim selesai
    const claimBtn = e.target.closest("[data-open-claim]");
    if (claimBtn) {
      openClaimModal(claimBtn.getAttribute("data-open-claim"));
    }
  });

  // Konfirmasi modal universal
  $("btn-confirm-ok").addEventListener("click", async () => {
    const cb = appState.confirmCallback;
    closeModal("modal-confirm");
    appState.confirmCallback = null;
    if (typeof cb === "function") {
      await cb();
    }
  });

  // Preview format Rupiah live di form
  $("task-reward").addEventListener("input", (e) => {
    $("task-reward-preview").textContent = `Format: ${formatRupiah(e.target.value)}`;
  });

  $("wishlist-target-price").addEventListener("input", (e) => {
    $("wishlist-price-preview").textContent = `Format: ${formatRupiah(e.target.value)}`;
  });

  $("cashout-amount").addEventListener("input", (e) => {
    const child = getAccountById($("cashout-child-id").value);
    const bal = Number(child?.balance) || 0;
    const val = Math.round(Number(e.target.value) || 0);
    const rem = Math.max(0, bal - val);
    $("cashout-amount-preview").textContent =
      val > bal
        ? `Melebihi saldo aktif (${formatRupiah(bal)})!`
        : `Sisa saldo setelah dicairkan: ${formatRupiah(rem)}`;
  });

  $("btn-cashout-all").addEventListener("click", () => {
    const child = getAccountById($("cashout-child-id").value);
    const bal = Number(child?.balance) || 0;
    $("cashout-amount").value = String(bal);
    $("cashout-amount-preview").textContent = "Sisa saldo setelah dicairkan: Rp 0";
  });

  // Submit Form Tugas (Tambah / Edit)
  $("form-task").addEventListener("submit", async (e) => {
    e.preventDefault();
    const user = getCurrentUser();
    if (!user || user.role !== "parent") return;

    const taskId = $("task-id").value;
    const data = {
      title: $("task-title").value,
      reward: $("task-reward").value,
      targetChild: $("task-target").value,
      description: $("task-desc").value,
      createdBy: user.id
    };

    try {
      if (taskId) {
        await updateTask(taskId, data);
        showToast("Tugas berhasil diperbarui.", "success");
      } else {
        await createTask(data);
        showToast("Tugas baru berhasil ditambahkan.", "success");
      }
      closeModal("modal-task");
    } catch (err) {
      showToast(err.message || "Gagal menyimpan tugas.", "error");
    }
  });

  // Submit Form Tolak Klaim
  $("form-decline").addEventListener("submit", async (e) => {
    e.preventDefault();
    const user = getCurrentUser();
    if (!user || user.role !== "parent") return;

    const claimId = $("decline-claim-id").value;
    const parentNote = $("decline-note").value;

    try {
      await reviewClaim({
        claimId,
        decision: "declined",
        parentName: user.name,
        parentNote
      });
      closeModal("modal-decline");
      showToast("Klaim ditolak dan catatan dikirim ke anak.", "warning");
    } catch (err) {
      showToast(err.message || "Gagal menolak klaim.", "error");
    }
  });

  // Submit Form Pencairan Saldo (Cash Out)
  $("form-cashout").addEventListener("submit", async (e) => {
    e.preventDefault();
    const user = getCurrentUser();
    if (!user || user.role !== "parent") return;

    const childId = $("cashout-child-id").value;
    const amount = Number($("cashout-amount").value);
    const note = $("cashout-note").value;
    const errBox = $("cashout-error");
    errBox.classList.add("hidden");

    try {
      await cashOutBalance({
        childId,
        amount,
        note,
        parentName: user.name
      });
      closeModal("modal-cashout");
      showToast(`Pencairan ${formatRupiah(amount)} berhasil dicatat.`, "success");
    } catch (err) {
      errBox.textContent = err.message || "Gagal memproses pencairan saldo.";
      errBox.classList.remove("hidden");
    }
  });

  // Submit Form Klaim Tugas (Anak)
  $("form-claim").addEventListener("submit", async (e) => {
    e.preventDefault();
    const user = getCurrentUser();
    if (!user || user.role !== "child") return;

    const taskId = $("claim-task-id").value;
    const task = appState.tasks.find((t) => t.id === taskId);
    if (!task) {
      showToast("Tugas tidak lagi tersedia.", "error");
      closeModal("modal-claim");
      return;
    }

    try {
      await submitClaim({
        task,
        childId: user.id,
        childName: user.name,
        childNote: $("claim-child-note").value
      });
      closeModal("modal-claim");
      showToast("Tugas berhasil diklaim! Menunggu konfirmasi Orang Tua.", "success");
    } catch (err) {
      showToast(err.message || "Gagal mengirim klaim tugas.", "error");
    }
  });

  // Submit Form Wishlist (Anak)
  $("form-wishlist").addEventListener("submit", async (e) => {
    e.preventDefault();
    const user = getCurrentUser();
    if (!user || user.role !== "child") return;

    try {
      await updateWishlist(user.id, {
        itemName: $("wishlist-item-name").value,
        targetPrice: $("wishlist-target-price").value
      });
      closeModal("modal-wishlist");
      showToast("Target tabungan berhasil disimpan!", "success");
    } catch (err) {
      showToast(err.message || "Gagal menyimpan target tabungan.", "error");
    }
  });

  $("btn-clear-wishlist").addEventListener("click", async () => {
    const user = getCurrentUser();
    if (!user || user.role !== "child") return;
    try {
      await updateWishlist(user.id, null);
      closeModal("modal-wishlist");
      showToast("Target tabungan dihapus.", "info");
    } catch (err) {
      showToast(err.message || "Gagal menghapus target tabungan.", "error");
    }
  });

  // Submit Form Ubah Password (Batas 1x per 7 hari)
  $("form-change-password").addEventListener("submit", async (e) => {
    e.preventDefault();
    const user = getCurrentUser();
    if (!user) return;

    const oldPw = $("old-password").value;
    const newPw = $("new-password").value;
    const confirmPw = $("confirm-password").value;
    const errBox = $("change-password-error");
    errBox.classList.add("hidden");

    if (newPw.length < 4) {
      errBox.textContent = "Password baru minimal 4 karakter.";
      errBox.classList.remove("hidden");
      return;
    }

    if (newPw !== confirmPw) {
      errBox.textContent = "Konfirmasi password baru tidak cocok.";
      errBox.classList.remove("hidden");
      return;
    }

    const btn = $("btn-submit-password");
    btn.disabled = true;
    btn.textContent = "Menyimpan...";

    try {
      await changePassword(user.id, oldPw, newPw);
      closeModal("modal-password");
      showToast(
        "Password berhasil diperbarui! Anda dapat menggantinya lagi setelah 7 hari.",
        "success"
      );
    } catch (err) {
      errBox.textContent = err.message || "Gagal mengubah password.";
      errBox.classList.remove("hidden");
    } finally {
      btn.disabled = false;
      btn.textContent = "Simpan Password Baru";
    }
  });

  // Tutup modal dengan tombol Escape
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      document.querySelectorAll(".modal-backdrop:not(.hidden)").forEach((m) => {
        m.classList.add("hidden");
      });
    }
  });
}

/* ============================================================================
   BOOTSTRAP APLIKASI
   ============================================================================ */

async function bootstrap() {
  bindEvents();

  const initResult = await initDatabase();
  appState.dbMode = getDatabaseMode();

  if (initResult.mode === "error") {
    updateSyncIndicators("error", initResult.error);
    $("loading-overlay").classList.add("hidden");
    $("login-view").classList.remove("hidden");
    renderAccountSelector();
    return;
  }

  updateSyncIndicators(initResult.mode);

  // Pulihkan sesi jika tab baru saja direfresh
  const savedUserId = sessionStorage.getItem(SESSION_KEY);
  if (savedUserId && FIXED_ACCOUNTS.some((a) => a.id === savedUserId)) {
    appState.currentUserId = savedUserId;
  }

  let firstSnapshot = true;
  subscribeData(
    (snapshot) => {
      appState.accounts = snapshot.accounts;
      appState.tasks = snapshot.tasks;
      appState.claims = snapshot.claims;
      appState.cashouts = snapshot.cashouts;

      if (firstSnapshot) {
        firstSnapshot = false;
        $("loading-overlay").classList.add("hidden");
      }

      renderApp();
    },
    (err) => {
      $("loading-overlay").classList.add("hidden");
      updateSyncIndicators(
        "error",
        err?.message || "Akses Firestore ditolak. Pastikan Firestore Rules sudah diatur."
      );
    }
  );
}

bootstrap();
