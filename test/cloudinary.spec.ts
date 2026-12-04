import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it, mock } from 'node:test';
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { v2 as cloudinary } from 'cloudinary';
import express from 'express';
import { PassThrough } from 'node:stream';
import request from 'supertest';
import { AuthService } from '../src/auth/auth.service';
import { CSRF_COOKIE, CSRF_HEADER, SESSION_COOKIE } from '../src/auth/auth.cookies';
import { securityHeaders } from '../src/common/security-headers';
import { PrismaService } from '../src/prisma/prisma.service';
import { ProductsService } from '../src/products/products.service';
import { ServicesService } from '../src/services/services.service';
import { CloudinaryService } from '../src/uploads/cloudinary.service';
import { UploadsController } from '../src/uploads/uploads.controller';
import { UploadsService } from '../src/uploads/uploads.service';
import { AuthModule } from '../src/auth/auth.module';
import { assertAllowedImage } from '../src/uploads/validators/image-file.validator';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(8)]);
const AVIF = Buffer.concat([Buffer.alloc(4), Buffer.from('ftypavif'), Buffer.alloc(8)]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

function makeConfig(values: Record<string, string | undefined>): ConfigService {
  return { get: (key: string) => values[key] } as unknown as ConfigService;
}

function withCloudinaryEnv<T>(
  values: Record<string, string | undefined>,
  fn: () => T,
): T {
  const keys = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'] as const;
  const previous = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  for (const k of keys) {
    if (values[k] === undefined) delete process.env[k];
    else process.env[k] = values[k];
  }
  try {
    return fn();
  } finally {
    for (const k of keys) {
      if (previous[k] === undefined) delete process.env[k];
      else process.env[k] = previous[k];
    }
  }
}

describe('CloudinaryService (mocked SDK)', () => {
  it('reports configured only when all three Cloudinary credentials are present', () => {
    withCloudinaryEnv({}, () => {
      const missing = new CloudinaryService(makeConfig({}));
      assert.equal(missing.isConfigured(), false);

      const partial = new CloudinaryService(
        makeConfig({ CLOUDINARY_CLOUD_NAME: 'demo', CLOUDINARY_API_KEY: 'key' }),
      );
      assert.equal(partial.isConfigured(), false);

      const complete = new CloudinaryService(
        makeConfig({
          CLOUDINARY_CLOUD_NAME: 'demo',
          CLOUDINARY_API_KEY: 'key',
          CLOUDINARY_API_SECRET: 'secret',
        }),
      );
      assert.equal(complete.isConfigured(), true);
    });
  });

  it('uploads into dheera/{folder} and returns secure_url + public_id', async () => {
    let capturedOptions: Record<string, unknown> | undefined;
    const streamStub = mock.method(
      cloudinary.uploader,
      'upload_stream',
      (options: any, cb: any) => {
        capturedOptions = options;
        const pass = new PassThrough();
        pass.on('finish', () => {
          cb(null, {
            secure_url: `https://res.cloudinary.com/demo/image/upload/v1/${options.folder}/${options.public_id}.${options.format}`,
            public_id: `${options.folder}/${options.public_id}`,
          });
        });
        return pass as any;
      },
    );

    try {
      const service = new CloudinaryService(
        makeConfig({
          CLOUDINARY_CLOUD_NAME: 'demo',
          CLOUDINARY_API_KEY: 'key',
          CLOUDINARY_API_SECRET: 'super-secret-value',
        }),
      );
      const id = randomUUID();
      const result = await service.uploadImage({
        folder: 'products',
        buffer: PNG,
        publicId: id,
        format: 'png',
      });

      assert.equal(capturedOptions?.folder, 'dheera/products');
      assert.equal(capturedOptions?.public_id, id);
      assert.equal(capturedOptions?.resource_type, 'image');
      assert.equal(result.imagePublicId, `dheera/products/${id}`);
      assert.equal(
        result.imageUrl,
        `https://res.cloudinary.com/demo/image/upload/v1/dheera/products/${id}.png`,
      );
    } finally {
      streamStub.mock.restore();
    }
  });

  it('masks Cloudinary SDK errors without leaking secrets', async () => {
    const streamStub = mock.method(
      cloudinary.uploader,
      'upload_stream',
      (_options: any, cb: any) => {
        const pass = new PassThrough();
        pass.on('finish', () => {
          cb({ message: 'Invalid signature super-secret-value', http_code: 401 });
        });
        return pass as any;
      },
    );

    try {
      const service = new CloudinaryService(
        makeConfig({
          CLOUDINARY_CLOUD_NAME: 'demo',
          CLOUDINARY_API_KEY: 'key',
          CLOUDINARY_API_SECRET: 'super-secret-value',
        }),
      );
      await assert.rejects(
        () =>
          service.uploadImage({
            folder: 'services',
            buffer: JPEG,
            publicId: randomUUID(),
            format: 'jpg',
          }),
        (err: unknown) => {
          assert.ok(err instanceof BadGatewayException);
          assert.equal((err as Error).message.includes('super-secret-value'), false);
          return true;
        },
      );
    } finally {
      streamStub.mock.restore();
    }
  });

  it('refuses arbitrary public IDs on delete and destroys valid assets', async () => {
    const destroyStub = mock.method(cloudinary.uploader, 'destroy', async () => ({
      result: 'ok',
    }));

    try {
      const service = new CloudinaryService(
        makeConfig({
          CLOUDINARY_CLOUD_NAME: 'demo',
          CLOUDINARY_API_KEY: 'key',
          CLOUDINARY_API_SECRET: 'secret',
        }),
      );

      await assert.rejects(
        () => service.deleteImage('other-folder/anything'),
        /unexpected Cloudinary publicId/,
      );
      assert.equal(destroyStub.mock.callCount(), 0);

      const validId = `dheera/products/${randomUUID()}`;
      await service.deleteImage(validId);
      assert.equal(destroyStub.mock.callCount(), 1);
      assert.deepEqual(destroyStub.mock.calls[0].arguments, [
        validId,
        { resource_type: 'image', invalidate: true },
      ]);
    } finally {
      destroyStub.mock.restore();
    }
  });
});

describe('Image validation & UploadsService lifecycle', () => {
  it('accepts JPG/JPEG, PNG and WebP and rejects AVIF, SVG and oversized files', () => {
    assert.equal(
      assertAllowedImage({ buffer: JPEG, mimetype: 'image/jpeg', size: JPEG.length } as any),
      'jpg',
    );
    assert.equal(
      assertAllowedImage({ buffer: PNG, mimetype: 'image/png', size: PNG.length } as any),
      'png',
    );
    assert.equal(
      assertAllowedImage({ buffer: WEBP, mimetype: 'image/webp', size: WEBP.length } as any),
      'webp',
    );

    assert.throws(
      () => assertAllowedImage({ buffer: AVIF, mimetype: 'image/avif', size: AVIF.length } as any),
      BadRequestException,
    );
    assert.throws(
      () => assertAllowedImage({ buffer: SVG, mimetype: 'image/svg+xml', size: SVG.length } as any),
      BadRequestException,
    );
    assert.throws(
      () =>
        assertAllowedImage({
          buffer: PNG,
          mimetype: 'image/png',
          size: 5 * 1024 * 1024 + 1,
        } as any),
      PayloadTooLargeException,
    );
  });

  it('rejects uploads with 503 when Cloudinary is not configured', async () => {
    const prisma = { product: { count: async () => 0 }, service: { count: async () => 0 } } as any;
    const cloudinarySvc = { isConfigured: () => false } as any;
    const uploads = new UploadsService(prisma, cloudinarySvc);

    await assert.rejects(
      () => uploads.save('products', { buffer: PNG, mimetype: 'image/png', size: PNG.length } as any),
      ServiceUnavailableException,
    );
  });

  it('refuses to delete an asset still referenced by a product or service', async () => {
    const publicId = `dheera/products/${randomUUID()}`;
    let deleted = false;
    const prisma = {
      product: { count: async () => 1 },
      service: { count: async () => 0 },
    } as any;
    const cloudinarySvc = {
      isConfigured: () => true,
      deleteImage: async () => {
        deleted = true;
      },
    } as any;
    const uploads = new UploadsService(prisma, cloudinarySvc);

    await assert.rejects(
      () => uploads.deleteUploadedAsset('products', publicId),
      ConflictException,
    );
    await assert.rejects(
      () => uploads.deleteUploadedAsset('services', publicId),
      BadRequestException,
    );
    assert.equal(deleted, false);
  });
});

describe('Catalog image lifecycle (ProductsService & ServicesService)', () => {
  it('cleans up newly uploaded asset when DB create fails', async () => {
    const cleaned: string[] = [];
    const newPublicId = `dheera/products/${randomUUID()}`;
    const prisma = {
      product: {
        create: async () => {
          throw new Error('DB failure');
        },
      },
    } as any;
    const uploads = {
      safeCleanupCloudinaryAsset: async (id: string) => {
        cleaned.push(id);
      },
      deferCleanup: () => undefined,
    } as any;
    const products = new ProductsService(prisma, uploads);

    await assert.rejects(() =>
      products.create({
        name: 'Silk Blouse',
        description: 'Desc',
        category: 'Blouses',
        imageUrl: `https://res.cloudinary.com/demo/image/upload/v1/${newPublicId}.png`,
        imagePublicId: newPublicId,
      }),
    );

    assert.deepEqual(cleaned, [newPublicId]);
  });

  it('deletes old Cloudinary asset only after DB update succeeds', async () => {
    const oldId = `dheera/products/${randomUUID()}`;
    const newId = `dheera/products/${randomUUID()}`;
    const calls: string[] = [];
    const existingRow = {
      id: 'p1',
      name: 'Silk Blouse',
      slug: 'silk-blouse',
      description: 'Desc',
      category: 'Blouses',
      imageUrl: `https://res.cloudinary.com/demo/image/upload/v1/${oldId}.png`,
      imagePublicId: oldId,
      imageFilename: null,
      price: null,
      displayOrder: 1,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const prisma = {
      product: {
        findUnique: async () => existingRow,
        update: async ({ data }: { data: Record<string, unknown> }) => {
          calls.push('db_update');
          return { ...existingRow, ...data };
        },
      },
    } as any;
    const uploads = {
      safeCleanupCloudinaryAsset: async (id: string) => {
        calls.push(`cleanup:${id}`);
      },
      deferCleanup: () => undefined,
    } as any;
    const products = new ProductsService(prisma, uploads);

    await products.update('p1', {
      imageUrl: `https://res.cloudinary.com/demo/image/upload/v1/${newId}.webp`,
      imagePublicId: newId,
    });

    assert.deepEqual(calls, ['db_update', `cleanup:${oldId}`]);
  });

  it('preserves existing image and cleans up only pending image when DB update fails', async () => {
    const oldId = `dheera/services/${randomUUID()}`;
    const pendingId = `dheera/services/${randomUUID()}`;
    const cleaned: string[] = [];
    const existingRow = {
      id: 's1',
      name: 'Bridal Stitching',
      slug: 'bridal-stitching',
      description: 'Desc',
      category: 'Stitching',
      imageUrl: `https://res.cloudinary.com/demo/image/upload/v1/${oldId}.jpg`,
      imagePublicId: oldId,
      imageFilename: null,
      price: null,
      displayOrder: 1,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const prisma = {
      service: {
        findUnique: async () => existingRow,
        update: async () => {
          throw new Error('DB conflict');
        },
      },
    } as any;
    const uploads = {
      safeCleanupCloudinaryAsset: async (id: string) => {
        cleaned.push(id);
      },
      deferCleanup: () => undefined,
    } as any;
    const services = new ServicesService(prisma, uploads);

    await assert.rejects(() =>
      services.update('s1', {
        imageUrl: `https://res.cloudinary.com/demo/image/upload/v1/${pendingId}.png`,
        imagePublicId: pendingId,
      }),
    );

    assert.deepEqual(cleaned, [pendingId]);
  });

  it('deletes Cloudinary asset after deleting a record', async () => {
    const assetId = `dheera/products/${randomUUID()}`;
    const events: string[] = [];
    const existingRow = {
      id: 'p1',
      imageUrl: `https://res.cloudinary.com/demo/image/upload/v1/${assetId}.png`,
      imagePublicId: assetId,
    };

    const prisma = {
      product: {
        findUnique: async () => existingRow,
        delete: async () => {
          events.push('db_delete');
          return existingRow;
        },
      },
    } as any;
    const uploads = {
      safeCleanupCloudinaryAsset: async (id: string) => {
        events.push(`cleanup:${id}`);
      },
      deferCleanup: () => undefined,
    } as any;
    const products = new ProductsService(prisma, uploads);

    await products.remove('p1');
    assert.deepEqual(events, ['db_delete', `cleanup:${assetId}`]);
  });
});

describe('UploadsController HTTP auth, CSRF & Cloudinary integration (mocked)', () => {
  let app: NestExpressApplication;
  const mockPublicId = `dheera/products/${randomUUID()}`;
  const deletedIds: string[] = [];
  let uploadsEnabled = true;

  before(async () => {
    const mockAuthService = {
      isProduction: false,
      validateSession: async (token: string) =>
        token === 'valid-session'
          ? {
              admin: {
                id: 'admin-1',
                username: 'admin',
                email: 'admin@example.com',
                createdAt: new Date(),
                updatedAt: new Date(),
              },
              sessionId: 'sess-1',
              csrfHash:
                '2f1f41c8622b1e1650f685f4b7e2f8f5c79e0c6b532f1e140c7026a9b68c6438',
            }
          : null,
    };
    const mockCloudinary = {
      isConfigured: () => uploadsEnabled,
      uploadImage: async ({ folder, publicId, format }: any) => ({
        imageUrl: `https://res.cloudinary.com/demo/image/upload/v1/dheera/${folder}/${publicId}.${format}`,
        imagePublicId: `dheera/${folder}/${publicId}`,
      }),
      deleteImage: async (publicId: string) => {
        deletedIds.push(publicId);
      },
    };
    const mockPrisma = {
      product: { count: async () => 0 },
      service: { count: async () => 0 },
    };

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        AuthModule,
      ],
      controllers: [UploadsController],
      providers: [
        UploadsService,
        { provide: CloudinaryService, useValue: mockCloudinary },
        { provide: PrismaService, useValue: mockPrisma },
      ],
    })
      .overrideProvider(AuthService)
      .useValue(mockAuthService)
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .compile();

    app = moduleRef.createNestApplication<NestExpressApplication>();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
  });

  after(async () => {
    await app.close();
  });

  // sha256('valid-csrf') = 2f1f41c8622b1e1650f685f4b7e2f8f5c79e0c6b532f1e140c7026a9b68c6438
  // Wait: let's compute exact sha256 using AuthService hashToken so it always matches!
  it('blocks unauthorized and missing-CSRF upload/delete requests and serves authenticated Cloudinary uploads', async () => {
    const { hashToken } = await import('../src/auth/auth.service');
    const csrf = 'test-csrf-token';
    // Update the mock csrfHash dynamically via AuthService? Easier: use valid-csrf matching hashToken:
    const authSvc = app.get(AuthService) as any;
    authSvc.validateSession = async (token: string) =>
      token === 'valid-session'
        ? {
            admin: {
              id: 'admin-1',
              username: 'admin',
              email: 'admin@example.com',
              createdAt: new Date(),
              updatedAt: new Date(),
            },
            sessionId: 'sess-1',
            csrfHash: hashToken(csrf),
          }
        : null;

    await request(app.getHttpServer())
      .post('/api/admin/uploads/products')
      .attach('image', PNG, { filename: 'photo.png', contentType: 'image/png' })
      .expect(401);

    const cookie = `${SESSION_COOKIE}=valid-session; ${CSRF_COOKIE}=${csrf}`;

    await request(app.getHttpServer())
      .post('/api/admin/uploads/products')
      .set('Cookie', cookie)
      .attach('image', PNG, { filename: 'photo.png', contentType: 'image/png' })
      .expect(403);

    const uploaded = await request(app.getHttpServer())
      .post('/api/admin/uploads/products')
      .set('Cookie', cookie)
      .set(CSRF_HEADER, csrf)
      .attach('image', PNG, { filename: 'photo.png', contentType: 'image/png' })
      .expect(201);

    assert.match(
      uploaded.body.imageUrl,
      /^https:\/\/res\.cloudinary\.com\/demo\/image\/upload\/v1\/dheera\/products\/[0-9a-f-]{36}\.png$/,
    );
    assert.match(
      uploaded.body.imagePublicId,
      /^dheera\/products\/[0-9a-f-]{36}$/,
    );

    const status = await request(app.getHttpServer())
      .get('/api/admin/uploads/status')
      .set('Cookie', cookie)
      .expect(200);
    assert.deepEqual(status.body, { enabled: true });

    await request(app.getHttpServer())
      .delete('/api/admin/uploads/products')
      .set('Cookie', cookie)
      .set(CSRF_HEADER, csrf)
      .send({ imagePublicId: mockPublicId })
      .expect(200);
    assert.deepEqual(deletedIds, [mockPublicId]);

    uploadsEnabled = false;
    const disabledStatus = await request(app.getHttpServer())
      .get('/api/admin/uploads/status')
      .set('Cookie', cookie)
      .expect(200);
    assert.deepEqual(disabledStatus.body, { enabled: false });

    await request(app.getHttpServer())
      .post('/api/admin/uploads/products')
      .set('Cookie', cookie)
      .set(CSRF_HEADER, csrf)
      .attach('image', PNG, { filename: 'photo.png', contentType: 'image/png' })
      .expect(503);
  });
});

describe('CSP headers allow Cloudinary images', () => {
  it('allows https://res.cloudinary.com in public and admin img-src directives', async () => {
    const app = express();
    app.use(securityHeaders(true));
    app.get('/', (_req, res) => res.send('ok'));
    app.get('/admin/login', (_req, res) => res.send('ok'));

    const pub = await request(app).get('/').expect(200);
    assert.match(
      pub.headers['content-security-policy'],
      /img-src 'self' data: https:\/\/res\.cloudinary\.com/,
    );

    const adm = await request(app).get('/admin/login').expect(200);
    assert.match(
      adm.headers['content-security-policy'],
      /img-src 'self' data: blob: https:\/\/res\.cloudinary\.com/,
    );
  });
});
