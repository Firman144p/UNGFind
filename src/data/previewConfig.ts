import {
  ChatMessageItem,
  DirectMessageItem,
  DirectThreadItem,
  ReportCommentItem,
  ReportItem,
  UserProfile,
} from '../types';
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

const DEMO_NOW = new Date('2026-12-18T08:30:00Z').getTime();

export const PREVIEW_CHAT_MESSAGES: ChatMessageItem[] = [
  {
    id: 'demo-chat-1',
    roomId: 'umum',
    senderId: 'demo-user-a',
    senderName: 'Rizky Pratama (Contoh)',
    senderAffiliation: 'student',
    body: 'Data contoh demo: Ada yang menemukan KTM sekitar Perpustakaan Pusat pagi ini?',
    createdAtMs: DEMO_NOW - 1800_000,
    isDemo: true,
  },
  {
    id: 'demo-chat-2',
    roomId: 'umum',
    senderId: 'demo-user-b',
    senderName: 'Nadia Putri (Contoh)',
    senderAffiliation: 'student',
    body: 'Data contoh demo: Coba cek juga laporan terbaru di tab Barang Ditemukan, tadi ada yang unggah.',
    createdAtMs: DEMO_NOW - 1200_000,
    isDemo: true,
  },
  {
    id: 'demo-chat-3',
    roomId: 'barang-hilang',
    senderId: 'demo-user-c',
    senderName: 'Fajar Hidayat (Contoh)',
    senderAffiliation: 'student',
    body: 'Data contoh demo: Charger USB-C putih tertinggal di Ruang B204 Fakultas Teknik.',
    createdAtMs: DEMO_NOW - 2400_000,
    isDemo: true,
  },
  {
    id: 'demo-chat-4',
    roomId: 'barang-temuan',
    senderId: 'demo-user-d',
    senderName: 'Siti Rahma (Contoh)',
    senderAffiliation: 'student',
    body: 'Data contoh demo: Ditemukan ransel biru dongker di lantai 2 Perpustakaan, sudah dititipkan ke pos petugas.',
    createdAtMs: DEMO_NOW - 900_000,
    isDemo: true,
  },
];

export const PREVIEW_REPORT_COMMENTS: ReportCommentItem[] = [
  {
    id: 'demo-cmt-1',
    reportId: 'demo-rep-backpack-041',
    authorId: 'demo-user-a',
    authorName: 'Rizky Pratama (Contoh)',
    isReporter: false,
    body: 'Data contoh demo: Tadi sempat lihat ransel mirip di dekat rak buku lantai 2.',
    createdAtMs: DEMO_NOW - 3600_000,
    isDemo: true,
  },
  {
    id: 'demo-cmt-2',
    reportId: 'demo-rep-backpack-041',
    authorId: 'demo-fictional-user',
    authorName: 'Pelapor Demo',
    isReporter: true,
    body: 'Data contoh demo: Betul, barang sudah saya titipkan di meja layanan petugas untuk verifikasi.',
    createdAtMs: DEMO_NOW - 1800_000,
    isDemo: true,
  },
];

export const PREVIEW_DIRECT_THREADS: DirectThreadItem[] = [
  {
    id: 'demo-dm-thread-1',
    reportId: 'demo-rep-backpack-041',
    reportTitle: 'Ransel Kanvas Biru Dongker',
    caseCode: 'DEMO-041',
    reporterId: 'demo-fictional-user',
    participantId: 'preview-readonly-user',
    participantName: 'Pratinjau Tamu',
    lastMessagePreview: 'Data contoh demo: Baik, saya siap verifikasi ciri khusus ranselnya.',
    lastMessageAtMs: DEMO_NOW - 600_000,
    createdAtMs: DEMO_NOW - 3600_000,
    isDemo: true,
  },
];

export const PREVIEW_DIRECT_MESSAGES: DirectMessageItem[] = [
  {
    id: 'demo-dmsg-1',
    threadId: 'demo-dm-thread-1',
    senderId: 'preview-readonly-user',
    senderName: 'Pratinjau Tamu',
    body: 'Data contoh demo: Halo kak, apakah ransel biru dongker ini masih disimpan di Perpustakaan?',
    createdAtMs: DEMO_NOW - 1200_000,
    isDemo: true,
  },
  {
    id: 'demo-dmsg-2',
    threadId: 'demo-dm-thread-1',
    senderId: 'demo-fictional-user',
    senderName: 'Pelapor Demo',
    body: 'Data contoh demo: Masih kak, silakan sebutkan gantungan atau isi saku depan untuk pencocokan sebelum serah terima.',
    createdAtMs: DEMO_NOW - 600_000,
    isDemo: true,
  },
];

