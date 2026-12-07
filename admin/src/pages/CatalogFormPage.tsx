import { ArrowLeft, Save } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { catalogApi } from '../api/catalog';
import { ApiError, assetUrl } from '../api/client';
import {
  ACCEPTED_IMAGE_TYPES,
  ImageUploader,
  MAX_IMAGE_BYTES,
  type UploadStatus,
} from '../components/ImageUploader';
import { LoadingSpinner } from '../components/LoadingSpinner';
import {
  MAX_PRODUCT_IMAGES,
  ProductImagesManager,
  type ManagedProductImage,
} from '../components/ProductImagesManager';
import { useToast } from '../hooks/useToast';
import { slugify } from '../lib/format';
import type { CatalogInput, CatalogKind } from '../types';

const LABELS = {
  products: { singular: 'product', plural: 'Products' },
  services: { singular: 'service', plural: 'Services' },
} as const;

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

interface SelectedImageState {
  imageUrl: string;
  imagePublicId: string | null;
  imageFilename?: string | null;
}

export function CatalogFormPage({ kind }: { kind: CatalogKind }) {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const labels = LABELS[kind];
  const navigate = useNavigate();
  const { notify } = useToast();

  const [loading, setLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [price, setPrice] = useState('');
  const [displayOrder, setDisplayOrder] = useState('0');
  const [isActive, setIsActive] = useState(true);

  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [selectedImage, setSelectedImage] = useState<SelectedImageState | null>(null);
  const [pendingPublicId, setPendingPublicId] = useState<string | null>(null);
  const [productImages, setProductImages] = useState<ManagedProductImage[]>([]);
  const [uploadsEnabled, setUploadsEnabled] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadStatus, setUploadStatus] = useState<UploadStatus>('idle');
  const [uploadMessage, setUploadMessage] = useState<string | null>(null);

  const objectUrlRef = useRef<string | null>(null);
  const unsavedPublicIdsRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    let active = true;
    catalogApi
      .uploadStatus?.()
      .then((status) => {
        if (active && status) setUploadsEnabled(status.enabled);
      })
      .catch(() => {
        // Keep form usable if status probe is unavailable.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!id) return;
    let active = true;

    catalogApi
      .get(kind, id)
      .then((item) => {
        if (!active) return;
        setName(item.name);
        setSlug(item.slug);
        setSlugEdited(true);
        setDescription(item.description);
        setCategory(item.category);
        setPrice(item.price === null ? '' : String(item.price));
        setDisplayOrder(String(item.displayOrder));
        setIsActive(item.isActive);
        setSelectedImage({
          imageUrl: item.imageUrl,
          imagePublicId: item.imagePublicId ?? null,
          imageFilename: item.imageFilename ?? null,
        });
        setPreview(assetUrl(item.imageUrl));
        if (kind === 'products') {
          const initialGallery =
            Array.isArray(item.images) && item.images.length > 0
              ? [...item.images]
                  .sort((a, b) => a.sortOrder - b.sortOrder)
                  .map((img, idx) => ({
                    key: img.id || `persisted-${idx}`,
                    id: img.id,
                    imageUrl: img.imageUrl,
                    imagePublicId: img.imagePublicId ?? null,
                    imageFilename: img.imageFilename ?? null,
                    isPrimary: Boolean(img.isPrimary),
                    isPersisted: true,
                  }))
              : item.imageUrl
                ? [
                    {
                      key: item.id,
                      id: item.id,
                      imageUrl: item.imageUrl,
                      imagePublicId: item.imagePublicId ?? null,
                      imageFilename: item.imageFilename ?? null,
                      isPrimary: true,
                      isPersisted: true,
                    },
                  ]
                : [];
          if (initialGallery.length > 0 && !initialGallery.some((img) => img.isPrimary)) {
            initialGallery[0].isPrimary = true;
          }
          setProductImages(initialGallery);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setLoadError(
            err instanceof Error ? err.message : `Could not load this ${labels.singular}.`,
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [kind, id, labels.singular]);

  function clearObjectUrl() {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }

  function onNameChange(value: string) {
    setName(value);
    if (!slugEdited) setSlug(slugify(value));
  }

  function validateImageFile(selected: File): string | null {
    if (!ACCEPTED_IMAGE_TYPES.includes(selected.type)) {
      return 'Use a JPG, JPEG, PNG or WebP image.';
    }
    if (selected.size > MAX_IMAGE_BYTES) {
      return 'Images must be 5 MB or smaller.';
    }
    return null;
  }

  async function onAddProductFiles(files: File[]) {
    if (productImages.length + files.length > MAX_PRODUCT_IMAGES) {
      setFieldErrors((current) => ({
        ...current,
        image: `A product can have at most ${MAX_PRODUCT_IMAGES} images.`,
      }));
      return;
    }

    for (const candidate of files) {
      const validationError = validateImageFile(candidate);
      if (validationError) {
        setFieldErrors((current) => ({ ...current, image: validationError }));
        return;
      }
    }

    setFieldErrors((current) => {
      const { image: _image, ...rest } = current;
      return rest;
    });

    setUploading(true);
    setUploadProgress(0);
    setUploadStatus('uploading');
    setUploadMessage(null);

    try {
      const uploadedItems: ManagedProductImage[] = [];
      for (let i = 0; i < files.length; i += 1) {
        const candidate = files[i];
        const uploaded = await catalogApi.upload('products', candidate, (percent) => {
          if (!mountedRef.current) return;
          const totalPercent = Math.round(((i + percent / 100) / files.length) * 100);
          setUploadProgress(totalPercent);
        });
        if (!mountedRef.current) return;

        unsavedPublicIdsRef.current.add(uploaded.imagePublicId);
        uploadedItems.push({
          key: uploaded.imagePublicId || `${Date.now()}-${i}-${candidate.name}`,
          imageUrl: uploaded.imageUrl,
          imagePublicId: uploaded.imagePublicId,
          imageFilename: uploaded.imageFilename ?? null,
          fileName: candidate.name,
          isPrimary: false,
          isPersisted: false,
        });
      }

      setProductImages((prev) => {
        const hasPrimary = prev.some((img) => img.isPrimary);
        const existingKeys = new Set(prev.map((img) => img.imagePublicId ?? img.imageUrl));
        const filteredNew = uploadedItems.filter(
          (img) => !existingKeys.has(img.imagePublicId ?? img.imageUrl),
        );
        const combined = [...prev, ...filteredNew];
        if (!hasPrimary && combined.length > 0) {
          combined[0] = { ...combined[0], isPrimary: true };
        }
        return combined;
      });
      setUploadProgress(100);
      setUploadStatus('success');
      setUploadMessage(
        files.length === 1
          ? 'Image uploaded successfully.'
          : `Uploaded ${files.length} images successfully.`,
      );
    } catch (err) {
      if (!mountedRef.current) return;
      setUploadProgress(null);
      setUploadStatus('error');

      if (err instanceof ApiError && err.status === 503) {
        setUploadsEnabled(false);
        setUploadMessage(
          'Cloudinary image storage is not configured. Uploads are currently unavailable.',
        );
      } else {
        setUploadMessage(
          err instanceof Error ? err.message : 'Image upload failed. Please try again.',
        );
      }
    } finally {
      if (mountedRef.current) setUploading(false);
    }
  }

  async function onReplaceProductFile(targetKey: string, candidate: File) {
    const validationError = validateImageFile(candidate);
    if (validationError) {
      setFieldErrors((current) => ({ ...current, image: validationError }));
      return;
    }

    setFieldErrors((current) => {
      const { image: _image, ...rest } = current;
      return rest;
    });

    setUploading(true);
    setUploadProgress(0);
    setUploadStatus('uploading');
    setUploadMessage(null);

    try {
      const uploaded = await catalogApi.upload('products', candidate, (percent) => {
        if (mountedRef.current) setUploadProgress(percent);
      });
      if (!mountedRef.current) return;

      const previousItem = productImages.find((item) => item.key === targetKey);
      const oldUnsavedPublicId =
        previousItem?.imagePublicId &&
        unsavedPublicIdsRef.current.has(previousItem.imagePublicId) &&
        previousItem.imagePublicId !== uploaded.imagePublicId
          ? previousItem.imagePublicId
          : null;

      unsavedPublicIdsRef.current.add(uploaded.imagePublicId);

      setProductImages((prev) =>
        prev.map((item) =>
          item.key === targetKey
            ? {
                key: uploaded.imagePublicId || `${Date.now()}-${candidate.name}`,
                imageUrl: uploaded.imageUrl,
                imagePublicId: uploaded.imagePublicId,
                imageFilename: uploaded.imageFilename ?? null,
                fileName: candidate.name,
                isPrimary: item.isPrimary,
                isPersisted: false,
              }
            : item,
        ),
      );

      if (oldUnsavedPublicId) {
        unsavedPublicIdsRef.current.delete(oldUnsavedPublicId);
        void catalogApi.deleteUpload?.('products', oldUnsavedPublicId).catch(() => undefined);
      }

      setUploadProgress(100);
      setUploadStatus('success');
      setUploadMessage('Image uploaded successfully.');
    } catch (err) {
      if (!mountedRef.current) return;
      setUploadProgress(null);
      setUploadStatus('error');

      if (err instanceof ApiError && err.status === 503) {
        setUploadsEnabled(false);
        setUploadMessage(
          'Cloudinary image storage is not configured. Uploads are currently unavailable.',
        );
      } else {
        setUploadMessage(
          err instanceof Error ? err.message : 'Image upload failed. Please try again.',
        );
      }
    } finally {
      if (mountedRef.current) setUploading(false);
    }
  }

  function onSetPrimaryProductImage(targetKey: string) {
    setProductImages((prev) =>
      prev.map((item) => ({
        ...item,
        isPrimary: item.key === targetKey,
      })),
    );
  }

  function onMoveProductImage(targetKey: string, direction: -1 | 1) {
    setProductImages((prev) => {
      const index = prev.findIndex((item) => item.key === targetKey);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, moved);
      return copy;
    });
  }

  function onRemoveProductImage(targetKey: string) {
    const removed = productImages.find((item) => item.key === targetKey);
    if (!removed) return;

    if (removed.imagePublicId && unsavedPublicIdsRef.current.has(removed.imagePublicId)) {
      const toDelete = removed.imagePublicId;
      unsavedPublicIdsRef.current.delete(toDelete);
      void catalogApi.deleteUpload?.('products', toDelete).catch(() => undefined);
    }

    const next = productImages.filter((item) => item.key !== targetKey);
    if (removed.isPrimary && next.length > 0 && !next.some((item) => item.isPrimary)) {
      next[0] = { ...next[0], isPrimary: true };
    }
    setProductImages(next);

    if (next.length === 0) {
      setUploadProgress(null);
      setUploadStatus('idle');
      setUploadMessage(null);
    }
  }

  async function onFileSelect(selected: File | null) {
    if (!selected) {
      onImageRemove();
      return;
    }
    if (!ACCEPTED_IMAGE_TYPES.includes(selected.type)) {
      setFieldErrors((current) => ({
        ...current,
        image: 'Use a JPG, JPEG, PNG or WebP image.',
      }));
      return;
    }
    if (selected.size > MAX_IMAGE_BYTES) {
      setFieldErrors((current) => ({
        ...current,
        image: 'Images must be 5 MB or smaller.',
      }));
      return;
    }

    setFieldErrors((current) => {
      const { image: _image, ...rest } = current;
      return rest;
    });

    clearObjectUrl();
    const localUrl = URL.createObjectURL(selected);
    objectUrlRef.current = localUrl;
    setFile(selected);
    setPreview(localUrl);
    setUploading(true);
    setUploadProgress(0);
    setUploadStatus('uploading');
    setUploadMessage(null);

    try {
      const uploaded = await catalogApi.upload(kind, selected, (percent) => {
        if (mountedRef.current) setUploadProgress(percent);
      });
      if (!mountedRef.current) return;

      const previousPending = pendingPublicId;
      if (previousPending && previousPending !== uploaded.imagePublicId) {
        void catalogApi.deleteUpload?.(kind, previousPending).catch(() => undefined);
      }

      setSelectedImage({
        imageUrl: uploaded.imageUrl,
        imagePublicId: uploaded.imagePublicId,
        imageFilename: uploaded.imageFilename ?? null,
      });
      setPendingPublicId(uploaded.imagePublicId);
      clearObjectUrl();
      setPreview(assetUrl(uploaded.imageUrl));
      setUploadStatus('success');
      setUploadMessage('Image uploaded successfully.');
    } catch (err) {
      if (!mountedRef.current) return;
      clearObjectUrl();
      setFile(null);
      setPreview(selectedImage ? assetUrl(selectedImage.imageUrl) : null);
      setUploadProgress(null);
      setUploadStatus('error');

      if (err instanceof ApiError && err.status === 503) {
        setUploadsEnabled(false);
        setUploadMessage(
          'Cloudinary image storage is not configured. Uploads are currently unavailable.',
        );
      } else {
        setUploadMessage(
          err instanceof Error ? err.message : 'Image upload failed. Please try again.',
        );
      }
    } finally {
      if (mountedRef.current) setUploading(false);
    }
  }

  function onImageRemove() {
    clearObjectUrl();
    if (pendingPublicId) {
      const toDelete = pendingPublicId;
      setPendingPublicId(null);
      void catalogApi.deleteUpload?.(kind, toDelete).catch(() => undefined);
    }
    setFile(null);
    setSelectedImage(null);
    setPreview(null);
    setUploadProgress(null);
    setUploadStatus('idle');
    setUploadMessage(null);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const errors: Record<string, string> = {};
    const trimmedName = name.trim();
    const trimmedDescription = description.trim();
    const trimmedCategory = category.trim();
    const trimmedSlug = slug.trim();

    if (!trimmedName) errors.name = 'Name is required.';
    else if (trimmedName.length > 160) errors.name = 'Name must be 160 characters or fewer.';

    if (!trimmedDescription) errors.description = 'Description is required.';
    else if (trimmedDescription.length > 5000) {
      errors.description = 'Description must be 5000 characters or fewer.';
    }

    if (!trimmedCategory) errors.category = 'Category is required.';
    else if (trimmedCategory.length > 80) {
      errors.category = 'Category must be 80 characters or fewer.';
    }

    if (trimmedSlug && !SLUG_PATTERN.test(trimmedSlug)) {
      errors.slug = 'Use lowercase letters, numbers and hyphens only.';
    }

    const priceValue = price.trim() === '' ? null : Number(price);
    if (priceValue !== null && (!Number.isFinite(priceValue) || priceValue < 0)) {
      errors.price = 'Price must be zero or more.';
    } else if (priceValue !== null && Math.round(priceValue * 100) !== priceValue * 100) {
      errors.price = 'Price can have at most 2 decimal places.';
    }

    const orderValue = Number(displayOrder.trim() === '' ? '0' : displayOrder);
    if (!Number.isInteger(orderValue)) {
      errors.displayOrder = 'Display order must be a whole number.';
    }

    if (kind === 'products') {
      if (uploading) {
        errors.image = 'Please wait for the image upload to finish.';
      } else if (productImages.length === 0) {
        errors.image = 'Choose an image.';
      }
    } else if (uploading) {
      errors.image = 'Please wait for the image upload to finish.';
    } else if (!selectedImage) {
      errors.image = 'Choose an image.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSaving(true);
    try {
      const primaryProductImage =
        kind === 'products'
          ? (productImages.find((img) => img.isPrimary) ?? productImages[0])
          : null;

      const payload: CatalogInput =
        kind === 'products' && primaryProductImage
          ? {
              name: trimmedName,
              slug: trimmedSlug || undefined,
              description: trimmedDescription,
              category: trimmedCategory,
              imageUrl: primaryProductImage.imageUrl,
              imagePublicId: primaryProductImage.imagePublicId ?? undefined,
              imageFilename: primaryProductImage.imageFilename ?? undefined,
              images: productImages.map((img, idx) => ({
                ...(img.id ? { id: img.id } : {}),
                imageUrl: img.imageUrl,
                imagePublicId: img.imagePublicId ?? undefined,
                imageFilename: img.imageFilename ?? undefined,
                sortOrder: idx,
                isPrimary: img.isPrimary,
              })),
              price: priceValue,
              displayOrder: orderValue,
              isActive,
            }
          : {
              name: trimmedName,
              slug: trimmedSlug || undefined,
              description: trimmedDescription,
              category: trimmedCategory,
              imageUrl: selectedImage!.imageUrl,
              imagePublicId: selectedImage!.imagePublicId ?? undefined,
              imageFilename: selectedImage!.imageFilename ?? undefined,
              price: priceValue,
              displayOrder: orderValue,
              isActive,
            };

      if (isEdit && id) {
        await catalogApi.update(kind, id, payload);
      } else {
        await catalogApi.create(kind, payload);
      }

      setPendingPublicId(null);
      unsavedPublicIdsRef.current.clear();
      notify(`${isEdit ? 'Updated' : 'Created'} ${labels.singular} "${trimmedName}".`);
      navigate(`/${kind}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Could not save this ${labels.singular}.`,
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <LoadingSpinner />;

  if (loadError) {
    return (
      <div className="error-state">
        <p>{loadError}</p>
        <Link to={`/${kind}`} className="btn btn-ghost btn-sm">
          Back to {labels.plural.toLowerCase()}
        </Link>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <Link to={`/${kind}`} className="back-link">
            <ArrowLeft size={15} aria-hidden="true" />
            Back to {labels.plural.toLowerCase()}
          </Link>
          <h2>{isEdit ? `Edit ${labels.singular}` : `Add ${labels.singular}`}</h2>
          <p>
            {isEdit
              ? 'Changes go live on the public site as soon as they are saved.'
              : `Create a new ${labels.singular} entry for the public site.`}
          </p>
        </div>
      </div>

      {!uploadsEnabled && (
        <div className="alert alert-warning" role="status">
          Cloudinary image storage is not configured.
          {isEdit
            ? ' You can still update text fields, visibility, or order.'
            : ' New entries cannot be created until Cloudinary credentials are configured.'}
        </div>
      )}

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <form className="card form-card" onSubmit={onSubmit} noValidate>
        <div className="form-grid">
          <div className="field">
            <div className="field-label-row">
              <label htmlFor="name">Name</label>
              <span className="field-badge is-required">* Required</span>
            </div>
            <input
              id="name"
              value={name}
              maxLength={160}
              onChange={(event) => onNameChange(event.target.value)}
              disabled={saving}
            />
            {fieldErrors.name && <span className="field-error">{fieldErrors.name}</span>}
          </div>

          <div className="field">
            <div className="field-label-row">
              <label htmlFor="slug">URL slug</label>
              <span className="field-badge is-optional">Optional</span>
            </div>
            <input
              id="slug"
              value={slug}
              maxLength={160}
              onChange={(event) => {
                setSlug(event.target.value);
                setSlugEdited(true);
              }}
              disabled={saving}
            />
            <span className="hint">
              Generated from the name. Lowercase letters, numbers and hyphens only.
            </span>
            {fieldErrors.slug && <span className="field-error">{fieldErrors.slug}</span>}
          </div>

          <div className="field">
            <div className="field-label-row">
              <label htmlFor="category">Category</label>
              <span className="field-badge is-required">* Required</span>
            </div>
            <input
              id="category"
              value={category}
              maxLength={80}
              onChange={(event) => setCategory(event.target.value)}
              disabled={saving}
            />
            {fieldErrors.category && <span className="field-error">{fieldErrors.category}</span>}
          </div>

          <div className="field">
            <div className="field-label-row">
              <label htmlFor="price">Price (INR)</label>
              <span className="field-badge is-optional">Optional</span>
            </div>
            <input
              id="price"
              type="number"
              min="0"
              step="0.01"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              disabled={saving}
              placeholder="Leave empty to hide the price"
            />
            {fieldErrors.price && <span className="field-error">{fieldErrors.price}</span>}
          </div>

          <div className="field">
            <div className="field-label-row">
              <label htmlFor="displayOrder">Display order</label>
              <span className="field-badge is-optional">Optional</span>
            </div>
            <input
              id="displayOrder"
              type="number"
              step="1"
              value={displayOrder}
              onChange={(event) => setDisplayOrder(event.target.value)}
              disabled={saving}
            />
            <span className="hint">Lower numbers appear first.</span>
            {fieldErrors.displayOrder && (
              <span className="field-error">{fieldErrors.displayOrder}</span>
            )}
          </div>

          <div className="field checkbox-field">
            <div className="field-label-row">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(event) => setIsActive(event.target.checked)}
                  disabled={saving}
                />
                <span>Visible on the public site</span>
              </label>
              <span className="field-badge is-optional">Optional</span>
            </div>
          </div>

          <div className="field full">
            <div className="field-label-row">
              <label htmlFor="description">Description</label>
              <span className="field-badge is-required">* Required</span>
            </div>
            <textarea
              id="description"
              rows={5}
              maxLength={5000}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              disabled={saving}
            />
            {fieldErrors.description && (
              <span className="field-error">{fieldErrors.description}</span>
            )}
          </div>

          <div className="field full">
            <div className="field-label-row">
              <label>{kind === 'products' ? 'Product Images' : 'Image'}</label>
              <span className="field-badge is-required">* Required</span>
            </div>
            {kind === 'products' ? (
              <ProductImagesManager
                images={productImages}
                disabled={saving || !uploadsEnabled}
                uploading={uploading}
                progress={uploadProgress}
                uploadStatus={uploadStatus}
                statusMessage={uploadMessage}
                onAddFiles={onAddProductFiles}
                onReplaceFile={onReplaceProductFile}
                onSetPrimary={onSetPrimaryProductImage}
                onMove={onMoveProductImage}
                onRemove={onRemoveProductImage}
              />
            ) : (
              <ImageUploader
                previewUrl={preview}
                fileName={file?.name ?? null}
                disabled={saving || !uploadsEnabled}
                uploading={uploading}
                progress={uploadProgress}
                uploadStatus={uploadStatus}
                statusMessage={uploadMessage}
                onSelect={onFileSelect}
                onRemove={onImageRemove}
              />
            )}
            {fieldErrors.image && <span className="field-error">{fieldErrors.image}</span>}
          </div>
        </div>

        <div className="form-actions">
          <Link to={`/${kind}`} className="btn btn-ghost">
            Cancel
          </Link>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={
              saving ||
              uploading ||
              (!isEdit &&
                !uploadsEnabled &&
                (kind === 'products' ? productImages.length === 0 : !selectedImage))
            }
          >
            <Save size={16} aria-hidden="true" />
            {saving ? 'Saving…' : isEdit ? 'Save changes' : `Create ${labels.singular}`}
          </button>
        </div>
      </form>
    </div>
  );
}
