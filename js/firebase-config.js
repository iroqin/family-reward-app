/**
 * ============================================================================
 * KONFIGURASI FIREBASE FIRESTORE
 * ============================================================================
 * Terhubung ke proyek Firebase: family-reward-iroqin (Cloud Firestore Jakarta)
 * Anda dapat mengganti nilai di bawah kapan saja jika ingin berpindah proyek.
 */

export const firebaseConfig = {
  apiKey: "AIzaSyAwqOdeqOUFv-r_BaWEd1hdRJuXGZJ8iaE",
  authDomain: "family-reward-iroqin.firebaseapp.com",
  projectId: "family-reward-iroqin",
  storageBucket: "family-reward-iroqin.firebasestorage.app",
  messagingSenderId: "564767299230",
  appId: "1:564767299230:web:c4a3688eb16949bf09cd8f"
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
