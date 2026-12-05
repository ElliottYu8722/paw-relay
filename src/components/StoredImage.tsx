"use client";

import React from "react";
import { useStoredImage } from "@/lib/imageDb";

interface StoredImageProps {
  photoRef?: string;
  alt: string;
  className?: string;
  onClick?: (resolvedUrl: string) => void;
}

export function StoredImage({ photoRef, alt, className = "", onClick }: StoredImageProps) {
  const resolved = useStoredImage(photoRef);
  if (!resolved) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={resolved}
      alt={alt}
      onClick={onClick ? () => onClick(resolved) : undefined}
      className={className}
    />
  );
}
