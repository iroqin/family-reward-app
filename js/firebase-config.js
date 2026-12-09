/**
 * ============================================================================
 * KONFIGURASI FIREBASE FIRESTORE
 * ============================================================================
 * Ganti seluruh nilai "GANTI_DENGAN_..." di bawah ini dengan kredensial proyek
 * Firebase milik Anda dari Firebase Console:
 * Project Settings -> Your apps -> Web app (</>) -> SDK setup and configuration
 *
 * Catatan:
 * - Selama nilai masih berupa placeholder di bawah, aplikasi otomatis berjalan
 *   dalam "Mode Demo Lokal" (tersimpan di browser saja) agar bisa langsung dicoba.
 * - Begitu Anda memasukkan kredensial Firebase yang valid, aplikasi otomatis
 *   beralih ke sinkronisasi Cloud real-time menggunakan Firebase Firestore!
 */

export const firebaseConfig = {
  apiKey: "GANTI_DENGAN_API_KEY_ANDA",
  authDomain: "GANTI_DENGAN_PROJECT_ID_ANDA.firebaseapp.com",
  projectId: "GANTI_DENGAN_PROJECT_ID_ANDA",
  storageBucket: "GANTI_DENGAN_PROJECT_ID_ANDA.firebasestorage.app",
  messagingSenderId: "GANTI_DENGAN_MESSAGING_SENDER_ID",
  appId: "GANTI_DENGAN_APP_ID_ANDA"
};

/**
 * Mengecek apakah firebaseConfig sudah diisi dengan kredensial asli.
 */
export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig &&
      firebaseConfig.apiKey &&
      firebaseConfig.projectId &&
      !firebaseConfig.apiKey.startsWith("GANTI_DENGAN_") &&
      !firebaseConfig.projectId.startsWith("GANTI_DENGAN_")
  );
}
