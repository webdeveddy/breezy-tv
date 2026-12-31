import { useState } from 'react';
import { Film } from 'lucide-react';

const loadedImageCache = new Set<string>();

interface TvImageProps {
  src: string;
  alt: string;
  className?: string;
  priority?: 'high' | 'low' | 'auto';
  width?: number;
  height?: number;
}

export function TvImage({
  src,
  alt,
  className = 'h-full w-full object-cover',
  priority = 'auto',
  width,
  height,
}: TvImageProps) {
  const [loaded, setLoaded] = useState(() => loadedImageCache.has(src));
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        role="img"
        aria-label={alt || 'Media artwork'}
        className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-surface-container-high via-surface-container to-surface-container-low p-4 text-center"
      >
        <Film className="h-7 w-7 text-primary/70" aria-hidden="true" />
        {alt && (
          <span className="line-clamp-2 font-headline text-sm font-semibold text-on-surface-variant">
            {alt}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-surface-container-high">
      {!loaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 animate-pulse bg-surface-container-high"
        />
      )}
      <img
        src={src}
        alt={alt}
        width={width}
        height={height}
        loading={priority === 'high' ? 'eager' : 'lazy'}
        decoding="async"
        fetchPriority={priority}
        referrerPolicy="no-referrer"
        onLoad={() => {
          loadedImageCache.add(src);
          setLoaded(true);
        }}
        onError={() => setFailed(true)}
        className={`${className} transition-opacity duration-200 ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
}
