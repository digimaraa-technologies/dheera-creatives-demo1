import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
  UPLOAD_IMAGE_FILENAME,
  parseCloudinaryPublicId,
  parseLocalImageUrl,
  type UploadFolder,
} from '../common/image-url';
import { uploadDir } from '../common/runtime-paths';
import { PrismaService } from '../prisma/prisma.service';
import { CloudinaryService } from './cloudinary.service';
import { assertAllowedImage } from './validators/image-file.validator';

export interface StoredImage {
  imageUrl: string;
  imagePublicId: string;
  imageFilename?: string | null;
}

export interface OrphanUploadReport {
  /** Image files found in the managed folders. */
  scanned: number;
  /** Files still referenced by a product or service. */
  referenced: number;
  candidateCount: number;
  /** Safe relative identifiers such as `services/<uuid>.webp`. */
  candidates: string[];
}

const UPLOAD_FOLDERS: readonly UploadFolder[] = ['products', 'services'];

@Injectable()
export class UploadsService {
  private readonly logger = new Logger(UploadsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinary: CloudinaryService,
  ) {}

  // Read at call time: ConfigModule runs when the module is imported, while
  // tests point UPLOAD_DIR at a temp directory afterwards.
  get rootDir(): string {
    return uploadDir(__dirname);
  }

  isEnabled(): boolean {
    return this.cloudinary.isConfigured();
  }

  async save(
    folder: UploadFolder,
    file: Express.Multer.File | undefined,
  ): Promise<StoredImage> {
    if (!this.cloudinary.isConfigured()) {
      throw new ServiceUnavailableException(
        'Cloudinary image storage is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET to enable image uploads.',
      );
    }

    const extension = assertAllowedImage(file);
    const publicId = randomUUID();

    const uploaded = await this.cloudinary.uploadImage({
      folder,
      buffer: file!.buffer,
      publicId,
      format: extension,
    });

    return {
      imageUrl: uploaded.imageUrl,
      imagePublicId: uploaded.imagePublicId,
      imageFilename: null,
    };
  }

  private async isPublicIdReferenced(imagePublicId: string): Promise<boolean> {
    const productImageModel = (
      this.prisma as unknown as {
        productImage?: { count(args: Record<string, unknown>): Promise<number> };
      }
    ).productImage;

    const [productCount, productImageCount, serviceCount] = await Promise.all([
      this.prisma.product.count({ where: { imagePublicId } }),
      productImageModel ? productImageModel.count({ where: { imagePublicId } }) : Promise.resolve(0),
      this.prisma.service.count({ where: { imagePublicId } }),
    ]);
    return productCount + productImageCount + serviceCount > 0;
  }

  /**
   * Explicit admin deletion for an unreferenced Cloudinary asset inside the
   * expected folder. Rejects arbitrary IDs and assets still used by any record.
   */
  async deleteUploadedAsset(
    folder: UploadFolder,
    imagePublicId: string,
  ): Promise<{ success: true }> {
    const parsed = parseCloudinaryPublicId(imagePublicId);
    if (!parsed || parsed.folder !== folder) {
      throw new BadRequestException(
        `imagePublicId must belong to dheera/${folder}/`,
      );
    }

    if (await this.isPublicIdReferenced(imagePublicId)) {
      throw new ConflictException(
        'Cannot delete an image that is still referenced by a product or service',
      );
    }

    await this.cloudinary.deleteImage(imagePublicId);
    return { success: true };
  }

  /**
   * Best-effort cleanup after DB writes/rollbacks: deletes a Cloudinary asset
   * only when it belongs to a valid dheera folder and no product or service
   * still references it. Never throws so committed DB changes are preserved.
   */
  async safeCleanupCloudinaryAsset(imagePublicId: string | null | undefined): Promise<void> {
    if (!imagePublicId || !parseCloudinaryPublicId(imagePublicId)) return;
    if (!this.cloudinary.isConfigured()) return;

    try {
      if (await this.isPublicIdReferenced(imagePublicId)) return;
      await this.cloudinary.deleteImage(imagePublicId);
    } catch {
      this.logger.warn(
        `Deferred Cloudinary cleanup for ${imagePublicId}: asset may remain orphaned`,
      );
    }
  }

  /**
   * Local legacy files are never deleted automatically. Cleanup is deferred to
   * the admin-only orphan report instead.
   */
  deferCleanup(imageUrl: string): void {
    const parsed = parseLocalImageUrl(imageUrl);
    if (!parsed) return;
    this.logger.log(
      `Deferred upload cleanup: /uploads/${parsed.folder}/${parsed.filename} ` +
        '(see GET /api/admin/uploads/orphans)',
    );
  }

  /**
   * Admin-only dry run: lists legacy local image files that no product or
   * service references. Deletes nothing.
   */
  async findOrphanUploads(): Promise<OrphanUploadReport> {
    const productImageModel = (
      this.prisma as unknown as {
        productImage?: { findMany(args: Record<string, unknown>): Promise<Array<{ imageUrl: string }>> };
      }
    ).productImage;

    const [products, productImages, services] = await Promise.all([
      this.prisma.product.findMany({ select: { imageUrl: true } }),
      productImageModel
        ? productImageModel.findMany({ select: { imageUrl: true } })
        : Promise.resolve([]),
      this.prisma.service.findMany({ select: { imageUrl: true } }),
    ]);
    const referencedUrls = new Set([
      ...products.map((row) => row.imageUrl),
      ...productImages.map((row) => row.imageUrl),
      ...services.map((row) => row.imageUrl),
    ]);

    let scanned = 0;
    let referenced = 0;
    const candidates: string[] = [];

    for (const folder of UPLOAD_FOLDERS) {
      let entries;
      try {
        entries = await readdir(join(this.rootDir, folder), { withFileTypes: true });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
        throw error;
      }

      for (const entry of entries) {
        if (
          !entry.isFile() ||
          entry.name.startsWith('.') ||
          !UPLOAD_IMAGE_FILENAME.test(entry.name)
        ) {
          continue;
        }
        scanned += 1;
        if (referencedUrls.has(`/uploads/${folder}/${entry.name}`)) {
          referenced += 1;
        } else {
          candidates.push(`${folder}/${entry.name}`);
        }
      }
    }

    candidates.sort();
    return { scanned, referenced, candidateCount: candidates.length, candidates };
  }
}
