import { ReportItem } from '../types';

export const HERO_CAMPUS_IMAGE =
  '/src/assets/images/campus_lost_found_visual_1797417719191.jpg';

const BASE_MS = new Date('2026-12-15T10:00:00Z').getTime();

/**
 * Data contoh fiktif yang ditandai jelas dengan isDemo: true.
 * Digunakan khusus pada mode Pratinjau Demo terpisah dan TIDAK PERNAH dicampur ke database Supabase asli.
 */
export const DEMO_CATALOG_REPORTS: ReportItem[] = [
  {
    id: 'demo-rep-backpack-041',
    caseCode: 'DEMO-041',
    type: 'Found',
    status: 'Active',
    title: 'Ransel Kanvas Biru Dongker',
    category: 'Bags',
    description:
      'Data contoh demo: Tas ransel kanvas mahasiswa berwarna biru dongker dengan saku depan biru muda, ditemukan di dekat meja baca. Catatan verifikasi pribadi tetap disembunyikan dari daftar publik.',
    location: 'Kampus 1 — Perpustakaan Pusat, Lantai 2',
    campusArea: 'Kampus 1',
    incidentDate: '2026-12-15',
    incidentTime: '11:15',
    imageUrl: '/src/assets/images/item_backpack_1797417721498.jpg',
    reporterId: 'demo-fictional-user',
    createdAtMs: BASE_MS,
    updatedAtMs: BASE_MS,
    isDemo: true,
  },
  {
    id: 'demo-rep-charger-040',
    caseCode: 'DEMO-040',
    type: 'Lost',
    status: 'Active',
    title: 'Charger Laptop USB-C',
    category: 'Electronics',
    description:
      'Data contoh demo: Adaptor daya USB-C 65W warna putih dengan kabel kepang putih, tertinggal di dekat bangku depan setelah praktikum sore.',
    location: 'Kampus 4 — Fakultas Teknik, Ruang B204',
    campusArea: 'Kampus 4',
    incidentDate: '2026-12-14',
    incidentTime: '14:30',
    imageUrl: '/src/assets/images/item_charger_1797417721737.jpg',
    reporterId: 'demo-fictional-user',
    createdAtMs: BASE_MS - 86400000,
    updatedAtMs: BASE_MS - 86400000,
    isDemo: true,
  },
  {
    id: 'demo-rep-earbuds-039',
    caseCode: 'DEMO-039',
    type: 'Found',
    status: 'Claim Submitted',
    title: 'Casing Earbuds Nirkabel',
    category: 'Electronics',
    description:
      'Data contoh demo: Casing pengisi daya earbuds nirkabel warna putih doff ditemukan di bangku area kafe lobi Student Center.',
    location: 'Kampus 1 — Student Center, Lobi Dasar',
    campusArea: 'Kampus 1',
    incidentDate: '2026-12-13',
    incidentTime: '16:20',
    imageUrl: '/src/assets/images/item_earbuds_1797417721812.jpg',
    reporterId: 'demo-fictional-user',
    createdAtMs: BASE_MS - 2 * 86400000,
    updatedAtMs: BASE_MS - 2 * 86400000,
    isDemo: true,
  },
  {
    id: 'demo-rep-tumbler-038',
    caseCode: 'DEMO-038',
    type: 'Found',
    status: 'Resolved',
    title: 'Tumbler Silver Doff',
    category: 'Drinkware',
    description:
      'Data contoh demo: Botol minum stainless steel insulasi 600ml warna silver doff yang tertinggal di bangku batu teduh depan gedung Rektorat.',
    location: 'Kampus 1 — Plaza Rektorat, Bangku Timur',
    campusArea: 'Kampus 1',
    incidentDate: '2026-12-11',
    incidentTime: '09:45',
    imageUrl: '/src/assets/images/item_tumbler_1797417720809.jpg',
    handoverDate: '2026-12-11',
    reporterId: 'demo-fictional-user',
    createdAtMs: BASE_MS - 4 * 86400000,
    updatedAtMs: BASE_MS - 4 * 86400000,
    isDemo: true,
  },
];
