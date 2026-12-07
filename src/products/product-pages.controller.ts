import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Response } from 'express';
import { PublicCatalogItemDto } from '../common/catalog-item.dto';
import { CLOUDINARY_IMAGE_URL, LOCAL_IMAGE_URL } from '../common/image-url';
import {
  ProductsService,
  PublicProductDetailDto,
  parseCategories,
} from './products.service';

const DEFAULT_SITE_ORIGIN = 'https://dheera.digimaraa.in';
const DEFAULT_DESCRIPTION =
  'Handcrafted Aari embroidery and custom stitching by Dheera Creatives.';
const CLOUDINARY_SPLIT =
  /^(https:\/\/res\.cloudinary\.com\/[a-z0-9_-]+\/image\/upload\/)(.+)$/i;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function summarizeDescription(description: string, maxLength = 160): string {
  const collapsed = description.replace(/\s+/g, ' ').trim();
  if (!collapsed) return DEFAULT_DESCRIPTION;
  return collapsed.length > maxLength
    ? `${collapsed.slice(0, maxLength - 3)}...`
    : collapsed;
}

function formatInrPrice(price: number | null): string {
  if (price === null || !Number.isFinite(price) || price < 0) return '';
  return `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(price)}`;
}

function validateSafeProductImage(imageUrl: string): string | null {
  const trimmed = imageUrl.trim();
  if (!trimmed || trimmed.length > 2048 || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    return null;
  }
  if (CLOUDINARY_IMAGE_URL.test(trimmed) || LOCAL_IMAGE_URL.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function responsiveCloudinaryAttrs(
  imageUrl: string,
  sizes = '(max-width: 900px) 100vw, 560px',
): {
  src: string;
  srcset?: string;
  sizes?: string;
} {
  const match = CLOUDINARY_SPLIT.exec(imageUrl);
  if (!match) return { src: imageUrl };
  const [, prefix, suffix] = match;
  const widths = [480, 760, 1080];
  return {
    src: `${prefix}f_auto,q_auto,c_limit,w_1080/${suffix}`,
    srcset: widths
      .map((w) => `${prefix}f_auto,q_auto,c_limit,w_${w}/${suffix} ${w}w`)
      .join(', '),
    sizes,
  };
}

function cloudinaryThumbnailUrl(imageUrl: string): string {
  const match = CLOUDINARY_SPLIT.exec(imageUrl);
  if (!match) return imageUrl;
  const [, prefix, suffix] = match;
  return `${prefix}f_auto,q_auto,c_fill,g_auto,w_240,h_180/${suffix}`;
}

function renderLayout(options: {
  title: string;
  headMeta: string;
  bodyContent: string;
  includeDetailScript?: boolean;
}): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(options.title)}</title>
    <meta name="author" content="Dheera Creatives">
    <meta name="theme-color" content="#01200f">
${options.headMeta}
    <link rel="icon" href="/assets/icons/favicon.ico" sizes="any">
    <link rel="icon" type="image/png" sizes="32x32" href="/assets/icons/favicon-32.png">
    <link rel="icon" type="image/png" sizes="16x16" href="/assets/icons/favicon-16.png">
    <link rel="apple-touch-icon" sizes="180x180" href="/assets/icons/apple-touch-icon.png">
    <link rel="manifest" href="/manifest.json">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600;700&family=DM+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/styles.css">
    <script src="/catalog-core.js" defer></script>
    <script src="/config.js" defer></script>
    <script src="/script.js" defer></script>
${options.includeDetailScript ? '    <script src="/product-detail.js" defer></script>\n' : ''}</head>
<body>
    <a class="skip-link" href="#main">Skip to main content</a>
    <header class="header scrolled" id="header">
        <nav class="nav container" aria-label="Primary">
            <div class="nav-logo">
                <a href="/" class="nav-logo-link" aria-label="Dheera Creatives — home">
                    <span class="logo-plate logo-plate-header">
                        <img id="headerLogo"
                             src="/assets/logo/primary-horizontal.jpg"
                             alt=""
                             width="1000" height="530"
                             decoding="async">
                    </span>
                </a>
            </div>

            <button class="nav-toggle" id="navToggle" type="button" aria-label="Toggle navigation menu" aria-expanded="false" aria-controls="navMenu">
                <span class="hamburger"></span>
                <span class="hamburger"></span>
                <span class="hamburger"></span>
            </button>

            <ul class="nav-menu" id="navMenu">
                <li class="nav-item"><a href="/#home" class="nav-link">Home</a></li>
                <li class="nav-item"><a href="/#collections" class="nav-link active">Collections</a></li>
                <li class="nav-item"><a href="/#gallery" class="nav-link">Gallery</a></li>
                <li class="nav-item"><a href="/#about" class="nav-link">Our Craft</a></li>
                <li class="nav-item"><a href="/#process" class="nav-link">Process</a></li>
                <li class="nav-item"><a href="/#faq" class="nav-link">FAQs</a></li>
                <li class="nav-item"><a href="/#contact" class="nav-link">Contact</a></li>
                <li class="nav-item nav-item-cta"><a href="/#contact" class="nav-cta-button">Custom Order</a></li>
            </ul>
        </nav>
    </header>

    <main id="main" class="product-page-main">
${options.bodyContent}
    </main>

    <footer class="footer" id="siteFooter"></footer>
</body>
</html>`;
}

function buildGalleryImages(product: PublicProductDetailDto): Array<{
  id: string;
  imageUrl: string;
  isPrimary: boolean;
}> {
  const raw = Array.isArray(product.images) && product.images.length > 0
    ? product.images
    : product.imageUrl
      ? [{ id: product.id, imageUrl: product.imageUrl, sortOrder: 0, isPrimary: true }]
      : [];

  const seen = new Set<string>();
  const valid: Array<{ id: string; imageUrl: string; isPrimary: boolean }> = [];

  for (const item of raw) {
    const safeUrl = validateSafeProductImage(item.imageUrl);
    if (!safeUrl || seen.has(safeUrl)) continue;
    seen.add(safeUrl);
    valid.push({
      id: item.id,
      imageUrl: safeUrl,
      isPrimary: Boolean(item.isPrimary),
    });
  }

  return valid;
}

function renderRelatedProductCard(item: PublicCatalogItemDto): string {
  const detailPath = `/products/${encodeURIComponent(item.slug)}`;
  const safeImage = validateSafeProductImage(item.imageUrl);
  const priceText = formatInrPrice(item.price);
  const shortDesc = summarizeDescription(item.description, 110);

  let mediaHtml = '<div class="collection-image-wrapper is-placeholder"></div>';
  if (safeImage) {
    const attrs = responsiveCloudinaryAttrs(
      safeImage,
      '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 300px',
    );
    const srcsetAttr = attrs.srcset
      ? ` srcset="${escapeHtml(attrs.srcset)}" sizes="${escapeHtml(attrs.sizes ?? '')}"`
      : '';
    mediaHtml = `<div class="collection-image-wrapper">
                        <a class="collection-image-link" href="${escapeHtml(detailPath)}" aria-label="View ${escapeHtml(item.name)}">
                            <img class="collection-image" src="${escapeHtml(attrs.src)}"${srcsetAttr} alt="${escapeHtml(
                              item.category ? `${item.name} — ${item.category}` : item.name,
                            )}" width="720" height="540" loading="lazy" decoding="async">
                        </a>
                    </div>`;
  }

  return `<article class="collection-card related-product-card" data-catalog-id="${escapeHtml(item.id)}">
                    ${mediaHtml}
                    <div class="collection-content">
                        <h3 class="collection-title">
                            <a class="collection-title-link" href="${escapeHtml(detailPath)}">${escapeHtml(item.name)}</a>
                        </h3>
                        <p class="collection-desc">${escapeHtml(shortDesc)}</p>
                        ${priceText ? `<p class="collection-price">${escapeHtml(priceText)}</p>` : ''}
                        <div class="collection-actions">
                            <a class="collection-link collection-view-link" href="${escapeHtml(detailPath)}">View Product</a>
                            <a class="collection-link related-whatsapp-link" href="${escapeHtml(detailPath)}" data-product-name="${escapeHtml(item.name)}" data-product-slug="${escapeHtml(item.slug)}" target="_blank" rel="noopener noreferrer">Enquiry via WhatsApp</a>
                        </div>
                    </div>
                </article>`;
}

@Controller('products')
@UseGuards(ThrottlerGuard)
export class ProductPagesController {
  private readonly siteOrigin: string;

  constructor(
    private readonly products: ProductsService,
    config: ConfigService,
  ) {
    const configured = String(config.get('PUBLIC_SITE_URL') ?? DEFAULT_SITE_ORIGIN)
      .trim()
      .replace(/\/+$/, '');
    this.siteOrigin = configured || DEFAULT_SITE_ORIGIN;
  }

  @Get()
  index(@Res() response: Response): void {
    response.redirect(302, '/#collections');
  }

  @Get(':slug')
  async detail(
    @Param('slug') rawSlug: string,
    @Res() response: Response,
  ): Promise<void> {
    const slug = rawSlug.trim();
    let product: PublicProductDetailDto | null = null;

    if (slug) {
      try {
        product = await this.products.findBySlug(slug);
      } catch (error) {
        if (!(error instanceof NotFoundException)) {
          throw error;
        }
      }
    }

    if (!product) {
      response
        .status(404)
        .type('text/html; charset=utf-8')
        .send(this.renderNotFoundHtml());
      return;
    }

    response
      .status(200)
      .type('text/html; charset=utf-8')
      .send(this.renderProductHtml(product));
  }

  private renderProductHtml(product: PublicProductDetailDto): string {
    const encodedSlug = encodeURIComponent(product.slug);
    const canonicalUrl = `${this.siteOrigin}/products/${encodedSlug}`;
    const pageTitle = `${product.name} | Dheera Creatives`;
    const metaDescription = summarizeDescription(product.description);
    const galleryImages = buildGalleryImages(product);
    const primaryIdxCandidate = galleryImages.findIndex((img) => img.isPrimary);
    const initialIndex = primaryIdxCandidate >= 0 ? primaryIdxCandidate : 0;
    const primaryImage =
      galleryImages[initialIndex]?.imageUrl ??
      validateSafeProductImage(product.imageUrl);

    const ogImage = primaryImage
      ? primaryImage.startsWith('/')
        ? `${this.siteOrigin}${primaryImage}`
        : primaryImage
      : `${this.siteOrigin}/assets/logo/og-image.jpg`;
    const priceText = formatInrPrice(product.price);

    const headMeta = `    <meta name="description" content="${escapeHtml(metaDescription)}">
    <meta name="robots" content="index, follow">
    <link rel="canonical" href="${escapeHtml(canonicalUrl)}">
    <meta property="og:type" content="product">
    <meta property="og:title" content="${escapeHtml(pageTitle)}">
    <meta property="og:description" content="${escapeHtml(metaDescription)}">
    <meta property="og:image" content="${escapeHtml(ogImage)}">
    <meta property="og:image:alt" content="${escapeHtml(product.name)}">
    <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
    <meta property="og:site_name" content="Dheera Creatives">
    <meta property="og:locale" content="en_IN">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escapeHtml(pageTitle)}">
    <meta name="twitter:description" content="${escapeHtml(metaDescription)}">
    <meta name="twitter:image" content="${escapeHtml(ogImage)}">
    <meta name="twitter:image:alt" content="${escapeHtml(product.name)}">`;

    const imageAlt = product.category
      ? `${product.name} — ${product.category}`
      : product.name;

    let stageMarkup: string;
    if (galleryImages.length > 0) {
      const active = galleryImages[initialIndex];
      const attrs = responsiveCloudinaryAttrs(active.imageUrl);
      const srcsetAttr = attrs.srcset
        ? ` srcset="${escapeHtml(attrs.srcset)}" sizes="${escapeHtml(attrs.sizes ?? '')}"`
        : '';
      const hasMultiple = galleryImages.length > 1;
      const arrowsMarkup = hasMultiple
        ? `
                            <button type="button" class="product-gallery-nav product-gallery-prev" id="productGalleryPrev" aria-label="Previous product image">&#8249;</button>
                            <button type="button" class="product-gallery-nav product-gallery-next" id="productGalleryNext" aria-label="Next product image">&#8250;</button>
                            <span class="product-gallery-counter" id="productGalleryCounter" aria-live="polite">${initialIndex + 1} / ${galleryImages.length}</span>`
        : '';

      const thumbsMarkup = hasMultiple
        ? `
                        <div class="product-gallery-thumbs" id="productGalleryThumbs" role="tablist" aria-label="Product gallery thumbnails">
                            ${galleryImages
                              .map((img, idx) => {
                                const thumbAttrs = responsiveCloudinaryAttrs(img.imageUrl);
                                const thumbSrc = cloudinaryThumbnailUrl(img.imageUrl);
                                const isActive = idx === initialIndex;
                                return `<button type="button" class="product-gallery-thumb${isActive ? ' is-active' : ''}" role="tab" aria-selected="${isActive ? 'true' : 'false'}" aria-label="View image ${idx + 1} of ${galleryImages.length}" data-gallery-index="${idx}" data-full-src="${escapeHtml(thumbAttrs.src)}" data-srcset="${escapeHtml(thumbAttrs.srcset ?? '')}" data-sizes="${escapeHtml(thumbAttrs.sizes ?? '')}">
                                <img src="${escapeHtml(thumbSrc)}" alt="${escapeHtml(product.name)} view ${idx + 1}" width="120" height="90" loading="lazy" decoding="async">
                            </button>`;
                              })
                              .join('\n                            ')}
                        </div>`
        : '';

      stageMarkup = `<div class="product-detail-gallery" id="productGallery" data-initial-index="${initialIndex}" tabindex="0" aria-label="${escapeHtml(product.name)} image gallery">
                        <div class="product-gallery-stage">
                            <div class="product-detail-media" id="productDetailMedia">
                                <img id="productDetailImage" src="${escapeHtml(attrs.src)}"${srcsetAttr} alt="${escapeHtml(imageAlt)}" width="960" height="720" loading="eager" decoding="async">
                                <span class="product-gallery-loading" id="productGalleryLoading" aria-hidden="true"></span>
                            </div>${arrowsMarkup}
                        </div>${thumbsMarkup}
                    </div>`;
    } else {
      stageMarkup = `<div class="product-detail-gallery" id="productGallery">
                        <div class="product-gallery-stage">
                            <div class="product-detail-media is-placeholder" id="productDetailMedia" aria-label="Product image unavailable"></div>
                        </div>
                    </div>`;
    }

    const descriptionParagraphs = product.description
      .split(/\r?\n+/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => `<p>${escapeHtml(line)}</p>`)
      .join('\n');

    const relatedProducts = Array.isArray(product.relatedProducts)
      ? product.relatedProducts
      : [];
    const primaryCategory =
      product.category.split(/[,;|]+/).map((p) => p.trim()).find(Boolean) ??
      product.category;
    const hasMoreRelated =
      (product.relatedTotal ?? relatedProducts.length) > relatedProducts.length;
    const categoryQueryHref = primaryCategory
      ? `/?category=${encodeURIComponent(primaryCategory)}#collections`
      : '/#collections';

    const relatedSectionMarkup =
      relatedProducts.length > 0
        ? `
        <section class="related-products-section section" id="relatedProductsSection" aria-labelledby="relatedProductsHeading">
            <div class="container">
                <div class="related-products-header">
                    <div>
                        <h2 class="section-title" id="relatedProductsHeading">Related Products</h2>
                        <p class="section-subtitle">Explore more products you might like.</p>
                    </div>
                    ${
                      hasMoreRelated
                        ? `<a class="btn btn-outline-btn related-view-more" id="relatedViewMoreLink" href="${escapeHtml(categoryQueryHref)}">View More</a>`
                        : ''
                    }
                </div>
                <div class="related-products-grid" id="relatedProductsGrid">
                    ${relatedProducts.map(renderRelatedProductCard).join('\n                    ')}
                </div>
            </div>
        </section>`
        : `
        <section class="related-products-section section" id="relatedProductsSection" aria-labelledby="relatedProductsHeading" hidden>
            <div class="container">
                <div class="related-products-header">
                    <div>
                        <h2 class="section-title" id="relatedProductsHeading">Related Products</h2>
                        <p class="section-subtitle">Explore more products you might like.</p>
                    </div>
                </div>
                <div class="related-products-grid" id="relatedProductsGrid"></div>
            </div>
        </section>`;

    const bodyContent = `        <section class="product-detail-section section">
            <div class="container">
                <nav class="product-breadcrumb" aria-label="Breadcrumb">
                    <a href="/">Home</a>
                    <span aria-hidden="true">/</span>
                    <a href="/#collections">Collections</a>
                    <span aria-hidden="true">/</span>
                    <span>${escapeHtml(product.name)}</span>
                </nav>

                <article class="product-detail-card" id="productDetailCard" data-product-slug="${escapeHtml(product.slug)}" data-product-name="${escapeHtml(product.name)}" data-product-categories="${escapeHtml(parseCategories(product.category).join(','))}">
                    ${stageMarkup}
                    <div class="product-detail-info">
                        <p class="product-detail-category" id="productDetailCategory">${escapeHtml(product.category)}</p>
                        <h1 class="product-detail-title" id="productDetailTitle">${escapeHtml(product.name)}</h1>
                        ${
                          priceText
                            ? `<p class="product-detail-price" id="productDetailPrice">${escapeHtml(priceText)}</p>`
                            : '<p class="product-detail-price" id="productDetailPrice" hidden></p>'
                        }
                        <div class="product-detail-description" id="productDetailDescription">
                            ${descriptionParagraphs || `<p>${escapeHtml(DEFAULT_DESCRIPTION)}</p>`}
                        </div>
                        <p class="product-detail-note">Handcrafted to order with free shipping across Tamil Nadu.</p>
                        <div class="product-detail-actions">
                            <a id="productWhatsappCta" class="btn btn-primary" href="/#contact" target="_blank" rel="noopener noreferrer">Enquiry via WhatsApp</a>
                            <a class="btn btn-outline-btn" href="/#collections">Back to Collections</a>
                        </div>
                    </div>
                </article>
            </div>
        </section>${relatedSectionMarkup}`;

    return renderLayout({
      title: pageTitle,
      headMeta,
      bodyContent,
      includeDetailScript: true,
    });
  }

  private renderNotFoundHtml(): string {
    const headMeta = `    <meta name="robots" content="noindex, nofollow">
    <meta name="description" content="This product creation could not be found on Dheera Creatives.">`;

    const bodyContent = `        <section class="product-detail-section section">
            <div class="container">
                <div class="product-not-found">
                    <p class="product-detail-category">404</p>
                    <h1 class="product-detail-title">Creation Not Found</h1>
                    <p class="product-detail-note">The product you are looking for is unavailable or has been moved.</p>
                    <div class="product-detail-actions">
                        <a class="btn btn-primary" href="/#collections">Explore Collections</a>
                        <a class="btn btn-outline-btn" href="/">Back to Home</a>
                    </div>
                </div>
            </div>
        </section>`;

    return renderLayout({
      title: 'Product Not Found | Dheera Creatives',
      headMeta,
      bodyContent,
      includeDetailScript: false,
    });
  }
}
