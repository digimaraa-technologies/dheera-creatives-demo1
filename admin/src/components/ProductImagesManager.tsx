import { ArrowLeft, ArrowRight, ImagePlus, Star, X } from 'lucide-react';
import { assetUrl } from '../api/client';
import { ACCEPTED_IMAGE_TYPES, type UploadStatus } from './ImageUploader';

export const MAX_PRODUCT_IMAGES = 12;

export interface ManagedProductImage {
  key: string;
  id?: string;
  imageUrl: string;
  imagePublicId: string | null;
  imageFilename?: string | null;
  fileName?: string | null;
  isPrimary: boolean;
  isPersisted?: boolean;
}

interface ProductImagesManagerProps {
  images: ManagedProductImage[];
  disabled?: boolean;
  uploading?: boolean;
  progress?: number | null;
  uploadStatus?: UploadStatus;
  statusMessage?: string | null;
  onAddFiles(files: File[]): void;
  onReplaceFile(key: string, file: File): void;
  onSetPrimary(key: string): void;
  onMove(key: string, direction: -1 | 1): void;
  onRemove(key: string): void;
}

export function ProductImagesManager({
  images,
  disabled,
  uploading = false,
  progress = null,
  uploadStatus = 'idle',
  statusMessage = null,
  onAddFiles,
  onReplaceFile,
  onSetPrimary,
  onMove,
  onRemove,
}: ProductImagesManagerProps) {
  const canAddMore = images.length < MAX_PRODUCT_IMAGES;

  return (
    <div className="product-images-manager">
      <div className="product-images-toolbar">
        <label
          className={`btn btn-ghost btn-sm upload-button${
            disabled || uploading || !canAddMore ? ' is-disabled' : ''
          }`}
        >
          {uploading
            ? 'Uploading…'
            : images.length > 0
              ? 'Add More Images'
              : 'Upload Images'}
          <input
            type="file"
            multiple
            accept={ACCEPTED_IMAGE_TYPES.join(',')}
            disabled={disabled || uploading || !canAddMore}
            aria-label="Image file"
            onChange={(event) => {
              const selected = event.target.files ? Array.from(event.target.files) : [];
              if (selected.length > 0) onAddFiles(selected);
              event.target.value = '';
            }}
          />
        </label>
        <span className="hint">
          {images.length}/{MAX_PRODUCT_IMAGES} images · JPG, JPEG, PNG or WebP · 5 MB each
        </span>
      </div>

      {images.length === 0 ? (
        <div className="image-preview">
          <span className="image-placeholder">
            <ImagePlus size={26} aria-hidden="true" />
            No image
          </span>
        </div>
      ) : (
        <div className="product-images-grid">
          {images.map((item, idx) => (
            <div
              key={item.key}
              className={`product-image-card${item.isPrimary ? ' is-primary' : ''}`}
            >
              <div className="product-image-thumb">
                <img
                  src={assetUrl(item.imageUrl)}
                  alt={`Product image ${idx + 1}${item.isPrimary ? ' (Primary)' : ''}`}
                />
                <span className="product-image-order">#{idx + 1}</span>
                {item.isPrimary && (
                  <span className="product-image-primary-badge">Primary</span>
                )}
              </div>

              <div className="product-image-meta">
                {!item.isPrimary && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={disabled || uploading}
                    onClick={() => onSetPrimary(item.key)}
                  >
                    <Star size={13} aria-hidden="true" />
                    Set Primary
                  </button>
                )}

                <div className="product-image-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Move image ${idx + 1} earlier`}
                    title="Move earlier"
                    disabled={disabled || uploading || idx === 0}
                    onClick={() => onMove(item.key, -1)}
                  >
                    <ArrowLeft size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Move image ${idx + 1} later`}
                    title="Move later"
                    disabled={disabled || uploading || idx === images.length - 1}
                    onClick={() => onMove(item.key, 1)}
                  >
                    <ArrowRight size={14} />
                  </button>

                  <label
                    className={`btn btn-ghost btn-sm upload-button${
                      disabled || uploading ? ' is-disabled' : ''
                    }`}
                    title={`Replace image ${idx + 1}`}
                  >
                    Replace
                    <input
                      type="file"
                      accept={ACCEPTED_IMAGE_TYPES.join(',')}
                      disabled={disabled || uploading}
                      aria-label={`Replace image ${idx + 1}`}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) onReplaceFile(item.key, file);
                        event.target.value = '';
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    title={`Remove image ${idx + 1}`}
                    disabled={disabled || uploading}
                    onClick={() => onRemove(item.key)}
                  >
                    <X size={14} aria-hidden="true" />
                    Remove
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {uploading && (
        <div className="upload-progress-wrap" role="status" aria-live="polite">
          <progress
            className="upload-progress"
            max={100}
            value={progress ?? undefined}
            aria-label="Image upload progress"
          />
          <span className="hint">
            {progress !== null ? `Uploading… ${progress}%` : 'Uploading…'}
          </span>
        </div>
      )}

      {!uploading && statusMessage && uploadStatus === 'success' && (
        <p className="upload-feedback is-success" role="status">
          {statusMessage}
        </p>
      )}

      {!uploading && statusMessage && uploadStatus === 'error' && (
        <p className="upload-feedback is-error" role="alert">
          {statusMessage}
        </p>
      )}
    </div>
  );
}
