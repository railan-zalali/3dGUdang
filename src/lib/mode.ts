/** Halaman /lihat = mode baca saja (untuk atasan & tukang angkut). */
export const READ_ONLY =
  typeof window !== 'undefined' && /^\/lihat(\/|$)/.test(window.location.pathname);
