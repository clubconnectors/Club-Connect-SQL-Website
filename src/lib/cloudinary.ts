/**
 * Cloudinary Delivery Optimization Helper
 * 
 * Injects on-the-fly CDN transformations:
 * - f_auto: delivers best format for browser (WebP, AVIF)
 * - q_auto: smart visual compression
 * - w_{maxWidth}, c_limit: downscales images larger than the container
 * 
 * Saves 70% to 90% bandwidth on image delivery.
 */
export function optimizeCloudinaryUrl(url?: string | null, maxWidth = 800): string {
  if (!url || typeof url !== 'string') return '';
  if (!url.includes('cloudinary.com') || !url.includes('/upload/')) return url;

  // Don't modify if already transformed
  if (url.includes('/f_auto,q_auto') || url.includes('/upload/f_auto') || url.includes('/upload/q_auto') || url.includes('/upload/w_')) {
    return url;
  }

  return url.replace('/upload/', `/upload/f_auto,q_auto,w_${maxWidth},c_limit/`);
}
