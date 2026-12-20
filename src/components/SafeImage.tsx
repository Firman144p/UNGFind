import React, { useState } from 'react';

interface SafeImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackIcon?: string;
  compact?: boolean;
}

export function isSafeImageUrl(value: string | undefined | null): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//') && !trimmed.includes('..');
  }
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'blob:') {
      return true;
    }
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt,
  className = 'w-full h-44 object-cover',
  fallbackIcon = 'inventory_2',
  compact = false,
}) => {
  const [failed, setFailed] = useState(false);

  if (!isSafeImageUrl(src) || failed) {
    if (compact) {
      return (
        <div
          role="img"
          aria-label={alt}
          className={`${className} bg-light-surface-container-low border border-light-outline-variant/40 flex items-center justify-center text-light-primary/70`}
        >
          <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
            {fallbackIcon}
          </span>
        </div>
      );
    }

    return (
      <div
        role="img"
        aria-label={alt}
        className={`${className} bg-light-surface-container-low border-b border-light-outline-variant/40 flex flex-col items-center justify-center gap-1.5 text-light-primary/70 p-4`}
      >
        <span className="material-symbols-outlined text-[28px]" aria-hidden="true">
          {fallbackIcon}
        </span>
        <span className="font-body text-label-sm text-light-on-surface-variant text-center line-clamp-2 max-w-[180px]">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
