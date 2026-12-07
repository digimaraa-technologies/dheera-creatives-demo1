import { OmitType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  CatalogImageInputDto,
  CreateCatalogItemDto,
} from '../../common/catalog-item.dto';
import { CATALOG_IMAGE_URL } from '../../common/image-url';

export class CreateProductDto extends OmitType(CreateCatalogItemDto, ['imageUrl'] as const) {
  @ValidateIf((obj: CreateProductDto) => !Array.isArray(obj.images) || obj.images.length === 0)
  @IsString()
  @MaxLength(2048)
  @Matches(CATALOG_IMAGE_URL, {
    message:
      'imageUrl must be a Cloudinary dheera/products or dheera/services URL (or legacy /uploads/ path)',
  })
  imageUrl!: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1, { message: 'At least one product image is required' })
  @ArrayMaxSize(12, { message: 'A product can have at most 12 images' })
  @ValidateNested({ each: true })
  @Type(() => CatalogImageInputDto)
  images?: CatalogImageInputDto[];
}
