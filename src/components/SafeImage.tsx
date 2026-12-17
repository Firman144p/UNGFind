import React, { useState } from 'react';

interface SafeImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackIcon?: string;
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt,
  className = 'w-full h-44 object-cover',
  fallbackIcon = 'inventory_2',
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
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
