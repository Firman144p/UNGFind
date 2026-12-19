import { ReportItem, UserProfile } from '../types';
import { DEMO_CATALOG_REPORTS } from './seedCatalog';

/**
 * Mode pratinjau hanya tersedia pada build pengembangan (Vite DEV server),
 * misalnya saat meninjau aplikasi di pratinjau Google AI Studio.
 * Pada build produksi (`npm run build`), nilai ini selalu `false` sehingga
 * tidak dapat mem-bypass autentikasi di aplikasi publik/live.
 */
export const isPreviewModeAvailable: boolean = Boolean(import.meta.env.DEV);

export const PREVIEW_DISABLED_REASON =
  'Dinonaktifkan dalam mode pratinjau (hanya lihat).';

export const PREVIEW_USER: UserProfile = {
  uid: 'preview-readonly-user',
  displayName: 'Pratinjau Tamu',
  email: 'pratinjau@mahasiswa.ung.ac.id',
  affiliation: 'student',
  role: 'member',
};

export const PREVIEW_REPORTS: ReportItem[] = DEMO_CATALOG_REPORTS;
