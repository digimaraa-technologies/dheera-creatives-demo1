import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  CatalogImageInputDto,
  CatalogItemDto,
  ProductImageDto,
  PublicCatalogItemDto,
  PublicProductDetailDto,
  PublicProductImageDto,
} from '../common/catalog-item.dto';
import { AdminCatalogQueryDto, PublicCatalogQueryDto } from '../common/catalog-query.dto';
import {
  CatalogResourceService,
  CatalogRow,
  toDto as toBaseDto,
  toPublicDto as toBasePublicDto,
} from '../common/catalog.service';
import { parseLocalImageUrl } from '../common/image-url';
import { Paginated, pageArgs } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { UploadsService } from '../uploads/uploads.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';

export type ProductDto = CatalogItemDto;
export type PublicProductDto = PublicCatalogItemDto;
export type { PublicProductDetailDto };

export interface ProductImageRow {
  id: string;
  productId?: string;
  imageUrl: string;
  imagePublicId: string | null;
  imageFilename: string | null;
  sortOrder: number;
  isPrimary: boolean;
  createdAt?: Date;
}

export interface ProductRowWithImages extends CatalogRow {
  images?: ProductImageRow[];
}

interface NormalizedProductImage {
  imageUrl: string;
  imagePublicId: string | null;
  imageFilename: string | null;
  sortOrder: number;
  isPrimary: boolean;
}

const RELATED_LIMIT = 4;

/** Split a category field cleanly into normalized unique tokens for overlap matching. */
export function parseCategories(category: string | null | undefined): string[] {
  if (!category) return [];
  const seen = new Set<string>();
  const result: string[] = [];

  for (const part of category.split(/[,;|]+/)) {
    const token = part.trim().toLowerCase();
    if (token && !seen.has(token)) {
      seen.add(token);
      result.push(token);
    }
  }
  return result;
}

function normalizeProductImages(
  imagesInput?: CatalogImageInputDto[],
  legacySingle?: {
    imageUrl?: string;
    imagePublicId?: string | null;
    imageFilename?: string | null;
  },
): NormalizedProductImage[] {
  const source: Array<{
    imageUrl: string;
    imagePublicId?: string | null;
    imageFilename?: string | null;
    sortOrder?: number;
    isPrimary?: boolean;
  }> =
    imagesInput && imagesInput.length > 0
      ? imagesInput
      : legacySingle?.imageUrl !== undefined
        ? [
            {
              imageUrl: legacySingle.imageUrl,
              imagePublicId: legacySingle.imagePublicId ?? null,
              imageFilename: legacySingle.imageFilename ?? null,
              sortOrder: 0,
              isPrimary: true,
            },
          ]
        : [];

  if (source.length === 0) {
    throw new BadRequestException('At least one product image is required');
  }

  const ordered = source
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => (a.item.sortOrder ?? a.idx) - (b.item.sortOrder ?? b.idx) || a.idx - b.idx)
    .map((entry) => entry.item);

  const seenKeys = new Set<string>();
  const deduped: Array<{
    imageUrl: string;
    imagePublicId: string | null;
    imageFilename: string | null;
    isPrimary: boolean;
  }> = [];

  for (const entry of ordered) {
    const trimmedUrl = entry.imageUrl.trim();
    const isLocal = Boolean(parseLocalImageUrl(trimmedUrl));
    const resolvedPublicId =
      entry.imagePublicId !== undefined
        ? entry.imagePublicId
        : isLocal
          ? null
          : null;
    const resolvedFilename =
      entry.imageFilename !== undefined
        ? entry.imageFilename
        : parseLocalImageUrl(trimmedUrl)?.filename ?? null;

    const dedupeKey = resolvedPublicId ? `pid:${resolvedPublicId}` : `url:${trimmedUrl}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    deduped.push({
      imageUrl: trimmedUrl,
      imagePublicId: resolvedPublicId,
      imageFilename: resolvedFilename,
      isPrimary: Boolean(entry.isPrimary),
    });
  }

  if (deduped.length === 0) {
    throw new BadRequestException('At least one product image is required');
  }

  let primaryIndex = deduped.findIndex((item) => item.isPrimary);
  if (primaryIndex < 0) primaryIndex = 0;

  return deduped.map((item, idx) => ({
    imageUrl: item.imageUrl,
    imagePublicId: item.imagePublicId,
    imageFilename: item.imageFilename,
    sortOrder: idx,
    isPrimary: idx === primaryIndex,
  }));
}

function resolveRowImages(row: ProductRowWithImages): ProductImageDto[] {
  if (Array.isArray(row.images) && row.images.length > 0) {
    const sorted = [...row.images].sort((a, b) => a.sortOrder - b.sortOrder);
    const hasPrimary = sorted.some((img) => img.isPrimary);
    return sorted.map((img, idx) => ({
      id: img.id,
      imageUrl: img.imageUrl,
      imagePublicId: img.imagePublicId ?? null,
      imageFilename: img.imageFilename ?? null,
      sortOrder: img.sortOrder ?? idx,
      isPrimary: hasPrimary ? Boolean(img.isPrimary) : idx === 0,
    }));
  }

  if (row.imageUrl) {
    return [
      {
        id: row.id,
        imageUrl: row.imageUrl,
        imagePublicId: row.imagePublicId ?? null,
        imageFilename: row.imageFilename ?? null,
        sortOrder: 0,
        isPrimary: true,
      },
    ];
  }

  return [];
}

function toPublicImageDto(image: ProductImageDto): PublicProductImageDto {
  return {
    id: image.id,
    imageUrl: image.imageUrl,
    sortOrder: image.sortOrder,
    isPrimary: image.isPrimary,
  };
}

function toProductDto(row: ProductRowWithImages): ProductDto {
  const images = resolveRowImages(row);
  const primary = images.find((img) => img.isPrimary) ?? images[0];
  const base = toBaseDto(row);
  return {
    ...base,
    imageUrl: primary?.imageUrl ?? base.imageUrl,
    imagePublicId: primary ? primary.imagePublicId : base.imagePublicId,
    imageFilename: primary ? primary.imageFilename : base.imageFilename,
    images,
  };
}

function toPublicProductDto(row: ProductRowWithImages): PublicProductDto {
  const images = resolveRowImages(row);
  const primary = images.find((img) => img.isPrimary) ?? images[0];
  const base = toBasePublicDto(row);
  return {
    ...base,
    imageUrl: primary?.imageUrl ?? base.imageUrl,
    images: images.map(toPublicImageDto),
  };
}

@Injectable()
export class ProductsService extends CatalogResourceService {
  constructor(prisma: PrismaService, uploads: UploadsService) {
    super(prisma, uploads, 'product', { singular: 'product', title: 'Product' });
  }

  private get productImageDelegate():
    | {
        deleteMany(args: Record<string, unknown>): Promise<unknown>;
        createMany(args: Record<string, unknown>): Promise<unknown>;
        update(args: Record<string, unknown>): Promise<unknown>;
        create(args: Record<string, unknown>): Promise<unknown>;
      }
    | undefined {
    return (
      this.prisma as unknown as {
        productImage?: {
          deleteMany(args: Record<string, unknown>): Promise<unknown>;
          createMany(args: Record<string, unknown>): Promise<unknown>;
          update(args: Record<string, unknown>): Promise<unknown>;
          create(args: Record<string, unknown>): Promise<unknown>;
        };
      }
    ).productImage;
  }

  override async list(query: AdminCatalogQueryDto): Promise<Paginated<ProductDto>> {
    return this.findProductPage(query, query.isActive, false, toProductDto);
  }

  override async listPublic(
    query: PublicCatalogQueryDto,
  ): Promise<Paginated<PublicProductDto>> {
    return this.findProductPage(query, true, true, toPublicProductDto);
  }

  override async findById(id: string): Promise<ProductDto> {
    const row = (await this.prisma.product.findUnique({
      where: { id },
      include: { images: { orderBy: { sortOrder: 'asc' } } },
    })) as ProductRowWithImages | null;

    if (!row) {
      throw new NotFoundException('Product not found');
    }
    return toProductDto(row);
  }

  override async findBySlug(slug: string): Promise<PublicProductDetailDto> {
    const row = (await this.prisma.product.findFirst({
      where: { slug, isActive: true },
      include: { images: { orderBy: { sortOrder: 'asc' } } },
    })) as ProductRowWithImages | null;

    if (!row) {
      throw new NotFoundException('Product not found');
    }

    const base = toPublicProductDto(row);
    const { relatedProducts, relatedTotal } = await this.findRelatedProducts(row);

    return {
      ...base,
      images: base.images ?? [],
      relatedProducts,
      relatedTotal,
    };
  }

  async findRelatedProducts(
    source: Pick<ProductRowWithImages, 'id' | 'category'>,
  ): Promise<{ relatedProducts: PublicProductDto[]; relatedTotal: number }> {
    const sourceTokens = parseCategories(source.category);
    if (sourceTokens.length === 0) {
      return { relatedProducts: [], relatedTotal: 0 };
    }

    if (typeof this.prisma.product?.findMany !== 'function') {
      return { relatedProducts: [], relatedTotal: 0 };
    }

    const candidates = (await this.prisma.product.findMany({
      where: {
        isActive: true,
        id: { not: source.id },
        OR: sourceTokens.map((token) => ({ category: { contains: token } })),
      },
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
      take: 100,
      include: { images: { orderBy: { sortOrder: 'asc' } } },
    })) as ProductRowWithImages[];

    const sourceSet = new Set(sourceTokens);
    const seenIds = new Set<string>();
    const scored: Array<{ row: ProductRowWithImages; overlap: number }> = [];

    for (const candidate of candidates) {
      if (!candidate || candidate.id === source.id || !candidate.isActive) continue;
      if (seenIds.has(candidate.id)) continue;
      seenIds.add(candidate.id);

      const candidateTokens = parseCategories(candidate.category);
      let overlap = 0;
      for (const token of candidateTokens) {
        if (sourceSet.has(token)) overlap += 1;
      }
      if (overlap > 0) {
        scored.push({ row: candidate, overlap });
      }
    }

    scored.sort((a, b) => {
      if (b.overlap !== a.overlap) return b.overlap - a.overlap;
      if (a.row.displayOrder !== b.row.displayOrder) {
        return a.row.displayOrder - b.row.displayOrder;
      }
      const byName = a.row.name.localeCompare(b.row.name);
      if (byName !== 0) return byName;
      return a.row.id.localeCompare(b.row.id);
    });

    return {
      relatedProducts: scored.slice(0, RELATED_LIMIT).map((entry) => toPublicProductDto(entry.row)),
      relatedTotal: scored.length,
    };
  }

  override async create(dto: CreateProductDto): Promise<ProductDto> {
    const slug = this.resolveSlug(dto.slug ?? dto.name);
    const normalizedImages = normalizeProductImages(dto.images, {
      imageUrl: dto.imageUrl,
      imagePublicId: dto.imagePublicId,
      imageFilename: dto.imageFilename,
    });
    const primary = normalizedImages.find((img) => img.isPrimary) ?? normalizedImages[0];

    try {
      const created = (await this.prisma.product.create({
        data: {
          name: dto.name,
          slug,
          description: dto.description,
          category: dto.category,
          imageUrl: primary.imageUrl,
          imagePublicId: primary.imagePublicId,
          imageFilename: primary.imageFilename,
          price: dto.price ?? null,
          displayOrder: dto.displayOrder ?? 0,
          isActive: dto.isActive ?? true,
          images: {
            create: normalizedImages.map((img) => ({
              imageUrl: img.imageUrl,
              imagePublicId: img.imagePublicId,
              imageFilename: img.imageFilename,
              sortOrder: img.sortOrder,
              isPrimary: img.isPrimary,
            })),
          },
        },
        include: { images: { orderBy: { sortOrder: 'asc' } } },
      })) as ProductRowWithImages;

      return toProductDto(created);
    } catch (error) {
      await this.cleanupImagesList(normalizedImages);
      throw this.mapWriteError(error);
    }
  }

  override async update(id: string, dto: UpdateProductDto): Promise<ProductDto> {
    const existing = (await this.prisma.product.findUnique({
      where: { id },
      include: { images: { orderBy: { sortOrder: 'asc' } } },
    })) as ProductRowWithImages | null;

    if (!existing) {
      throw new NotFoundException('Product not found');
    }

    const existingImages = resolveRowImages(existing);
    const oldPublicIds = new Set(
      [existing.imagePublicId, ...existingImages.map((img) => img.imagePublicId)].filter(
        (val): val is string => Boolean(val),
      ),
    );
    const oldUrls = new Set(
      [existing.imageUrl, ...existingImages.map((img) => img.imageUrl)].filter(Boolean),
    );

    const data: Record<string, unknown> = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.category !== undefined) data.category = dto.category;
    if (dto.slug !== undefined) data.slug = this.resolveSlug(dto.slug);
    if (dto.price !== undefined) data.price = dto.price;
    if (dto.displayOrder !== undefined) data.displayOrder = dto.displayOrder;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;

    if (dto.images !== undefined) {
      const normalizedImages = normalizeProductImages(dto.images);
      const primary = normalizedImages.find((img) => img.isPrimary) ?? normalizedImages[0];
      data.imageUrl = primary.imageUrl;
      data.imagePublicId = primary.imagePublicId;
      data.imageFilename = primary.imageFilename;

      let updated: ProductRowWithImages;
      try {
        updated = await this.persistProductWithImages(id, data, normalizedImages);
      } catch (error) {
        const addedOnly = normalizedImages.filter(
          (img) => img.imagePublicId && !oldPublicIds.has(img.imagePublicId),
        );
        await this.cleanupImagesList(addedOnly);
        for (const img of normalizedImages) {
          if (!oldUrls.has(img.imageUrl)) {
            this.uploads.deferCleanup(img.imageUrl);
          }
        }
        throw this.mapWriteError(error);
      }

      const keptPublicIds = new Set(
        normalizedImages
          .map((img) => img.imagePublicId)
          .filter((val): val is string => Boolean(val)),
      );
      const keptUrls = new Set(normalizedImages.map((img) => img.imageUrl));

      for (const oldId of oldPublicIds) {
        if (!keptPublicIds.has(oldId)) {
          await this.uploads.safeCleanupCloudinaryAsset(oldId);
        }
      }
      for (const oldUrl of oldUrls) {
        if (!keptUrls.has(oldUrl)) {
          this.uploads.deferCleanup(oldUrl);
        }
      }

      return toProductDto(updated);
    }

    // Legacy / scalar-only update path (no `images` array in payload).
    if (dto.imageUrl !== undefined) {
      data.imageUrl = dto.imageUrl;
      if (dto.imageFilename === undefined) {
        data.imageFilename = parseLocalImageUrl(dto.imageUrl)?.filename ?? null;
      }
      if (dto.imagePublicId === undefined && parseLocalImageUrl(dto.imageUrl)) {
        data.imagePublicId = null;
      }
    }
    if (dto.imagePublicId !== undefined) data.imagePublicId = dto.imagePublicId;
    if (dto.imageFilename !== undefined) data.imageFilename = dto.imageFilename;

    let updated: ProductRowWithImages;
    try {
      updated = await this.persistScalarProductUpdate(id, data, existingImages, dto);
    } catch (error) {
      if (dto.imagePublicId && !oldPublicIds.has(dto.imagePublicId)) {
        await this.uploads.safeCleanupCloudinaryAsset(dto.imagePublicId);
      } else if (dto.imageUrl !== undefined && !oldUrls.has(dto.imageUrl)) {
        this.uploads.deferCleanup(dto.imageUrl);
      }
      throw this.mapWriteError(error);
    }

    const updatedImages = resolveRowImages(updated);
    const keptPublicIds = new Set(
      [updated.imagePublicId, ...updatedImages.map((img) => img.imagePublicId)].filter(
        (val): val is string => Boolean(val),
      ),
    );
    const keptUrls = new Set(
      [updated.imageUrl, ...updatedImages.map((img) => img.imageUrl)].filter(Boolean),
    );

    for (const oldId of oldPublicIds) {
      if (!keptPublicIds.has(oldId)) {
        await this.uploads.safeCleanupCloudinaryAsset(oldId);
      }
    }
    for (const oldUrl of oldUrls) {
      if (!keptUrls.has(oldUrl)) {
        this.uploads.deferCleanup(oldUrl);
      }
    }

    return toProductDto(updated);
  }

  override async remove(id: string): Promise<{ success: true }> {
    const existing = (await this.prisma.product.findUnique({
      where: { id },
      include: { images: { orderBy: { sortOrder: 'asc' } } },
    })) as ProductRowWithImages | null;

    if (!existing) {
      throw new NotFoundException('Product not found');
    }

    const allImages = resolveRowImages(existing);
    const publicIds = new Set(
      [existing.imagePublicId, ...allImages.map((img) => img.imagePublicId)].filter(
        (val): val is string => Boolean(val),
      ),
    );
    const localUrls = new Set(
      [existing.imageUrl, ...allImages.map((img) => img.imageUrl)].filter(Boolean),
    );

    await this.prisma.product.delete({ where: { id } });

    for (const pubId of publicIds) {
      await this.uploads.safeCleanupCloudinaryAsset(pubId);
    }
    for (const url of localUrls) {
      this.uploads.deferCleanup(url);
    }

    return { success: true };
  }

  private async persistProductWithImages(
    id: string,
    data: Record<string, unknown>,
    normalizedImages: NormalizedProductImage[],
  ): Promise<ProductRowWithImages> {
    if (typeof this.prisma.$transaction === 'function' && this.productImageDelegate) {
      return this.prisma.$transaction(async (tx) => {
        await tx.productImage.deleteMany({ where: { productId: id } });
        await tx.product.update({ where: { id }, data: data as Prisma.ProductUpdateInput });
        await tx.productImage.createMany({
          data: normalizedImages.map((img) => ({
            productId: id,
            imageUrl: img.imageUrl,
            imagePublicId: img.imagePublicId,
            imageFilename: img.imageFilename,
            sortOrder: img.sortOrder,
            isPrimary: img.isPrimary,
          })),
        });
        const reloaded = await tx.product.findUnique({
          where: { id },
          include: { images: { orderBy: { sortOrder: 'asc' } } },
        });
        return reloaded as ProductRowWithImages;
      });
    }

    const updated = (await this.prisma.product.update({
      where: { id },
      data: data as Prisma.ProductUpdateInput,
    })) as ProductRowWithImages;
    return {
      ...updated,
      images: normalizedImages.map((img, idx) => ({
        id: `${id}-img-${idx}`,
        ...img,
      })),
    };
  }

  private async persistScalarProductUpdate(
    id: string,
    data: Record<string, unknown>,
    existingImages: ProductImageDto[],
    dto: UpdateProductDto,
  ): Promise<ProductRowWithImages> {
    const primaryImageChanged =
      dto.imageUrl !== undefined ||
      dto.imagePublicId !== undefined ||
      dto.imageFilename !== undefined;

    if (
      primaryImageChanged &&
      this.productImageDelegate &&
      typeof this.prisma.$transaction === 'function'
    ) {
      return this.prisma.$transaction(async (tx) => {
        const row = await tx.product.update({
          where: { id },
          data: data as Prisma.ProductUpdateInput,
        });

        const existingPrimary =
          existingImages.find((img) => img.isPrimary) ?? existingImages[0];
        if (existingPrimary && existingPrimary.id !== id) {
          await tx.productImage.update({
            where: { id: existingPrimary.id },
            data: {
              imageUrl: row.imageUrl,
              imagePublicId: row.imagePublicId,
              imageFilename: row.imageFilename,
              isPrimary: true,
            },
          });
        } else {
          await tx.productImage.create({
            data: {
              productId: id,
              imageUrl: row.imageUrl,
              imagePublicId: row.imagePublicId,
              imageFilename: row.imageFilename,
              sortOrder: 0,
              isPrimary: true,
            },
          });
        }

        const reloaded = await tx.product.findUnique({
          where: { id },
          include: { images: { orderBy: { sortOrder: 'asc' } } },
        });
        return reloaded as ProductRowWithImages;
      });
    }

    const updated = (await this.prisma.product.update({
      where: { id },
      data: data as Prisma.ProductUpdateInput,
      ...(this.productImageDelegate
        ? { include: { images: { orderBy: { sortOrder: 'asc' } } } }
        : {}),
    })) as ProductRowWithImages;
    return updated;
  }

  private async findProductPage<T>(
    query: PublicCatalogQueryDto & Partial<AdminCatalogQueryDto>,
    isActive: boolean | undefined,
    activeCategoriesOnly: boolean,
    mapRow: (row: ProductRowWithImages) => T,
  ): Promise<Paginated<T>> {
    const where: Prisma.ProductWhereInput = {};
    if (isActive !== undefined) where.isActive = isActive;
    if (query.category) where.category = query.category;
    if (query.search) where.name = { contains: query.search };

    const { skip, take } = pageArgs(query.page, query.pageSize);
    const sortField = query.sortBy ?? 'displayOrder';
    const orderBy = { [sortField]: query.sortDir ?? 'asc' };

    const [total, rows, categories] = await this.prisma.$transaction([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        orderBy,
        skip,
        take,
        include: { images: { orderBy: { sortOrder: 'asc' } } },
      }),
      this.prisma.product.findMany({
        distinct: ['category'],
        where: activeCategoriesOnly ? { isActive: true } : {},
        select: { category: true },
        orderBy: { category: 'asc' },
      }),
    ]);

    return {
      items: (rows as ProductRowWithImages[]).map(mapRow),
      total,
      page: query.page,
      pageSize: query.pageSize,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
      categories: categories.map((row) => row.category),
    };
  }

  private async cleanupImagesList(
    images: Array<{ imageUrl: string; imagePublicId?: string | null }>,
  ): Promise<void> {
    const cleanedIds = new Set<string>();
    for (const img of images) {
      if (img.imagePublicId) {
        if (!cleanedIds.has(img.imagePublicId)) {
          cleanedIds.add(img.imagePublicId);
          await this.uploads.safeCleanupCloudinaryAsset(img.imagePublicId);
        }
      } else {
        this.uploads.deferCleanup(img.imageUrl);
      }
    }
  }
}
