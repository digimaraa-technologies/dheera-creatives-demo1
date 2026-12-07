/* ==========================================================================
   Dheera Creatives — catalogue helpers shared by the public site and tests.
   DOM-free and dependency-free so the data rules can be tested in Node.
   ========================================================================== */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.DheeraCatalogCore = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Only same-origin media (/uploads, /assets) or Cloudinary secure URLs under
  // the dheera folders may reach an <img> tag.
  var IMAGE_PATH_PATTERN = /^\/(uploads|assets)\//;
  var CLOUDINARY_PATH_PATTERN = /^\/[a-z0-9_-]+\/image\/upload\/(?:v\d+\/)?dheera\/(?:products|services)\//i;
  var CLOUDINARY_UPLOAD_SPLIT = /^(https:\/\/res\.cloudinary\.com\/[a-z0-9_-]+\/image\/upload\/)(.+)$/i;
  var MAX_IMAGE_URL_LENGTH = 2048;

  function safeImageUrl(value, origin) {
    if (typeof value !== 'string') return '';

    var raw = value.trim();
    if (!raw || raw.length > MAX_IMAGE_URL_LENGTH) return '';
    if (/[\u0000-\u001f\u007f]/.test(raw)) return '';

    var base;
    var url;
    try {
      base = new URL(origin || 'http://localhost');
      url = new URL(raw, base);
    } catch (error) {
      return '';
    }

    if (
      url.protocol === 'https:' &&
      url.hostname.toLowerCase() === 'res.cloudinary.com' &&
      CLOUDINARY_PATH_PATTERN.test(url.pathname)
    ) {
      return 'https://res.cloudinary.com' + url.pathname;
    }

    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    if (url.origin !== base.origin) return '';
    if (!IMAGE_PATH_PATTERN.test(url.pathname)) return '';

    return url.pathname + url.search;
  }

  function cloudinaryResponsiveSet(imageUrl, sizes, defaultWidth) {
    if (typeof imageUrl !== 'string') return null;
    var match = CLOUDINARY_UPLOAD_SPLIT.exec(imageUrl);
    if (!match) return null;

    var prefix = match[1];
    var suffix = match[2];
    if (!/^(?:v\d+\/)?dheera\/(?:products|services)\//i.test(suffix)) return null;

    var widths = [480, 720, 1080];
    var srcset = widths
      .map(function (width) {
        return prefix + 'f_auto,q_auto,c_limit,w_' + width + '/' + suffix + ' ' + width + 'w';
      })
      .join(', ');

    var widthValue = typeof defaultWidth === 'number' && defaultWidth > 0 ? defaultWidth : 720;
    return {
      src: prefix + 'f_auto,q_auto,c_limit,w_' + widthValue + '/' + suffix,
      srcset: srcset,
      sizes: sizes || '(max-width: 768px) 100vw, (max-width: 1100px) 50vw, 33vw'
    };
  }

  function cloudinaryThumbnailUrl(imageUrl) {
    if (typeof imageUrl !== 'string') return '';
    var match = CLOUDINARY_UPLOAD_SPLIT.exec(imageUrl);
    if (!match) return imageUrl;

    var prefix = match[1];
    var suffix = match[2];
    if (!/^(?:v\d+\/)?dheera\/(?:products|services)\//i.test(suffix)) return imageUrl;
    return prefix + 'f_auto,q_auto,c_fill,g_auto,w_240,h_180/' + suffix;
  }

  function parseCategories(category) {
    if (typeof category !== 'string') return [];
    var seen = Object.create(null);
    var result = [];
    category.split(/[,;|]+/).forEach(function (part) {
      var token = part.trim().toLowerCase();
      if (token && !seen[token]) {
        seen[token] = true;
        result.push(token);
      }
    });
    return result;
  }

  function normalizeProductImages(rawImages, fallbackUrl, origin) {
    var source = Array.isArray(rawImages) && rawImages.length ? rawImages.slice() : [];
    source.sort(function (a, b) {
      var orderA = a && typeof a.sortOrder === 'number' ? a.sortOrder : 0;
      var orderB = b && typeof b.sortOrder === 'number' ? b.sortOrder : 0;
      return orderA - orderB;
    });

    var seen = Object.create(null);
    var cleaned = [];
    source.forEach(function (img, idx) {
      if (!img) return;
      var url = safeImageUrl(img.imageUrl, origin);
      if (!url || seen[url]) return;
      seen[url] = true;
      cleaned.push({
        id: img.id == null ? 'img-' + idx : String(img.id),
        imageUrl: url,
        sortOrder: idx,
        isPrimary: Boolean(img.isPrimary)
      });
    });

    if (!cleaned.length && fallbackUrl) {
      var safeFallback = safeImageUrl(fallbackUrl, origin);
      if (safeFallback) {
        cleaned.push({
          id: 'primary',
          imageUrl: safeFallback,
          sortOrder: 0,
          isPrimary: true
        });
      }
    }

    if (cleaned.length && !cleaned.some(function (img) { return img.isPrimary; })) {
      cleaned[0].isPrimary = true;
    }

    return cleaned;
  }

  function toPrice(value) {
    if (value === null || value === undefined || value === '') return null;
    var number = Number(value);
    return isFinite(number) && number >= 0 ? number : null;
  }

  function formatPrice(value) {
    if (typeof value !== 'number' || !isFinite(value) || value < 0) return '';
    try {
      return '\u20B9' + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(value);
    } catch (error) {
      return '\u20B9' + value;
    }
  }

  function normalizeItems(items, type, origin) {
    if (!Array.isArray(items)) return [];

    var kind = type === 'service' ? 'service' : 'product';
    var result = [];

    items.forEach(function (item) {
      if (!item || item.isActive === false) return;

      var name = typeof item.name === 'string' ? item.name.trim() : '';
      if (!name) return;

      result.push({
        type: kind,
        id: item.id == null ? '' : String(item.id),
        slug: typeof item.slug === 'string' ? item.slug.trim() : '',
        name: name,
        description: typeof item.description === 'string' ? item.description.trim() : '',
        category: typeof item.category === 'string' ? item.category.trim() : '',
        imageUrl: safeImageUrl(item.imageUrl, origin),
        price: toPrice(item.price),
        displayOrder: toPrice(item.displayOrder) || 0
      });
    });

    return result;
  }

  function compareItems(a, b) {
    if (a.displayOrder !== b.displayOrder) return a.displayOrder - b.displayOrder;

    var byName = a.name.localeCompare(b.name);
    if (byName !== 0) return byName;

    if (a.type !== b.type) return a.type === 'product' ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  }

  // Decides what the grid shows. A failed products request falls back to the
  // static cards already in the markup; a successful empty response does not.
  function resolveCatalog(input) {
    var options = input || {};
    var productsOk = Boolean(options.products && options.products.ok);
    var servicesOk = Boolean(options.services && options.services.ok);

    var items = [];
    if (productsOk) {
      items = items.concat(normalizeItems(options.products.items, 'product', options.origin));
    }
    if (servicesOk) {
      items = items.concat(normalizeItems(options.services.items, 'service', options.origin));
    }
    items.sort(compareItems);

    var useFallback = !productsOk && Boolean(options.hasFallback);

    if (items.length) {
      return { mode: 'render', items: items, useFallback: useFallback };
    }
    if (productsOk && servicesOk) {
      return { mode: 'empty', items: items, useFallback: false };
    }
    return { mode: useFallback ? 'fallback' : 'empty', items: items, useFallback: false };
  }

  function productDetailPath(slug) {
    var clean = typeof slug === 'string' ? slug.trim() : '';
    return clean ? '/products/' + encodeURIComponent(clean) : '';
  }

  function buildProductWhatsAppUrl(options) {
    var opts = options || {};
    var digits = String(opts.whatsapp == null ? '' : opts.whatsapp).replace(/[^\d]/g, '');
    if (!digits) return '';

    var name = String(opts.name == null ? '' : opts.name).trim();
    var productUrl = String(opts.productUrl == null ? '' : opts.productUrl).trim();
    var message =
      'Hi Dheera Creatives! I would like to enquire about ' +
      name +
      ' from your website:\n\n' +
      productUrl;

    return 'https://wa.me/' + digits + '?text=' + encodeURIComponent(message);
  }

  function buildWhatsAppUrl(options) {
    var opts = options || {};
    var digits = String(opts.whatsapp == null ? '' : opts.whatsapp).replace(/[^\d]/g, '');
    if (!digits) return '';

    var template = typeof opts.template === 'string' && opts.template
      ? opts.template
      : 'I would like to enquire about {name}.';

    var message = template
      .split('{name}').join(String(opts.name == null ? '' : opts.name))
      .split('{url}').join(String(opts.url == null ? '' : opts.url));

    return 'https://wa.me/' + digits + '?text=' + encodeURIComponent(message);
  }

  return {
    safeImageUrl: safeImageUrl,
    cloudinaryResponsiveSet: cloudinaryResponsiveSet,
    cloudinaryThumbnailUrl: cloudinaryThumbnailUrl,
    normalizeProductImages: normalizeProductImages,
    parseCategories: parseCategories,
    productDetailPath: productDetailPath,
    buildProductWhatsAppUrl: buildProductWhatsAppUrl,
    formatPrice: formatPrice,
    normalizeItems: normalizeItems,
    compareItems: compareItems,
    resolveCatalog: resolveCatalog,
    buildWhatsAppUrl: buildWhatsAppUrl
  };
});
