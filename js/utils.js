/**
 * Utilitas umum: format Rupiah, format tanggal Indonesia, escape HTML,
 * validasi batas ganti password 7 hari, dan SHA-256 hash password.
 */

export const PASSWORD_COOLDOWN_DAYS = 7;
export const PASSWORD_COOLDOWN_MS = PASSWORD_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;

/**
 * Format angka menjadi standar Rupiah Indonesia, contoh: Rp 10.000
 */
export function formatRupiah(amount) {
  const num = Math.round(Number(amount) || 0);
  const sign = num < 0 ? "-" : "";
  const formatted = Math.abs(num)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sign}Rp ${formatted}`;
}

/**
 * Format epoch timestamp (ms) ke tanggal & waktu bahasa Indonesia.
 */
export function formatDateTime(timestamp) {
  if (!timestamp) return "-";
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleString("id-ID");
  }
}

/**
 * Menghindari injeksi HTML (XSS) saat merender teks pengguna ke DOM.
 */
export function escapeHTML(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Mengecek apakah akun sudah boleh mengganti password (maksimal 1x dalam 7 hari).
 */
export function getPasswordCooldownInfo(lastChangedAt, now = Date.now()) {
  if (!lastChangedAt) {
    return {
      allowed: true,
      nextAllowedAt: null,
      remainingMs: 0,
      remainingText: ""
    };
  }

  const elapsed = now - Number(lastChangedAt);
  if (elapsed >= PASSWORD_COOLDOWN_MS) {
    return {
      allowed: true,
      nextAllowedAt: null,
      remainingMs: 0,
      remainingText: ""
    };
  }

  const remainingMs = PASSWORD_COOLDOWN_MS - elapsed;
  const nextAllowedAt = Number(lastChangedAt) + PASSWORD_COOLDOWN_MS;
  const totalHours = Math.ceil(remainingMs / (1000 * 60 * 60));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;

  const parts = [];
  if (days > 0) parts.push(`${days} hari`);
  if (hours > 0) parts.push(`${hours} jam`);
  const remainingText = parts.length > 0 ? parts.join(" ") : "kurang dari 1 jam";

  return {
    allowed: false,
    nextAllowedAt,
    remainingMs,
    remainingText
  };
}

/**
 * Label target anak yang mudah dibaca.
 */
export function getTargetLabel(targetChild) {
  if (targetChild === "kaivan") return "Khusus Kaivan";
  if (targetChild === "zafira") return "Khusus Zafira";
  return "Kaivan & Zafira";
}

/**
 * Label status klaim tugas.
 */
export function getStatusLabel(status) {
  if (status === "accepted") return "Disetujui";
  if (status === "declined") return "Ditolak";
  return "Menunggu Konfirmasi";
}

/**
 * Implementasi pure-JS SHA-256 sebagai fallback jika Web Crypto API
 * tidak tersedia (misalnya saat membuka file lewat HTTP non-localhost).
 * Menghasilkan digest hex identik dengan crypto.subtle.digest('SHA-256').
 */
function sha256PureJS(ascii) {
  const rightRotate = (value, amount) => (value >>> amount) | (value << (32 - amount));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = "";

  const words = [];
  const asciiBitLength = ascii.length * 8;

  const hash = [];
  const k = [];
  let primeCounter = 0;
  const isComposite = {};

  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = candidate;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  ascii += "\x80";
  while ((ascii.length % 64) - 56) ascii += "\x00";
  for (let i = 0; i < ascii.length; i++) {
    const j = ascii.charCodeAt(i);
    if (j >> 8) return "";
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);

    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];

      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }

    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? "0" : "") + b.toString(16);
    }
  }
  return result;
}

/**
 * Mengubah string UTF-8 menjadi byte string (untuk fallback pure-JS SHA-256).
 */
function utf8ToBinaryString(str) {
  const bytes = new TextEncoder().encode(str);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

/**
 * Hash password menggunakan SHA-256 dengan salt khusus per akun.
 */
export async function hashPassword(accountId, rawPassword) {
  const input = `family-reward-v1::${accountId}::${rawPassword}`;
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const hashBuffer = await crypto.subtle.digest("SHA-256", data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  return sha256PureJS(utf8ToBinaryString(input));
}
