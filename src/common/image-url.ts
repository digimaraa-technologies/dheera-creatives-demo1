// Catalogue images are stored in Cloudinary under dheera/{products|services}/<uuid>,
// with support for legacy local /uploads/{products|services}/<uuid>.<ext> paths.
// Strict UUID + Cloudinary/local patterns reject arbitrary external hosts,
// protocol-relative URLs, unsafe schemes, query strings, fragments, and traversal.
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const EXTENSION = '(?:jpe?g|png|webp)';
const LEGACY_EXTENSION = '(?:jpe?g|png|webp|avif)';

export const UPLOAD_IMAGE_FILENAME = new RegExp(`^${UUID}\\.${LEGACY_EXTENSION}$`, 'i');

export const LOCAL_IMAGE_URL = new RegExp(
  `^/uploads/(?:products|services)/${UUID}\\.${LEGACY_EXTENSION}$`,
  'i',
);

export const CLOUDINARY_PUBLIC_ID = new RegExp(
  `^dheera/(products|services)/(${UUID})$`,
  'i',
);

export const CLOUDINARY_IMAGE_URL = new RegExp(
  `^https://res\\.cloudinary\\.com/[a-z0-9_-]+/image/upload/(?:v\\d+/)?dheera/(products|services)/${UUID}\\.${EXTENSION}$`,
  'i',
);

export const CATALOG_IMAGE_URL = new RegExp(
  `^(?:${LOCAL_IMAGE_URL.source.slice(1, -1)}|${CLOUDINARY_IMAGE_URL.source.slice(1, -1)})$`,
  'i',
);

const LOCAL_IMAGE_PARTS = new RegExp(
  `^/uploads/(products|services)/(${UUID}\\.${LEGACY_EXTENSION})$`,
  'i',
);

export type UploadFolder = 'products' | 'services';

export function parseLocalImageUrl(
  imageUrl: string,
): { folder: UploadFolder; filename: string } | null {
  const match = LOCAL_IMAGE_PARTS.exec(imageUrl);
  return match ? { folder: match[1] as UploadFolder, filename: match[2] } : null;
}

export function parseCloudinaryPublicId(
  publicId: string,
): { folder: UploadFolder; id: string } | null {
  const match = CLOUDINARY_PUBLIC_ID.exec(publicId);
  return match ? { folder: match[1].toLowerCase() as UploadFolder, id: match[2] } : null;
}
