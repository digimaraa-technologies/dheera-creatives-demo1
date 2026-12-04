import { ImagePlus, X } from 'lucide-react';

export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export type UploadStatus = 'idle' | 'uploading' | 'success' | 'error';

interface ImageUploaderProps {
  previewUrl: string | null;
  fileName: string | null;
  disabled?: boolean;
  uploading?: boolean;
  progress?: number | null;
  uploadStatus?: UploadStatus;
  statusMessage?: string | null;
  onSelect(file: File | null): void;
  onRemove?(): void;
}

export function ImageUploader({
  previewUrl,
  fileName,
  disabled,
  uploading = false,
  progress = null,
  uploadStatus = 'idle',
  statusMessage = null,
  onSelect,
  onRemove,
}: ImageUploaderProps) {
  const showRemove = Boolean((previewUrl || fileName) && !uploading);

  function handleRemove() {
    if (onRemove) onRemove();
    else onSelect(null);
  }

  return (
    <div className="image-uploader">
      <div className="image-preview">
        {previewUrl ? (
          <img src={previewUrl} alt="Selected preview" />
        ) : (
          <span className="image-placeholder">
            <ImagePlus size={26} aria-hidden="true" />
            No image
          </span>
        )}
      </div>
      <div className="image-controls">
        <div className="image-actions">
          <label
            className={`btn btn-ghost btn-sm upload-button${disabled || uploading ? ' is-disabled' : ''}`}
          >
            {uploading
              ? 'Uploading…'
              : previewUrl
                ? 'Replace image'
                : 'Upload Image'}
            <input
              type="file"
              accept={ACCEPTED_IMAGE_TYPES.join(',')}
              disabled={disabled || uploading}
              aria-label="Image file"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                if (file) onSelect(file);
                event.target.value = '';
              }}
            />
          </label>
          {showRemove && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={disabled}
              onClick={handleRemove}
            >
              <X size={14} aria-hidden="true" />
              Remove
            </button>
          )}
        </div>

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

        <p className="hint">
          {fileName ?? 'JPG, JPEG, PNG or WebP · 5 MB maximum'}
        </p>
      </div>
    </div>
  );
}
