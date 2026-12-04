import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';
import { parseCloudinaryPublicId, type UploadFolder } from '../common/image-url';
import type { ImageExtension } from './validators/image-file.validator';

export interface CloudinaryUploadResult {
  imageUrl: string;
  imagePublicId: string;
}

interface CloudinaryCredentials {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

@Injectable()
export class CloudinaryService {
  private readonly logger = new Logger(CloudinaryService.name);

  constructor(private readonly config: ConfigService) {}

  private readCredentials(): CloudinaryCredentials | null {
    const cloudName = (
      process.env.CLOUDINARY_CLOUD_NAME ??
      this.config.get<string>('CLOUDINARY_CLOUD_NAME') ??
      ''
    ).trim();
    const apiKey = (
      process.env.CLOUDINARY_API_KEY ??
      this.config.get<string>('CLOUDINARY_API_KEY') ??
      ''
    ).trim();
    const apiSecret = (
      process.env.CLOUDINARY_API_SECRET ??
      this.config.get<string>('CLOUDINARY_API_SECRET') ??
      ''
    ).trim();

    if (!cloudName || !apiKey || !apiSecret) return null;
    return { cloudName, apiKey, apiSecret };
  }

  isConfigured(): boolean {
    return this.readCredentials() !== null;
  }

  async uploadImage(options: {
    folder: UploadFolder;
    buffer: Buffer;
    publicId: string;
    format: ImageExtension;
  }): Promise<CloudinaryUploadResult> {
    const credentials = this.readCredentials();
    if (!credentials) {
      throw new ServiceUnavailableException(
        'Cloudinary image storage is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET to enable image uploads.',
      );
    }

    cloudinary.config({
      cloud_name: credentials.cloudName,
      api_key: credentials.apiKey,
      api_secret: credentials.apiSecret,
      secure: true,
    });

    const folderPath = `dheera/${options.folder}`;

    try {
      const result = await new Promise<{ secure_url?: string; public_id?: string }>(
        (resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            {
              folder: folderPath,
              public_id: options.publicId,
              format: options.format,
              resource_type: 'image',
              use_filename: false,
              unique_filename: false,
              overwrite: false,
            },
            (error, uploadResult) => {
              if (error || !uploadResult) {
                reject(error ?? new Error('Empty Cloudinary upload response'));
                return;
              }
              resolve(uploadResult);
            },
          );
          stream.end(options.buffer);
        },
      );

      if (!result.secure_url || !result.public_id) {
        throw new Error('Incomplete Cloudinary upload response');
      }

      return {
        imageUrl: result.secure_url,
        imagePublicId: result.public_id,
      };
    } catch (error) {
      const code = (error as { http_code?: number; name?: string })?.http_code;
      this.logger.error(
        `Cloudinary upload failed for ${folderPath}${code ? ` (HTTP ${code})` : ''}`,
      );
      throw new BadGatewayException(
        'Failed to store image in Cloudinary. Please try again.',
      );
    }
  }

  async deleteImage(publicId: string): Promise<void> {
    const parsed = parseCloudinaryPublicId(publicId);
    if (!parsed) {
      throw new Error('Refusing to delete an unexpected Cloudinary publicId');
    }

    const credentials = this.readCredentials();
    if (!credentials) {
      throw new ServiceUnavailableException(
        'Cloudinary image storage is not configured.',
      );
    }

    cloudinary.config({
      cloud_name: credentials.cloudName,
      api_key: credentials.apiKey,
      api_secret: credentials.apiSecret,
      secure: true,
    });

    try {
      await cloudinary.uploader.destroy(publicId, {
        resource_type: 'image',
        invalidate: true,
      });
    } catch (error) {
      const code = (error as { http_code?: number })?.http_code;
      this.logger.warn(
        `Cloudinary delete failed for ${publicId}${code ? ` (HTTP ${code})` : ''}`,
      );
      throw new BadGatewayException('Failed to delete image from Cloudinary.');
    }
  }
}
