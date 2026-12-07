import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import { securityHeaders } from '../src/common/security-headers';
import { PrismaService } from '../src/prisma/prisma.service';
import { ProductPagesController } from '../src/products/product-pages.controller';
import { ProductsController } from '../src/products/products.controller';
import {
  ProductsService,
  PublicProductDetailDto,
  PublicProductDto,
} from '../src/products/products.service';
import { UploadsService } from '../src/uploads/uploads.service';

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';
const UUID_3 = '33333333-3333-4333-8333-333333333333';
const UUID_4 = '44444444-4444-4444-8444-444444444444';

const IMG_1 = `https://res.cloudinary.com/dheera-cloud/image/upload/v1700000001/dheera/products/${UUID_1}.webp`;
const IMG_2 = `https://res.cloudinary.com/dheera-cloud/image/upload/v1700000002/dheera/products/${UUID_2}.jpg`;
const IMG_3 = `https://res.cloudinary.com/dheera-cloud/image/upload/v1700000003/dheera/products/${UUID_3}.png`;
const IMG_4 = `https://res.cloudinary.com/dheera-cloud/image/upload/v1700000004/dheera/products/${UUID_4}.webp`;

function makeRelatedCandidate(
  id: string,
  name: string,
  slug: string,
  category: string,
  displayOrder: number,
  isActive = true,
) {
  return {
    id,
    name,
    slug,
    description: `${name} handcrafted description`,
    category,
    imageUrl: IMG_3,
    imagePublicId: `dheera/products/${UUID_3}`,
    imageFilename: null,
    price: 2900,
    displayOrder,
    isActive,
    createdAt: new Date('2026-02-01T00:00:00.000Z'),
    updatedAt: new Date('2026-02-01T00:00:00.000Z'),
    images: [
      {
        id: `${id}-img`,
        productId: id,
        imageUrl: IMG_3,
        imagePublicId: `dheera/products/${UUID_3}`,
        imageFilename: null,
        sortOrder: 0,
        isPrimary: true,
      },
    ],
  };
}

const RELATED_ITEMS: PublicProductDto[] = [
  {
    id: 'rel-1',
    name: 'Zardosi Bridal Blouse',
    slug: 'zardosi-bridal-blouse',
    description: 'Rich zardosi bridal embroidery on silk.',
    category: 'Bridal Blouses',
    imageUrl: IMG_3,
    price: 5400,
    displayOrder: 1,
    isActive: true,
    createdAt: new Date('2026-02-01T00:00:00.000Z'),
    updatedAt: new Date('2026-02-01T00:00:00.000Z'),
    images: [{ id: 'ri-1', imageUrl: IMG_3, sortOrder: 0, isPrimary: true }],
  },
];

const PRODUCT_SINGLE: PublicProductDetailDto = {
  id: 'prod-1',
  name: 'Peacock Silk Aari Blouse',
  slug: 'peacock-silk-aari-blouse',
  description: 'Handcrafted peacock motif aari embroidery.\nTailored on pure Kanchipuram silk.',
  category: 'Bridal Blouses',
  imageUrl: IMG_1,
  price: 6800,
  displayOrder: 1,
  isActive: true,
  createdAt: new Date('2026-02-01T00:00:00.000Z'),
  updatedAt: new Date('2026-02-02T00:00:00.000Z'),
  images: [{ id: 'img-1', imageUrl: IMG_1, sortOrder: 0, isPrimary: true }],
  relatedProducts: RELATED_ITEMS,
  relatedTotal: 6,
};

const PRODUCT_MULTI: PublicProductDetailDto = {
  id: 'prod-2',
  name: 'Lotus & Gold "Zardosi" Bridal <Set>',
  slug: 'lotus-gold-zardosi-bridal-set',
  description: 'Intricate lotus border with <script>alert("xss")</script> & gold beadwork.',
  category: 'Custom & Festive',
  imageUrl: IMG_2,
  price: null,
  displayOrder: 2,
  isActive: true,
  createdAt: new Date('2026-02-03T00:00:00.000Z'),
  updatedAt: new Date('2026-02-04T00:00:00.000Z'),
  images: [
    { id: 'm-1', imageUrl: IMG_1, sortOrder: 0, isPrimary: false },
    { id: 'm-2', imageUrl: IMG_2, sortOrder: 1, isPrimary: true },
    { id: 'm-3', imageUrl: IMG_3, sortOrder: 2, isPrimary: false },
  ],
  relatedProducts: [],
  relatedTotal: 0,
};

const PRODUCT_UNSAFE_IMAGE: PublicProductDetailDto = {
  ...PRODUCT_SINGLE,
  id: 'prod-3',
  name: 'Legacy Fallback Design',
  slug: 'legacy-fallback-design',
  imageUrl: 'https://evil.example.com/tracker.png',
  images: [
    {
      id: 'bad-1',
      imageUrl: 'https://evil.example.com/tracker.png',
      sortOrder: 0,
      isPrimary: true,
    },
  ],
  relatedProducts: [],
  relatedTotal: 0,
};

describe('Public product DTO stripping & Related Products logic (unit)', () => {
  it('omits imagePublicId and imageFilename from listPublic and findBySlug responses', async () => {
    const dbRow = {
      id: 'prod-db-1',
      name: 'Silk Blouse',
      slug: 'silk-blouse',
      description: 'Handworked blouse',
      category: 'Blouses',
      imageUrl: IMG_1,
      imagePublicId: `dheera/products/${UUID_1}`,
      imageFilename: 'internal-filename.jpg',
      price: 2500,
      displayOrder: 1,
      isActive: true,
      createdAt: new Date('2026-02-01T00:00:00.000Z'),
      updatedAt: new Date('2026-02-01T00:00:00.000Z'),
      images: [
        {
          id: 'pi-1',
          imageUrl: IMG_1,
          imagePublicId: `dheera/products/${UUID_1}`,
          imageFilename: null,
          sortOrder: 0,
          isPrimary: true,
        },
        {
          id: 'pi-2',
          imageUrl: IMG_2,
          imagePublicId: `dheera/products/${UUID_2}`,
          imageFilename: null,
          sortOrder: 1,
          isPrimary: false,
        },
      ],
    };

    const fakePrisma = {
      $transaction: async <T>(ops: Array<Promise<T>>) => Promise.all(ops),
      product: {
        findMany: async (args?: { where?: { id?: unknown } }) =>
          args?.where && 'id' in args.where ? [] : [dbRow],
        count: async () => 1,
        findFirst: async () => dbRow,
      },
    } as unknown as PrismaService;

    const service = new ProductsService(fakePrisma, {} as UploadsService);
    const list = await service.listPublic({ page: 1, pageSize: 10 });
    assert.equal(list.items.length, 1);
    assert.equal('imagePublicId' in list.items[0], false);
    assert.equal('imageFilename' in list.items[0], false);
    assert.equal(list.items[0].images?.length, 2);
    assert.equal('imagePublicId' in (list.items[0].images?.[0] ?? {}), false);

    const detail = await service.findBySlug('silk-blouse');
    assert.equal('imagePublicId' in detail, false);
    assert.equal('imageFilename' in detail, false);
    assert.equal(detail.images.length, 2);
    assert.equal(detail.images[0].isPrimary, true);
    assert.equal('imagePublicId' in detail.images[0], false);
  });

  it('ranks related products by shared categories, excludes self/inactive, deduplicates, and caps at 4', async () => {
    const source = makeRelatedCandidate('p-main', 'Royal Bridal Set', 'royal-bridal', 'Bridal, Silk', 1);
    const inactive = makeRelatedCandidate('p-hidden', 'Hidden Match', 'hidden', 'Bridal, Silk', 0, false);
    const singleCat = makeRelatedCandidate('p-single', 'Basic Bridal', 'basic-bridal', 'Bridal', 1);
    const twoCats = makeRelatedCandidate('p-two', 'Silk Bridal Mirror', 'silk-bridal-mirror', 'Bridal, Silk', 5);
    const extra1 = makeRelatedCandidate('p-e1', 'Silk Scarf A', 'silk-a', 'Silk', 2);
    const extra2 = makeRelatedCandidate('p-e2', 'Silk Scarf B', 'silk-b', 'Silk', 3);
    const extra3 = makeRelatedCandidate('p-e3', 'Silk Scarf C', 'silk-c', 'Silk', 4);
    const unrelated = makeRelatedCandidate('p-other', 'Cotton Kurti', 'cotton-kurti', 'Casual', 0);

    const fakePrisma = {
      product: {
        findFirst: async () => source,
        findMany: async () => [
          source, // should be excluded even if returned
          inactive,
          singleCat,
          twoCats,
          twoCats, // duplicate row should be deduplicated
          extra1,
          extra2,
          extra3,
          unrelated,
        ],
      },
    } as unknown as PrismaService;

    const service = new ProductsService(fakePrisma, {} as UploadsService);
    const detail = await service.findBySlug('royal-bridal');

    assert.equal(detail.relatedTotal, 5);
    assert.equal(detail.relatedProducts.length, 4);
    assert.equal(detail.relatedProducts[0].id, 'p-two');
    assert.deepEqual(
      detail.relatedProducts.map((p) => p.id),
      ['p-two', 'p-single', 'p-e1', 'p-e2'],
    );
  });
});

describe('Product multi-image lifecycle & Cloudinary cleanup (unit)', () => {
  it('saves ordered images with selected primary, deduplicates, cleans up removed/replaced assets on save and delete, and protects secondary uploads', async () => {
    const cleaned: string[] = [];
    const pub1 = `dheera/products/${UUID_1}`;
    const pub2 = `dheera/products/${UUID_2}`;
    const pub3 = `dheera/products/${UUID_3}`;
    const pub4 = `dheera/products/${UUID_4}`;

    let storedRow: {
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
      images: Array<{
        id: string;
        productId: string;
        imageUrl: string;
        imagePublicId: string | null;
        imageFilename: string | null;
        sortOrder: number;
        isPrimary: boolean;
      }>;
    } = {
      id: 'prod-multi',
      name: 'Multi Image Blouse',
      slug: 'multi-image-blouse',
      description: 'Desc',
      category: 'Blouses',
      imageUrl: IMG_2,
      imagePublicId: pub2,
      imageFilename: null,
      price: null,
      displayOrder: 1,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      images: [
        { id: 'i1', productId: 'prod-multi', imageUrl: IMG_1, imagePublicId: pub1, imageFilename: null, sortOrder: 0, isPrimary: false },
        { id: 'i2', productId: 'prod-multi', imageUrl: IMG_2, imagePublicId: pub2, imageFilename: null, sortOrder: 1, isPrimary: true },
        { id: 'i3', productId: 'prod-multi', imageUrl: IMG_3, imagePublicId: pub3, imageFilename: null, sortOrder: 2, isPrimary: false },
      ],
    };

    let isDeleted = false;
    const fakePrisma = {
      productImage: {
        count: async ({ where }: { where: { imagePublicId: string } }) =>
          isDeleted
            ? 0
            : storedRow.images.filter((img) => img.imagePublicId === where.imagePublicId).length,
        deleteMany: async () => ({ count: storedRow.images.length }),
        createMany: async ({ data }: { data: Array<{ imageUrl: string; imagePublicId: string | null; imageFilename: string | null; sortOrder: number; isPrimary: boolean }> }) => {
          storedRow.images = data.map((d, idx) => ({
            id: `new-${idx}`,
            productId: 'prod-multi',
            ...d,
          }));
          return { count: data.length };
        },
        findMany: async () => [],
      },
      product: {
        count: async () => 0,
        findUnique: async () => (isDeleted ? null : storedRow),
        create: async () => storedRow,
        update: async ({ data }: { data: Record<string, unknown> }) => {
          storedRow = { ...storedRow, ...(data as typeof storedRow) };
          return storedRow;
        },
        delete: async () => {
          isDeleted = true;
          storedRow.images = [];
          return storedRow;
        },
      },
      service: {
        count: async () => 0,
      },
      $transaction: async <T>(fnOrOps: ((tx: unknown) => Promise<T>) | Array<Promise<T>>) =>
        typeof fnOrOps === 'function' ? fnOrOps(fakePrisma) : Promise.all(fnOrOps),
    } as unknown as PrismaService;

    const fakeCloudinary = {
      isConfigured: () => true,
      deleteImage: async (id: string) => {
        cleaned.push(id);
      },
    } as any;

    const uploads = new UploadsService(fakePrisma, fakeCloudinary);
    const service = new ProductsService(fakePrisma, uploads);

    // Secondary gallery image still referenced in product_images must refuse deletion.
    await assert.rejects(() => uploads.deleteUploadedAsset('products', pub3), ConflictException);

    // Update: reorder (IMG_4 replaces IMG_1, set IMG_3 as primary, drop IMG_2).
    const updated = await service.update('prod-multi', {
      images: [
        { imageUrl: IMG_3, imagePublicId: pub3, isPrimary: true },
        { imageUrl: IMG_4, imagePublicId: pub4, isPrimary: false },
        { imageUrl: IMG_4, imagePublicId: pub4, isPrimary: false }, // duplicate stripped
      ],
    });

    assert.equal(updated.imageUrl, IMG_3);
    assert.equal(updated.images?.length, 2);
    assert.equal(updated.images?.[0].isPrimary, true);
    assert.equal(updated.images?.[1].imageUrl, IMG_4);
    assert.deepEqual(cleaned.sort(), [pub1, pub2].sort());

    // Delete remaining product cleans up all remaining images (pub3 and pub4).
    cleaned.length = 0;
    await service.remove('prod-multi');
    assert.deepEqual(cleaned.sort(), [pub3, pub4].sort());
  });
});

describe('Server-rendered product pages, gallery & Open Graph metadata', () => {
  let app: NestExpressApplication;

  const bySlugMap = new Map<string, PublicProductDetailDto>([
    [PRODUCT_SINGLE.slug, PRODUCT_SINGLE],
    [PRODUCT_MULTI.slug, PRODUCT_MULTI],
    [PRODUCT_UNSAFE_IMAGE.slug, PRODUCT_UNSAFE_IMAGE],
  ]);

  before(async () => {
    const mockProductsService = {
      listPublic: async () => ({
        items: [PRODUCT_SINGLE, PRODUCT_MULTI],
        total: 2,
        page: 1,
        pageSize: 50,
        totalPages: 1,
      }),
      findBySlug: async (slug: string) => {
        const match = bySlugMap.get(slug);
        if (!match) {
          throw new NotFoundException('Product not found');
        }
        return match;
      },
    };

    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true })],
      controllers: [ProductPagesController, ProductsController],
      providers: [
        { provide: ProductsService, useValue: mockProductsService },
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) =>
              key === 'APP_BASE_URL' ? 'https://dheera.digimaraa.in/' : undefined,
          },
        },
        { provide: ThrottlerGuard, useValue: { canActivate: () => true } },
      ],
    })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication<NestExpressApplication>();
    app.use(securityHeaders(true));
    await app.init();
  });

  after(async () => {
    await app.close();
  });

  it('redirects /products to /#collections', async () => {
    const res = await request(app.getHttpServer()).get('/products').expect(302);
    assert.equal(res.headers.location, '/#collections');
  });

  it('renders single-image product without thumbnails/arrows and shows Related Products + View More', async () => {
    const res = await request(app.getHttpServer())
      .get('/products/peacock-silk-aari-blouse')
      .expect(200);

    assert.match(res.headers['content-type'], /text\/html/);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.ok(res.headers['content-security-policy'].includes("default-src 'self'"));
    assert.ok(res.text.includes(`<meta property="og:image" content="${IMG_1}">`));
    assert.ok(res.text.includes(`w_1080/v1700000001/dheera/products/${UUID_1}.webp`));
    assert.equal(res.text.includes('product-gallery-thumbs'), false);
    assert.equal(res.text.includes('productGalleryPrev'), false);

    assert.ok(res.text.includes('Related Products'));
    assert.ok(res.text.includes('Explore more products you might like.'));
    assert.ok(res.text.includes('Zardosi Bridal Blouse'));
    assert.ok(res.text.includes('/products/zardosi-bridal-blouse'));
    assert.ok(res.text.includes('id="relatedViewMoreLink"'));
    assert.ok(res.text.includes('/?category=Bridal%20Blouses#collections'));
  });

  it('renders multi-image gallery keeping primary OG image and hiding empty Related Products gracefully', async () => {
    const res = await request(app.getHttpServer())
      .get('/products/lotus-gold-zardosi-bridal-set/')
      .expect(200);

    // Primary image in PRODUCT_MULTI is IMG_2 (index 1), NOT index 0 (IMG_1).
    assert.ok(res.text.includes(`<meta property="og:image" content="${IMG_2}">`));
    assert.ok(res.text.includes(`<meta name="twitter:image" content="${IMG_2}">`));
    assert.ok(res.text.includes('data-initial-index="1"'));
    assert.ok(res.text.includes('product-gallery-thumbs'));
    assert.ok(res.text.includes('productGalleryPrev'));
    assert.ok(res.text.includes('productGalleryNext'));
    assert.ok(res.text.includes('2 / 3'));

    // XSS protection
    assert.equal(res.text.includes('<script>alert("xss")</script>'), false);
    assert.ok(res.text.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'));

    // Empty related products section stays hidden gracefully
    assert.ok(res.text.includes('id="relatedProductsSection" aria-labelledby="relatedProductsHeading" hidden'));
  });

  it('falls back to the branded OG image if product imageUrl is not a trusted source', async () => {
    const res = await request(app.getHttpServer())
      .get('/products/legacy-fallback-design')
      .expect(200);

    assert.ok(
      res.text.includes(
        '<meta property="og:image" content="https://dheera.digimaraa.in/assets/logo/og-image.jpg">',
      ),
    );
    assert.equal(res.text.includes('evil.example.com'), false);
  });

  it('returns HTTP 404 with a branded not-found page for missing products', async () => {
    const res = await request(app.getHttpServer())
      .get('/products/non-existent-slug')
      .expect(404);

    assert.match(res.headers['content-type'], /text\/html/);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.ok(res.text.includes('<title>Product Not Found | Dheera Creatives</title>'));
    assert.ok(res.text.includes('<meta name="robots" content="noindex, nofollow">'));
    assert.ok(res.text.includes('Creation Not Found'));
    assert.equal(res.text.includes('/product-detail.js'), false);
  });

  it('switches thumbnails, navigates via arrows and keyboard, and hydrates related product WhatsApp links in DOM', async () => {
    const adminReq = createRequire(join(process.cwd(), 'admin', 'package.json'));
    const { JSDOM } = adminReq('jsdom');
    const coreScript = readFileSync(join(process.cwd(), 'public', 'catalog-core.js'), 'utf8');
    const detailScript = readFileSync(join(process.cwd(), 'public', 'product-detail.js'), 'utf8');

    const resMulti = await request(app.getHttpServer())
      .get('/products/lotus-gold-zardosi-bridal-set')
      .expect(200);

    const dom = new JSDOM(resMulti.text, {
      url: 'https://dheera.digimaraa.in/products/lotus-gold-zardosi-bridal-set',
      runScripts: 'outside-only',
    });
    const { window } = dom;
    window.siteConfig = {
      client: { whatsapp: '+91 72002 51560', instagramUrl: 'https://instagram.com/dheera' },
      website: { url: 'https://dheera.digimaraa.in' },
    };
    window.fetch = async () => ({ ok: false, json: async () => null });
    window.eval(coreScript);
    window.eval(detailScript);

    const doc = window.document;
    const mainImg = () => doc.getElementById('productDetailImage');
    const counter = () => doc.getElementById('productGalleryCounter').textContent;
    const thumbs = () => Array.from(doc.querySelectorAll('.product-gallery-thumb')) as any[];

    assert.equal(counter(), '2 / 3');
    assert.ok(thumbs()[1].classList.contains('is-active'));

    // Click thumbnail 1 (index 0)
    thumbs()[0].click();
    assert.equal(counter(), '1 / 3');
    assert.ok(thumbs()[0].classList.contains('is-active'));
    assert.equal(thumbs()[0].getAttribute('aria-selected'), 'true');
    assert.ok(mainImg().getAttribute('src').includes(UUID_1));

    // Click Next arrow twice -> wraps/advances to index 2
    doc.getElementById('productGalleryNext').click();
    assert.equal(counter(), '2 / 3');
    doc.getElementById('productGalleryNext').click();
    assert.equal(counter(), '3 / 3');
    assert.ok(mainImg().getAttribute('src').includes(UUID_3));

    // Keyboard ArrowLeft wraps back to index 1
    doc.getElementById('productGallery').dispatchEvent(
      new window.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
    );
    assert.equal(counter(), '2 / 3');
    assert.ok(mainImg().getAttribute('src').includes(UUID_2));

    // Related products WhatsApp link hydration on peacock-silk-aari-blouse
    const resSingle = await request(app.getHttpServer())
      .get('/products/peacock-silk-aari-blouse')
      .expect(200);
    const singleDom = new JSDOM(resSingle.text, {
      url: 'https://dheera.digimaraa.in/products/peacock-silk-aari-blouse',
      runScripts: 'outside-only',
    });
    singleDom.window.siteConfig = {
      client: { whatsapp: '+91 72002 51560' },
      website: { url: 'https://dheera.digimaraa.in' },
    };
    singleDom.window.fetch = async () => ({ ok: false, json: async () => null });
    singleDom.window.eval(coreScript);
    singleDom.window.eval(detailScript);

    const relWaHref = singleDom.window.document
      .querySelector('.related-whatsapp-link')
      .getAttribute('href');
    assert.ok(relWaHref.startsWith('https://wa.me/917200251560?text='));
    const decodedRel = decodeURIComponent(relWaHref.split('text=')[1]);
    assert.ok(decodedRel.includes('Zardosi Bridal Blouse'));
    assert.ok(decodedRel.includes('https://dheera.digimaraa.in/products/zardosi-bridal-blouse'));
    assert.equal(decodedRel.includes('res.cloudinary.com'), false);

    dom.window.close();
    singleDom.window.close();
  });
});
