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
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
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
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment variables.'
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
  if (!error) return 'An unexpected error occurred.';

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
    return 'Permission denied by database Row Level Security. Ensure you are signed in with a verified UNG Google account (@ung.ac.id or an official subdomain such as @mahasiswa.ung.ac.id) and have the required role.';
  }
  if (lower.includes('unauthorized')) {
    return raw;
  }
  if (lower.includes('failed to fetch') || lower.includes('network') || lower.includes('fetcherror')) {
    return 'Network error: Unable to reach Supabase. Please check your connection and Supabase URL.';
  }
  if (lower.includes('oauth') && lower.includes('cancel')) {
    return 'Google sign-in was cancelled before completing.';
  }
  if (lower.includes('provider is not enabled') || lower.includes('unsupported provider')) {
    return 'Google OAuth is not enabled yet in your Supabase project Authentication settings.';
  }
  if (lower.includes('supabase is not configured')) {
    return raw;
  }

  return raw || 'An unexpected error occurred.';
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

async function compressPhoto(file: File): Promise<Blob> {
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowedTypes.includes(file.type)) {
    throw new StorageUploadError('Unsupported image format. Choose a JPG, PNG, or WebP photo.');
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new StorageUploadError('This image could not be opened. Choose another JPG, PNG, or WebP photo.');
  }

  try {
    const maxSide = 1440;
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new StorageUploadError('Image compression is unavailable in this browser.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    for (const quality of [0.82, 0.72, 0.62, 0.52, 0.42]) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/webp', quality)
      );
      if (blob?.type === 'image/webp' && blob.size <= BLUEPRINT_LIMITS.MAX_PHOTO_BYTES) {
        return blob;
      }
    }
    throw new StorageUploadError('This image is still larger than 1 MB after compression. Choose a simpler or smaller photo.');
  } finally {
    bitmap.close();
  }
}

export async function uploadReportPhoto(
  file: File,
  userId: string,
  reportId: string
): Promise<UploadedPhotoResult> {
  if (!supabase || !isStorageConfigured) {
    throw new StorageUploadError(
      'Optional photo upload is currently disabled because Supabase Storage is not configured. Remove the photo and submit your report without an image.'
    );
  }

  const compressed = await compressPhoto(file);
  const cleanFileName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.[^.]+$/, '')}.webp`;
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
          ? `Photo upload unavailable (${error.message}). Remove the photo to submit your report without an image.`
          : 'Photo upload is unavailable (bucket or storage policies may not be set up). Remove the photo to continue.'
      );
    }

    const { data: signed } = await supabase.storage
      .from(SUPABASE_STORAGE_BUCKET)
      .createSignedUrl(data.path, 3600);

    return {
      path: data.path,
      signedUrl: signed?.signedUrl,
    };
  };

  const timeoutPromise = new Promise<never>((_, reject) => {
    setTimeout(() => {
      reject(
        new StorageUploadError(
          'Photo upload timed out or Storage bucket is unavailable. Remove the photo to continue submitting without an image.'
        )
      );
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
          !p.startsWith('/src/assets/')
      )
    )
  );

  if (uniquePaths.length === 0) return {};

  try {
    const { data, error } = await supabase.storage
      .from(SUPABASE_STORAGE_BUCKET)
      .createSignedUrls(uniquePaths, 3600);

    if (error || !data) return {};

    const resolved: Record<string, string> = {};
    for (const item of data) {
      if (item.path && item.signedUrl) {
        resolved[item.path] = item.signedUrl;
      }
    }
    return resolved;
  } catch {
    return {};
  }
}

