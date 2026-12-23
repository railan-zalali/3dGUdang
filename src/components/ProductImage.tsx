import React, { useState, useEffect } from 'react';
import { Package, Sprout, FlaskConical, Droplets, Sparkles, ShieldAlert } from 'lucide-react';
import { getCategoryMeta, splitImageUrls } from '../lib/categories';

interface ProductImageProps {
  imageUrl?: string;
  category: string;
  name: string;
  className?: string;
  urlIndex?: number;
}

export const ProductImage: React.FC<ProductImageProps> = ({
  imageUrl,
  category,
  name,
  className = 'w-12 h-12 rounded-lg',
  urlIndex = 0,
}) => {
  const urls = splitImageUrls(imageUrl);
  const targetUrl = urls[urlIndex] || urls[0];
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [targetUrl]);

  const meta = getCategoryMeta(category);
  const c = (category || '').toLowerCase();

  const Icon =
    c === 'benih'
      ? Sprout
      : c === 'pestisida' || c === 'akarisida' || c === 'rodentisida' || c === 'moluskisida'
      ? ShieldAlert
      : c.startsWith('pupuk')
      ? FlaskConical
      : c === 'perekat'
      ? Droplets
      : c === 'zpt'
      ? Sparkles
      : Package;

  if (!targetUrl || failed) {
    return (
      <div
        className={`${className} ${meta.bg} ${meta.text} flex shrink-0 items-center justify-center border border-slate-200/70`}
        title={meta.label}
      >
        <Icon className="w-1/2 h-1/2 opacity-80" />
      </div>
    );
  }

  return (
    <img
      src={`/api/image-cache?url=${encodeURIComponent(targetUrl)}`}
      alt={name}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`${className} shrink-0 object-cover bg-slate-100 border border-slate-200`}
    />
  );
};
