import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { BLUEPRINT_LIMITS } from './types';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
const storageFlagEnabled = import.meta.env.VITE_ENABLE_SUPABASE_STORAGE === 'true';

export const SUPABASE_STORAGE_BUCKET =
  (import.meta.env.VITE_SUPABASE_STORAGE_BUCKET || 'report-photos').trim() || 'report-photos';

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:') return true;
    return (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    );
  } catch {
    return false;
  }
}

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    isValidHttpUrl(supabaseUrl) &&
    !supabaseUrl.includes('YOUR_SUPABASE') &&
    !supabaseAnonKey.includes('YOUR_SUPABASE')
);

export const isStorageConfigured = Boolean(isSupabaseConfigured && storageFlagEnabled);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function requireSupabaseClient(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Supabase belum dikonfigurasi. Atur VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY pada variabel lingkungan Anda.'
    );
  }
  return supabase;
}

export async function checkGoogleProviderEnabled(): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(`${supabaseUrl.replace(/\/+$/, '')}/auth/v1/settings`, {
      headers: {
        apikey: supabaseAnonKey,
      },
      signal: controller.signal,
    });
    if (!res.ok) return true;
    const data = (await res.json()) as { external?: Record<string, boolean> };
    if (data?.external && typeof data.external.google === 'boolean') {
      return data.external.google;
    }
    return true;
  } catch {
    return true;
  } finally {
    clearTimeout(timer);
  }
}

export function formatReadableError(error: unknown): string {
  if (!error) return 'Terjadi kesalahan yang tidak terduga.';

  const errObj =
    typeof error === 'object' && error !== null
      ? (error as { message?: unknown; code?: unknown; details?: unknown; hint?: unknown })
      : null;

  const raw =
    errObj && typeof errObj.message === 'string'
      ? errObj.message
      : error instanceof Error
      ? error.message
      : String(error);

  const code = errObj && typeof errObj.code === 'string' ? errObj.code : '';
  const lower = raw.toLowerCase();

  if (code === '42501' || lower.includes('row-level security') || lower.includes('permission denied')) {
    return 'Akses publik basis data belum diaktifkan. Jalankan migrasi supabase/migrations/0013_public_no_login_access.sql di SQL Editor Supabase agar pengguna dapat mengakses fitur tanpa login.';
  }
  if (lower.includes('unauthorized') || lower.includes('akses ditolak')) {
    return raw;
  }
  if (lower.includes('failed to fetch') || lower.includes('network') || lower.includes('fetcherror')) {
    return 'Kesalahan jaringan: Tidak dapat menghubungi Supabase. Periksa koneksi internet dan URL Supabase Anda.';
  }
  if (lower.includes('oauth') && lower.includes('cancel')) {
    return 'Proses masuk Google dibatalkan sebelum selesai.';
  }
  if (lower.includes('provider is not enabled') || lower.includes('unsupported provider')) {
    return 'Google OAuth belum diaktifkan di pengaturan Authentication proyek Supabase Anda.';
  }
  if (lower.includes('supabase is not configured') || lower.includes('supabase belum dikonfigurasi')) {
    return raw;
  }

  const sanitized = raw.replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
  return sanitized.length > 260
    ? `${sanitized.slice(0, 260)}...`
    : sanitized || 'Terjadi kesalahan yang tidak terduga.';
}

export class StorageUploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageUploadError';
  }
}

export interface UploadedPhotoResult {
  path: string;
  signedUrl?: string;
}

function normalizeStorageUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  if (trimmed.startsWith('/') && supabaseUrl) {
    return `${supabaseUrl.replace(/\/+$/, '')}${trimmed}`;
  }
  return undefined;
}

async function compressPhoto(file: File): Promise<Blob> {
  const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (!allowedTypes.includes(file.type)) {
    throw new StorageUploadError('Format gambar tidak didukung. Pilih foto JPG, PNG, atau WebP.');
  }
  if (file.size > BLUEPRINT_LIMITS.MAX_SOURCE_PHOTO_BYTES) {
    throw new StorageUploadError('Foto yang dipilih lebih dari 5 MB. Pilih gambar yang lebih kecil.');
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new StorageUploadError('Gambar tidak dapat dibuka. Pilih foto JPG, PNG, atau WebP lainnya.');
  }

  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new StorageUploadError('Kompresi gambar tidak tersedia di peramban ini.');

    for (const sideLimit of [1600, 1280, 1024, 900]) {
      const scale = Math.min(1, sideLimit / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      for (const quality of [0.82, 0.72, 0.62, 0.52, 0.42]) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/webp', quality)
        );
        if (blob?.type === 'image/webp' && blob.size <= BLUEPRINT_LIMITS.MAX_STORED_PHOTO_BYTES) {
          return blob;
        }
      }
    }
    throw new StorageUploadError('Foto tidak dapat dikompresi hingga di bawah 1 MB. Pilih foto lain atau yang lebih sederhana.');
  } finally {
    bitmap.close();
  }
}

async function createSignedUrlWithRetry(path: string): Promise<string | undefined> {
  if (!supabase) return undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data, error } = await supabase.storage
      .from(SUPABASE_STORAGE_BUCKET)
      .createSignedUrl(path, 3600);
    const normalized = normalizeStorageUrl(data?.signedUrl);
    if (!error && normalized) {
      return normalized;
    }
    if (attempt === 0) {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  return undefined;
}

export async function uploadReportPhoto(
  file: File,
  userId: string,
  reportId: string
): Promise<UploadedPhotoResult> {
  if (!supabase || !isStorageConfigured) {
    throw new StorageUploadError(
      'Unggah foto opsional saat ini dinonaktifkan karena Supabase Storage belum dikonfigurasi. Hapus foto untuk mengirim laporan tanpa gambar.'
    );
  }

  const compressed = await compressPhoto(file);
  const safeBaseName =
    file.name
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 64) || 'foto';
  const cleanFileName = `${Date.now()}-${safeBaseName}.webp`;
  const objectPath = `reports/${userId}/${reportId}/${cleanFileName}`;

  const uploadTask = async (): Promise<UploadedPhotoResult> => {
    const { data, error } = await supabase.storage
      .from(SUPABASE_STORAGE_BUCKET)
      .upload(objectPath, compressed, {
        contentType: 'image/webp',
        upsert: false,
      });

    if (error || !data) {
      throw new StorageUploadError(
        error?.message
          ? `Unggah foto tidak tersedia (${error.message}). Hapus foto untuk mengirim laporan tanpa gambar.`
          : 'Unggah foto tidak tersedia (bucket atau kebijakan penyimpanan mungkin belum diatur). Hapus foto untuk melanjutkan.'
      );
    }

    const signedUrl = await createSignedUrlWithRetry(data.path);

    return {
      path: data.path,
      signedUrl,
    };
  };

  const timeoutPromise = new Promise<never>((_, reject) => {
    setTimeout(() => {
      reject(
        new StorageUploadError(
          'Waktu unggah foto habis atau bucket Storage tidak tersedia. Hapus foto untuk melanjutkan pengiriman tanpa gambar.'
        )
      );
    }, 12000);
  });

  return Promise.race([uploadTask(), timeoutPromise]);
}

export async function uploadChatPhoto(
  file: File,
  userId: string,
  scope: string
): Promise<UploadedPhotoResult> {
  if (!supabase || !isStorageConfigured) {
    throw new StorageUploadError(
      'Pengiriman foto chat saat ini dinonaktifkan karena Supabase Storage belum dikonfigurasi.'
    );
  }

  const safeScope = scope.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'general';
  const compressed = await compressPhoto(file);
  const safeBaseName =
    file.name
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 64) || 'foto';
  const cleanFileName = `${Date.now()}-${safeBaseName}.webp`;
  const objectPath = `chat/${safeScope}/${userId}/${cleanFileName}`;

  const uploadTask = async (): Promise<UploadedPhotoResult> => {
    const { data, error } = await supabase.storage
      .from(SUPABASE_STORAGE_BUCKET)
      .upload(objectPath, compressed, {
        contentType: 'image/webp',
        upsert: false,
      });

    if (error || !data) {
      throw new StorageUploadError(
        error?.message
          ? `Gagal mengunggah foto chat (${error.message}).`
          : 'Gagal mengunggah foto chat. Pastikan kebijakan penyimpanan chat telah diterapkan.'
      );
    }

    const signedUrl = await createSignedUrlWithRetry(data.path);
    if (!signedUrl) {
      throw new StorageUploadError(
        'Foto terunggah tetapi tautan gambar tidak dapat dibuat. Pastikan migrasi kebijakan baca Storage (0017_fix_chat_photos.sql) sudah dijalankan di Supabase.'
      );
    }

    return {
      path: data.path,
      signedUrl,
    };
  };

  const timeoutPromise = new Promise<never>((_, reject) => {
    setTimeout(() => {
      reject(new StorageUploadError('Waktu unggah foto habis. Coba pilih foto lain atau kirim pesan teks.'));
    }, 12000);
  });

  return Promise.race([uploadTask(), timeoutPromise]);
}

export async function resolveStorageUrls(paths: string[]): Promise<Record<string, string>> {
  if (!supabase || !isStorageConfigured || paths.length === 0) {
    return {};
  }

  const uniquePaths = Array.from(
    new Set(
      paths.filter(
        (p) =>
          Boolean(p) &&
          !p.startsWith('http://') &&
          !p.startsWith('https://') &&
          !p.startsWith('data:image/') &&
          !p.startsWith('/src/assets/')
      )
    )
  );

  if (uniquePaths.length === 0) return {};

  const resolved: Record<string, string> = {};

  try {
    const { data } = await supabase.storage
      .from(SUPABASE_STORAGE_BUCKET)
      .createSignedUrls(uniquePaths, 3600);

    if (Array.isArray(data)) {
      for (const item of data) {
        const normalized = normalizeStorageUrl(item.signedUrl);
        if (item.path && normalized) {
          resolved[item.path] = normalized;
        }
      }
    }
  } catch {
    // Fallback to individual signing below
  }

  const missingPaths = uniquePaths.filter((p) => !resolved[p]);
  if (missingPaths.length > 0) {
    const results = await Promise.allSettled(
      missingPaths.map(async (path) => ({
        path,
        signedUrl: await createSignedUrlWithRetry(path),
      }))
    );
    for (const res of results) {
      if (res.status === 'fulfilled' && res.value.signedUrl) {
        resolved[res.value.path] = res.value.signedUrl;
      }
    }
  }

  return resolved;
}

