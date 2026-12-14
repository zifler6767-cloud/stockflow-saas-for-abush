import React, { useState } from 'react';
import { Package, Smartphone } from 'lucide-react';

interface ProductThumbProps {
  src?: string;
  alt: string;
  productType: 'phone' | 'accessory';
  sizeClass?: string;
}

export const ProductThumb: React.FC<ProductThumbProps> = ({
  src,
  alt,
  productType,
  sizeClass = 'h-12 w-12',
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${sizeClass} flex shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-100 text-slate-500`}
        aria-label={alt}
      >
        {productType === 'phone' ? (
          <Smartphone className="h-5 w-5" />
        ) : (
          <Package className="h-5 w-5" />
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} shrink-0 rounded-md border border-slate-200 bg-slate-50 object-cover`}
    />
  );
};
