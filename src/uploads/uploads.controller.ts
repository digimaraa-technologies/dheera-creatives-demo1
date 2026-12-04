import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ThrottlerGuard, Throttle } from '@nestjs/throttler';
import { IsString, Matches, MaxLength } from 'class-validator';
import { AdminAuthGuard } from '../auth/guards/admin-auth.guard';
import { CLOUDINARY_PUBLIC_ID, type UploadFolder } from '../common/image-url';
import { RATE_LIMITS } from '../common/rate-limit';
import {
  OrphanUploadReport,
  StoredImage,
  UploadsService,
} from './uploads.service';
import { MAX_IMAGE_BYTES } from './validators/image-file.validator';

const IMAGE_UPLOAD_OPTIONS = {
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
};

class DeleteUploadDto {
  @IsString()
  @MaxLength(255)
  @Matches(CLOUDINARY_PUBLIC_ID, {
    message: 'imagePublicId must be a valid dheera/products or dheera/services asset ID',
  })
  imagePublicId!: string;
}

function assertUploadFolder(folder: string): UploadFolder {
  if (folder === 'products' || folder === 'services') return folder;
  throw new BadRequestException('folder must be "products" or "services"');
}

@Controller('api/admin/uploads')
@UseGuards(AdminAuthGuard, ThrottlerGuard)
@Throttle({ default: RATE_LIMITS.uploads })
export class UploadsController {
  constructor(private readonly uploads: UploadsService) {}

  @Post('products')
  @UseInterceptors(FileInterceptor('image', IMAGE_UPLOAD_OPTIONS))
  uploadProduct(@UploadedFile() file?: Express.Multer.File): Promise<StoredImage> {
    return this.uploads.save('products', file);
  }

  @Post('services')
  @UseInterceptors(FileInterceptor('image', IMAGE_UPLOAD_OPTIONS))
  uploadService(@UploadedFile() file?: Express.Multer.File): Promise<StoredImage> {
    return this.uploads.save('services', file);
  }

  @Delete(':folder')
  @Throttle({ default: RATE_LIMITS.adminWrite })
  remove(
    @Param('folder') folder: string,
    @Body() dto: DeleteUploadDto,
  ): Promise<{ success: true }> {
    return this.uploads.deleteUploadedAsset(
      assertUploadFolder(folder),
      dto.imagePublicId,
    );
  }

  @Get('status')
  @Throttle({ default: RATE_LIMITS.adminRead })
  status(): { enabled: boolean } {
    return { enabled: this.uploads.isEnabled() };
  }

  // Dry run only: reports unreferenced legacy local files and deletes nothing.
  @Get('orphans')
  @Throttle({ default: RATE_LIMITS.adminRead })
  orphans(): Promise<OrphanUploadReport> {
    return this.uploads.findOrphanUploads();
  }
}
