import { PartialType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  CATALOG_IMAGE_URL,
  CLOUDINARY_PUBLIC_ID,
  UPLOAD_IMAGE_FILENAME,
} from './image-url';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface ProductImageDto {
  id: string;
  imageUrl: string;
  imagePublicId: string | null;
  imageFilename: string | null;
  sortOrder: number;
  isPrimary: boolean;
}

export interface PublicProductImageDto {
  id: string;
  imageUrl: string;
  sortOrder: number;
  isPrimary: boolean;
}

export class CatalogImageInputDto {
  @IsOptional()
  @IsUUID()
  id?: string;

  @IsString()
  @MaxLength(2048)
  @Matches(CATALOG_IMAGE_URL, {
    message:
      'imageUrl must be a Cloudinary dheera/products or dheera/services URL (or legacy /uploads/ path)',
  })
  imageUrl!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Matches(CLOUDINARY_PUBLIC_ID, {
    message:
      'imagePublicId must be a valid dheera/products or dheera/services asset ID',
  })
  imagePublicId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Matches(UPLOAD_IMAGE_FILENAME, {
    message: 'imageFilename must be the UUID file name of an uploaded image',
  })
  imageFilename?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000)
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export interface CatalogItemDto {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: string;
  imageUrl: string;
  imagePublicId: string | null;
  imageFilename: string | null;
  price: number | null;
  displayOrder: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  images?: ProductImageDto[];
}

export interface PublicCatalogItemDto {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: string;
  imageUrl: string;
  price: number | null;
  displayOrder: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  images?: PublicProductImageDto[];
}

export interface PublicProductDetailDto extends PublicCatalogItemDto {
  images: PublicProductImageDto[];
  relatedProducts: PublicCatalogItemDto[];
  relatedTotal: number;
}

export class CreateCatalogItemDto {
  @IsString()
  @Length(1, 160)
  name!: string;

  @IsString()
  @Length(1, 5000)
  description!: string;

  @IsString()
  @Length(1, 80)
  category!: string;

  @IsOptional()
  @IsString()
  @Length(1, 160)
  @Matches(SLUG, {
    message: 'slug must contain lowercase letters, numbers and hyphens only',
  })
  slug?: string;

  @IsString()
  @MaxLength(2048)
  @Matches(CATALOG_IMAGE_URL, {
    message:
      'imageUrl must be a Cloudinary dheera/products or dheera/services URL (or legacy /uploads/ path)',
  })
  imageUrl!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Matches(CLOUDINARY_PUBLIC_ID, {
    message:
      'imagePublicId must be a valid dheera/products or dheera/services asset ID',
  })
  imagePublicId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Matches(UPLOAD_IMAGE_FILENAME, {
    message: 'imageFilename must be the UUID file name of an uploaded image',
  })
  imageFilename?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99_999_999.99)
  price?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(-100_000)
  @Max(100_000)
  displayOrder?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateCatalogItemDto extends PartialType(CreateCatalogItemDto) {}
