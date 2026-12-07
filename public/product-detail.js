/* ==========================================================================
   Dheera Creatives — Product detail page gallery, WhatsApp & related products
   ========================================================================== */
(function () {
  'use strict';

  function resolveOrigin() {
    if (
      typeof siteConfig !== 'undefined' &&
      siteConfig &&
      siteConfig.website &&
      siteConfig.website.url &&
      String(siteConfig.website.url).indexOf('REPLACE_WITH') === -1
    ) {
      return String(siteConfig.website.url).trim().replace(/\/+$/, '');
    }
    if (window.location && (window.location.protocol === 'http:' || window.location.protocol === 'https:')) {
      return String(window.location.origin || '').replace(/\/+$/, '');
    }
    return '';
  }

  function productWhatsAppHref(name, slug) {
    var client = typeof siteConfig !== 'undefined' && siteConfig && siteConfig.client
      ? siteConfig.client
      : {};
    var core = typeof DheeraCatalogCore !== 'undefined' ? DheeraCatalogCore : null;
    if (!core || !core.productDetailPath || !core.buildProductWhatsAppUrl) return '';

    var origin = resolveOrigin();
    var detailPath = core.productDetailPath(slug);
    if (!detailPath) return '';
    var productUrl = origin ? origin + detailPath : detailPath;
    return core.buildProductWhatsAppUrl({
      whatsapp: client.whatsapp,
      name: name,
      productUrl: productUrl
    });
  }

  function applyWhatsAppLink(name, slug) {
    var cta = document.getElementById('productWhatsappCta');
    if (!cta) return;

    var client = typeof siteConfig !== 'undefined' && siteConfig && siteConfig.client
      ? siteConfig.client
      : {};
    var waUrl = productWhatsAppHref(name, slug);

    if (waUrl) {
      cta.setAttribute('href', waUrl);
      cta.setAttribute('target', '_blank');
      cta.setAttribute('rel', 'noopener noreferrer');
      cta.textContent = 'Enquiry via WhatsApp';
    } else if (client.instagramUrl) {
      cta.setAttribute('href', client.instagramUrl);
      cta.setAttribute('target', '_blank');
      cta.setAttribute('rel', 'noopener noreferrer');
      cta.textContent = 'Enquire on Instagram';
    }
  }

  function applyRelatedWhatsAppLinks(root) {
    var links = (root || document).querySelectorAll('a.related-whatsapp-link');
    Array.prototype.slice.call(links).forEach(function (link) {
      var relName = link.getAttribute('data-product-name') || '';
      var relSlug = link.getAttribute('data-product-slug') || '';
      var waUrl = productWhatsAppHref(relName, relSlug);
      if (waUrl) {
        link.setAttribute('href', waUrl);
        link.setAttribute('target', '_blank');
        link.setAttribute('rel', 'noopener noreferrer');
        link.textContent = 'Enquiry via WhatsApp';
      } else {
        var core = typeof DheeraCatalogCore !== 'undefined' ? DheeraCatalogCore : null;
        var detail = core && core.productDetailPath ? core.productDetailPath(relSlug) : '';
        if (detail) {
          link.setAttribute('href', detail);
          link.removeAttribute('target');
          link.removeAttribute('rel');
        }
      }
    });
  }

  function renderDescription(container, description) {
    if (!container) return;
    var lines = String(description || '')
      .split(/\r?\n+/)
      .map(function (line) { return line.trim(); })
      .filter(Boolean);

    while (container.firstChild) container.removeChild(container.firstChild);
    if (!lines.length) {
      var fallback = document.createElement('p');
      fallback.textContent = 'Handcrafted Aari embroidery and custom stitching by Dheera Creatives.';
      container.appendChild(fallback);
      return;
    }

    lines.forEach(function (line) {
      var p = document.createElement('p');
      p.textContent = line;
      container.appendChild(p);
    });
  }

  function summarizeText(value, maxLength) {
    var collapsed = String(value || '').replace(/\s+/g, ' ').trim();
    if (!collapsed) return 'Handcrafted Aari embroidery by Dheera Creatives.';
    return collapsed.length > maxLength
      ? collapsed.slice(0, maxLength - 3) + '...'
      : collapsed;
  }

  function initGalleryController() {
    var gallery = document.getElementById('productGallery');
    var media = document.getElementById('productDetailMedia');
    var stage = gallery ? gallery.querySelector('.product-gallery-stage') : null;
    if (!gallery || !media || !stage) return null;

    var core = typeof DheeraCatalogCore !== 'undefined' ? DheeraCatalogCore : null;
    var activeIndex = Number(gallery.getAttribute('data-initial-index') || '0');
    if (!Number.isFinite(activeIndex) || activeIndex < 0) activeIndex = 0;

    var productTitle = '';
    var items = readInitialGalleryFromDom();

    function readInitialGalleryFromDom() {
      var thumbButtons = Array.prototype.slice.call(
        gallery.querySelectorAll('.product-gallery-thumb'),
      );
      if (thumbButtons.length) {
        return thumbButtons.map(function (btn, idx) {
          var thumbImg = btn.querySelector('img');
          return {
            id: String(idx),
            src: btn.getAttribute('data-full-src') || '',
            srcset: btn.getAttribute('data-srcset') || '',
            sizes: btn.getAttribute('data-sizes') || '',
            thumbSrc: thumbImg ? thumbImg.getAttribute('src') || '' : '',
          };
        }).filter(function (entry) { return Boolean(entry.src); });
      }

      var mainImg = document.getElementById('productDetailImage');
      if (!mainImg) return [];
      return [{
        id: '0',
        src: mainImg.getAttribute('src') || '',
        srcset: mainImg.getAttribute('srcset') || '',
        sizes: mainImg.getAttribute('sizes') || '',
        thumbSrc: '',
      }];
    }

    function ensureMainImageEl() {
      var existing = document.getElementById('productDetailImage');
      if (existing) return existing;

      media.classList.remove('is-placeholder');
      var created = document.createElement('img');
      created.id = 'productDetailImage';
      created.width = 960;
      created.height = 720;
      created.loading = 'eager';
      created.decoding = 'async';
      media.insertBefore(created, media.firstChild);
      return created;
    }

    function showPlaceholder() {
      var existing = document.getElementById('productDetailImage');
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      media.classList.remove('is-loading');
      media.classList.add('is-placeholder');
    }

    function bindMainImageEvents(img) {
      if (!img || img.getAttribute('data-gallery-bound')) return;
      img.setAttribute('data-gallery-bound', 'true');
      img.addEventListener('load', function () {
        media.classList.remove('is-loading');
      });
      img.addEventListener('error', function () {
        media.classList.remove('is-loading');
        showPlaceholder();
      });
    }

    function updateNavUi() {
      var prevBtn = document.getElementById('productGalleryPrev');
      var nextBtn = document.getElementById('productGalleryNext');
      var counterEl = document.getElementById('productGalleryCounter');
      var thumbsEl = document.getElementById('productGalleryThumbs');
      var hasMultiple = items.length > 1;

      if (prevBtn) prevBtn.hidden = !hasMultiple;
      if (nextBtn) nextBtn.hidden = !hasMultiple;
      if (counterEl) {
        counterEl.hidden = !hasMultiple;
        counterEl.textContent = (activeIndex + 1) + ' / ' + items.length;
      }
      if (thumbsEl) thumbsEl.hidden = !hasMultiple;

      Array.prototype.slice.call(gallery.querySelectorAll('.product-gallery-thumb')).forEach(
        function (btn, idx) {
          var isSelected = idx === activeIndex;
          btn.classList.toggle('is-active', isSelected);
          btn.setAttribute('aria-selected', String(isSelected));
          if (isSelected && typeof btn.scrollIntoView === 'function') {
            try {
              btn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
            } catch (e) {
              // Ignore older browser scrollIntoView options error
            }
          }
        },
      );
    }

    function selectImage(nextIndex) {
      if (!items.length) {
        showPlaceholder();
        return;
      }

      activeIndex = ((nextIndex % items.length) + items.length) % items.length;
      var entry = items[activeIndex];
      var mainImg = ensureMainImageEl();
      bindMainImageEvents(mainImg);

      var currentSrc = mainImg.getAttribute('src') || '';
      if (currentSrc !== entry.src) {
        media.classList.add('is-loading');
        if (entry.srcset) mainImg.setAttribute('srcset', entry.srcset);
        else mainImg.removeAttribute('srcset');

        if (entry.sizes) mainImg.setAttribute('sizes', entry.sizes);
        else mainImg.removeAttribute('sizes');

        mainImg.setAttribute('src', entry.src);
        if (mainImg.complete) {
          media.classList.remove('is-loading');
        }
      }

      var baseAlt = productTitle || (document.getElementById('productDetailTitle')?.textContent || 'Product');
      mainImg.setAttribute(
        'alt',
        items.length > 1 ? baseAlt + ' — image ' + (activeIndex + 1) : baseAlt,
      );

      updateNavUi();
    }

    function ensureNavControls() {
      var prevBtn = document.getElementById('productGalleryPrev');
      var nextBtn = document.getElementById('productGalleryNext');
      var counterEl = document.getElementById('productGalleryCounter');

      if (!prevBtn) {
        prevBtn = document.createElement('button');
        prevBtn.type = 'button';
        prevBtn.id = 'productGalleryPrev';
        prevBtn.className = 'product-gallery-nav product-gallery-prev';
        prevBtn.setAttribute('aria-label', 'Previous product image');
        prevBtn.innerHTML = '&#8249;';
        stage.appendChild(prevBtn);
      }
      if (!nextBtn) {
        nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.id = 'productGalleryNext';
        nextBtn.className = 'product-gallery-nav product-gallery-next';
        nextBtn.setAttribute('aria-label', 'Next product image');
        nextBtn.innerHTML = '&#8250;';
        stage.appendChild(nextBtn);
      }
      if (!counterEl) {
        counterEl = document.createElement('span');
        counterEl.id = 'productGalleryCounter';
        counterEl.className = 'product-gallery-counter';
        counterEl.setAttribute('aria-live', 'polite');
        stage.appendChild(counterEl);
      }

      if (!prevBtn.getAttribute('data-bound')) {
        prevBtn.setAttribute('data-bound', 'true');
        prevBtn.addEventListener('click', function () { selectImage(activeIndex - 1); });
      }
      if (!nextBtn.getAttribute('data-bound')) {
        nextBtn.setAttribute('data-bound', 'true');
        nextBtn.addEventListener('click', function () { selectImage(activeIndex + 1); });
      }
    }

    function renderThumbButtons() {
      var thumbsEl = document.getElementById('productGalleryThumbs');
      if (items.length <= 1) {
        if (thumbsEl) thumbsEl.hidden = true;
        return;
      }

      if (!thumbsEl) {
        thumbsEl = document.createElement('div');
        thumbsEl.id = 'productGalleryThumbs';
        thumbsEl.className = 'product-gallery-thumbs';
        thumbsEl.setAttribute('role', 'tablist');
        thumbsEl.setAttribute('aria-label', 'Product gallery thumbnails');
        gallery.appendChild(thumbsEl);
      }

      while (thumbsEl.firstChild) thumbsEl.removeChild(thumbsEl.firstChild);

      var baseAlt = productTitle || (document.getElementById('productDetailTitle')?.textContent || 'Product');
      items.forEach(function (entry, idx) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'product-gallery-thumb' + (idx === activeIndex ? ' is-active' : '');
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', String(idx === activeIndex));
        btn.setAttribute('aria-label', 'View image ' + (idx + 1) + ' of ' + items.length);
        btn.setAttribute('data-gallery-index', String(idx));
        btn.setAttribute('data-full-src', entry.src);
        if (entry.srcset) btn.setAttribute('data-srcset', entry.srcset);
        if (entry.sizes) btn.setAttribute('data-sizes', entry.sizes);

        var thumbImg = document.createElement('img');
        thumbImg.src = entry.thumbSrc || entry.src;
        thumbImg.alt = baseAlt + ' view ' + (idx + 1);
        thumbImg.width = 120;
        thumbImg.height = 90;
        thumbImg.loading = 'lazy';
        thumbImg.decoding = 'async';
        btn.appendChild(thumbImg);

        btn.addEventListener('click', function () {
          selectImage(idx);
        });
        thumbsEl.appendChild(btn);
      });

      thumbsEl.hidden = false;
    }

    // Bind pre-rendered controls immediately.
    bindMainImageEvents(document.getElementById('productDetailImage'));
    if (items.length > 1) {
      ensureNavControls();
      Array.prototype.slice.call(gallery.querySelectorAll('.product-gallery-thumb')).forEach(
        function (btn, idx) {
          if (!btn.getAttribute('data-bound')) {
            btn.setAttribute('data-bound', 'true');
            btn.addEventListener('click', function () { selectImage(idx); });
          }
        },
      );
      updateNavUi();
    }

    // Keyboard navigation on the gallery wrapper.
    gallery.addEventListener('keydown', function (event) {
      if (items.length <= 1) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        selectImage(activeIndex - 1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        selectImage(activeIndex + 1);
      } else if (event.key === 'Home') {
        event.preventDefault();
        selectImage(0);
      } else if (event.key === 'End') {
        event.preventDefault();
        selectImage(items.length - 1);
      }
    });

    // Touch swipe on the main stage.
    var touchStartX = 0;
    media.addEventListener('touchstart', function (event) {
      if (items.length <= 1) return;
      touchStartX = event.changedTouches[0].clientX;
    }, { passive: true });
    media.addEventListener('touchend', function (event) {
      if (items.length <= 1) return;
      var deltaX = event.changedTouches[0].clientX - touchStartX;
      if (Math.abs(deltaX) > 40) {
        selectImage(deltaX < 0 ? activeIndex + 1 : activeIndex - 1);
      }
    }, { passive: true });

    return {
      syncFromApi: function (product) {
        productTitle = product.name || '';
        if (!core || !core.normalizeProductImages) return;
        var normalized = core.normalizeProductImages(
          product.images,
          product.imageUrl,
          window.location.origin,
        );
        if (!normalized.length) {
          items = [];
          showPlaceholder();
          updateNavUi();
          return;
        }

        var mapped = normalized.map(function (entry) {
          var responsive = core.cloudinaryResponsiveSet
            ? core.cloudinaryResponsiveSet(
                entry.imageUrl,
                '(max-width: 900px) 100vw, 560px',
                1080,
              )
            : null;
          var thumbSrc = core.cloudinaryThumbnailUrl
            ? core.cloudinaryThumbnailUrl(entry.imageUrl)
            : entry.imageUrl;
          return {
            id: entry.id,
            src: responsive ? responsive.src : entry.imageUrl,
            srcset: responsive ? responsive.srcset : '',
            sizes: responsive ? responsive.sizes : '',
            thumbSrc: thumbSrc,
            isPrimary: entry.isPrimary,
          };
        });

        var nextSignature = mapped.map(function (i) { return i.src + ':' + (i.isPrimary ? '1' : '0'); }).join('|');
        var prevSignature = items.map(function (i) { return i.src + ':' + (i.isPrimary ? '1' : '0'); }).join('|');
        if (nextSignature === prevSignature && items.length === mapped.length) {
          return;
        }

        items = mapped;
        var primaryIdx = mapped.findIndex(function (i) { return i.isPrimary; });
        activeIndex = primaryIdx >= 0 ? primaryIdx : 0;

        if (items.length > 1) ensureNavControls();
        renderThumbButtons();
        selectImage(activeIndex);
      }
    };
  }

  function renderRelatedProducts(product) {
    var section = document.getElementById('relatedProductsSection');
    var grid = document.getElementById('relatedProductsGrid');
    if (!section || !grid) return;

    var core = typeof DheeraCatalogCore !== 'undefined' ? DheeraCatalogCore : null;
    var related = Array.isArray(product.relatedProducts) ? product.relatedProducts : [];
    if (!related.length) {
      while (grid.firstChild) grid.removeChild(grid.firstChild);
      section.hidden = true;
      return;
    }

    var fragment = document.createDocumentFragment();
    related.forEach(function (item) {
      if (!item || !item.name || !item.slug) return;
      var detailPath = core && core.productDetailPath
        ? core.productDetailPath(item.slug)
        : '/products/' + encodeURIComponent(item.slug);

      var article = document.createElement('article');
      article.className = 'collection-card related-product-card is-visible';
      article.setAttribute('data-catalog-id', item.id || '');

      var wrapper = document.createElement('div');
      wrapper.className = 'collection-image-wrapper';
      var safeUrl = core && core.safeImageUrl
        ? core.safeImageUrl(item.imageUrl, window.location.origin)
        : item.imageUrl;

      if (safeUrl) {
        var img = document.createElement('img');
        img.className = 'collection-image';
        var responsive = core && core.cloudinaryResponsiveSet
          ? core.cloudinaryResponsiveSet(
              safeUrl,
              '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 300px',
            )
          : null;
        if (responsive) {
          img.setAttribute('src', responsive.src);
          img.setAttribute('srcset', responsive.srcset);
          img.setAttribute('sizes', responsive.sizes);
        } else {
          img.setAttribute('src', safeUrl);
        }
        img.setAttribute('alt', item.category ? item.name + ' — ' + item.category : item.name);
        img.setAttribute('width', '720');
        img.setAttribute('height', '540');
        img.setAttribute('loading', 'lazy');
        img.setAttribute('decoding', 'async');
        img.addEventListener('error', function () {
          if (img.parentNode) img.parentNode.removeChild(img);
          wrapper.classList.add('is-placeholder');
        });

        var imgLink = document.createElement('a');
        imgLink.className = 'collection-image-link';
        imgLink.setAttribute('href', detailPath);
        imgLink.setAttribute('aria-label', 'View ' + item.name);
        imgLink.appendChild(img);
        wrapper.appendChild(imgLink);
      } else {
        wrapper.classList.add('is-placeholder');
      }

      var content = document.createElement('div');
      content.className = 'collection-content';

      var title = document.createElement('h3');
      title.className = 'collection-title';
      var titleLink = document.createElement('a');
      titleLink.className = 'collection-title-link';
      titleLink.setAttribute('href', detailPath);
      titleLink.textContent = item.name;
      title.appendChild(titleLink);
      content.appendChild(title);

      var desc = document.createElement('p');
      desc.className = 'collection-desc';
      desc.textContent = summarizeText(item.description, 110);
      content.appendChild(desc);

      if (item.price !== null && item.price !== undefined && core && core.formatPrice) {
        var priceText = core.formatPrice(Number(item.price));
        if (priceText) {
          var price = document.createElement('p');
          price.className = 'collection-price';
          price.textContent = priceText;
          content.appendChild(price);
        }
      }

      var actions = document.createElement('div');
      actions.className = 'collection-actions';

      var viewLink = document.createElement('a');
      viewLink.className = 'collection-link collection-view-link';
      viewLink.setAttribute('href', detailPath);
      viewLink.textContent = 'View Product';
      actions.appendChild(viewLink);

      var waLink = document.createElement('a');
      waLink.className = 'collection-link related-whatsapp-link';
      waLink.setAttribute('data-product-name', item.name);
      waLink.setAttribute('data-product-slug', item.slug);
      var waHref = productWhatsAppHref(item.name, item.slug);
      if (waHref) {
        waLink.setAttribute('href', waHref);
        waLink.setAttribute('target', '_blank');
        waLink.setAttribute('rel', 'noopener noreferrer');
        waLink.textContent = 'Enquiry via WhatsApp';
        actions.appendChild(waLink);
      }

      content.appendChild(actions);
      article.appendChild(wrapper);
      article.appendChild(content);
      fragment.appendChild(article);
    });

    while (grid.firstChild) grid.removeChild(grid.firstChild);
    grid.appendChild(fragment);

    var headerEl = section.querySelector('.related-products-header');
    var existingMore = document.getElementById('relatedViewMoreLink');
    var hasMore = Number(product.relatedTotal || related.length) > related.length;
    if (hasMore && headerEl) {
      var primaryCat = String(product.category || '')
        .split(/[,;|]+/)
        .map(function (part) { return part.trim(); })
        .filter(Boolean)[0] || '';
      var moreHref = primaryCat
        ? '/?category=' + encodeURIComponent(primaryCat) + '#collections'
        : '/#collections';
      if (!existingMore) {
        existingMore = document.createElement('a');
        existingMore.id = 'relatedViewMoreLink';
        existingMore.className = 'btn btn-outline-btn related-view-more';
        existingMore.textContent = 'View More';
        headerEl.appendChild(existingMore);
      }
      existingMore.setAttribute('href', moreHref);
    } else if (existingMore && existingMore.parentNode) {
      existingMore.parentNode.removeChild(existingMore);
    }

    section.hidden = false;
  }

  function initProductDetail() {
    var card = document.getElementById('productDetailCard');
    if (!card) return;

    var slug = card.getAttribute('data-product-slug') || '';
    var initialName = card.getAttribute('data-product-name') || '';

    var galleryCtrl = initGalleryController();
    applyRelatedWhatsAppLinks(document);

    if (slug && initialName) {
      applyWhatsAppLink(initialName, slug);
    }

    if (!slug || typeof window.fetch !== 'function') return;

    window.fetch('/api/products/' + encodeURIComponent(slug), {
      credentials: 'omit',
      headers: { Accept: 'application/json' }
    })
      .then(function (response) {
        if (!response.ok) return null;
        return response.json();
      })
      .then(function (product) {
        if (!product || !product.name) return;

        var titleEl = document.getElementById('productDetailTitle');
        var categoryEl = document.getElementById('productDetailCategory');
        var priceEl = document.getElementById('productDetailPrice');
        var descEl = document.getElementById('productDetailDescription');
        var core = typeof DheeraCatalogCore !== 'undefined' ? DheeraCatalogCore : null;

        if (titleEl) titleEl.textContent = product.name;
        if (categoryEl) categoryEl.textContent = product.category || '';
        renderDescription(descEl, product.description);

        if (priceEl && core) {
          var priceText = product.price === null || product.price === undefined
            ? ''
            : core.formatPrice(Number(product.price));
          if (priceText) {
            priceEl.textContent = priceText;
            priceEl.hidden = false;
          } else {
            priceEl.textContent = '';
            priceEl.hidden = true;
          }
        }

        if (galleryCtrl) {
          galleryCtrl.syncFromApi(product);
        }

        if (Array.isArray(product.relatedProducts)) {
          renderRelatedProducts(product);
        }

        applyWhatsAppLink(product.name, product.slug || slug);
      })
      .catch(function () {
        // Server-rendered content remains visible if background refresh fails.
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initProductDetail);
  } else {
    initProductDetail();
  }
})();
