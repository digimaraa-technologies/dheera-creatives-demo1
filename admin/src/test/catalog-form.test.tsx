import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogApi } from '../api/catalog';
import { ApiError } from '../api/client';
import { ToastProvider } from '../hooks/useToast';
import { CatalogFormPage } from '../pages/CatalogFormPage';
import type { CatalogItem } from '../types';

vi.mock('../api/catalog', () => ({
  catalogApi: {
    list: vi.fn(),
    get: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    uploadStatus: vi.fn(),
    upload: vi.fn(),
    deleteUpload: vi.fn(),
  },
}));

const get = vi.mocked(catalogApi.get);
const create = vi.mocked(catalogApi.create);
const update = vi.mocked(catalogApi.update);
const uploadStatus = vi.mocked(catalogApi.uploadStatus);
const upload = vi.mocked(catalogApi.upload);
const deleteUpload = vi.mocked(catalogApi.deleteUpload);

const PRODUCT: CatalogItem = {
  id: 'product-1',
  name: 'Silk Aari Blouse',
  slug: 'silk-aari-blouse',
  description: 'Hand-embroidered blouse',
  category: 'Blouses',
  imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/dheera/products/old-id.png',
  imagePublicId: 'dheera/products/00000000-0000-0000-0000-000000000001',
  imageFilename: null,
  price: 1250.5,
  displayOrder: 2,
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function renderForm(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <ToastProvider>
        <Routes>
          <Route path="/products/new" element={<CatalogFormPage kind="products" />} />
          <Route path="/products/:id/edit" element={<CatalogFormPage kind="products" />} />
          <Route path="/products" element={<div>Product list</div>} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  uploadStatus.mockResolvedValue({ enabled: true });
  deleteUpload.mockResolvedValue({ success: true });
});

describe('catalogue form', () => {
  it('generates a slug from the name', async () => {
    const user = userEvent.setup();
    renderForm('/products/new');

    await user.type(screen.getByLabelText('Name'), 'Silk Aari Blouse');

    expect(screen.getByLabelText('URL slug')).toHaveValue('silk-aari-blouse');
  });

  it('keeps a manually edited slug', async () => {
    const user = userEvent.setup();
    renderForm('/products/new');

    await user.type(screen.getByLabelText('URL slug'), 'custom-slug');
    await user.type(screen.getByLabelText('Name'), 'Another name');

    expect(screen.getByLabelText('URL slug')).toHaveValue('custom-slug');
  });

  it('validates required fields and the image', async () => {
    const user = userEvent.setup();
    renderForm('/products/new');

    await user.click(screen.getByRole('button', { name: 'Create product' }));

    expect(screen.getByText('Name is required.')).toBeInTheDocument();
    expect(screen.getByText('Description is required.')).toBeInTheDocument();
    expect(screen.getByText('Category is required.')).toBeInTheDocument();
    expect(screen.getByText('Choose an image.')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it('uploads immediately to Cloudinary with progress feedback, then creates the record', async () => {
    upload.mockImplementation(async (_kind, _file, onProgress) => {
      onProgress?.(50);
      onProgress?.(100);
      return {
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/dheera/products/new.png',
        imagePublicId: 'dheera/products/00000000-0000-0000-0000-000000000002',
      };
    });
    create.mockResolvedValue({ ...PRODUCT, name: 'Silk Aari Blouse' });
    const user = userEvent.setup();
    renderForm('/products/new');

    const file = new File(['image-bytes'], 'photo.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Image file'), file);

    expect(await screen.findByText('Image uploaded successfully.')).toBeInTheDocument();
    expect(upload).toHaveBeenCalledWith('products', file, expect.any(Function));

    await user.type(screen.getByLabelText('Name'), 'Silk Aari Blouse');
    await user.type(screen.getByLabelText('Description'), 'Hand-embroidered blouse');
    await user.type(screen.getByLabelText('Category'), 'Blouses');
    await user.click(screen.getByRole('button', { name: 'Create product' }));

    expect(await screen.findByText('Product list')).toBeInTheDocument();
    expect(create).toHaveBeenCalledWith(
      'products',
      expect.objectContaining({
        name: 'Silk Aari Blouse',
        slug: 'silk-aari-blouse',
        description: 'Hand-embroidered blouse',
        category: 'Blouses',
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/dheera/products/new.png',
        imagePublicId: 'dheera/products/00000000-0000-0000-0000-000000000002',
        isActive: true,
      }),
    );
  });

  it('rejects unsupported image types and oversized files before uploading', async () => {
    const user = userEvent.setup({ applyAccept: false });
    renderForm('/products/new');

    const svg = new File(['<svg />'], 'icon.svg', { type: 'image/svg+xml' });
    await user.upload(screen.getByLabelText('Image file'), svg);
    expect(screen.getByText('Use a JPG, JPEG, PNG or WebP image.')).toBeInTheDocument();

    const oversized = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'huge.png', {
      type: 'image/png',
    });
    await user.upload(screen.getByLabelText('Image file'), oversized);
    expect(screen.getByText('Images must be 5 MB or smaller.')).toBeInTheDocument();
    expect(upload).not.toHaveBeenCalled();
  });

  it('shows upload error feedback and refuses to save an invalid image', async () => {
    upload.mockRejectedValue(new ApiError('Cloudinary upload failed', 502));
    const user = userEvent.setup();
    renderForm('/products/new');

    const file = new File(['image-bytes'], 'photo.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Image file'), file);

    expect(await screen.findByText('Cloudinary upload failed')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Name'), 'Silk Aari Blouse');
    await user.type(screen.getByLabelText('Description'), 'Hand-embroidered blouse');
    await user.type(screen.getByLabelText('Category'), 'Blouses');
    await user.click(screen.getByRole('button', { name: 'Create product' }));

    expect(screen.getByText('Choose an image.')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it('allows removing an unsaved uploaded image and cleans it up', async () => {
    upload.mockResolvedValue({
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/dheera/products/temp.png',
      imagePublicId: 'dheera/products/00000000-0000-0000-0000-000000000009',
    });
    const user = userEvent.setup();
    renderForm('/products/new');

    const file = new File(['image-bytes'], 'photo.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Image file'), file);
    expect(await screen.findByText('Image uploaded successfully.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remove' }));

    expect(deleteUpload).toHaveBeenCalledWith(
      'products',
      'dheera/products/00000000-0000-0000-0000-000000000009',
    );
    expect(screen.getByText('No image')).toBeInTheDocument();
  });

  it('loads an existing record and keeps its Cloudinary image on update', async () => {
    get.mockResolvedValue(PRODUCT);
    update.mockResolvedValue(PRODUCT);
    const user = userEvent.setup();
    renderForm('/products/product-1/edit');

    await screen.findByRole('heading', { name: 'Edit product' });
    expect(screen.getByLabelText('Name')).toHaveValue('Silk Aari Blouse');

    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(update).toHaveBeenCalled());
    expect(update).toHaveBeenCalledWith(
      'products',
      'product-1',
      expect.objectContaining({
        name: 'Silk Aari Blouse',
        imageUrl: PRODUCT.imageUrl,
        imagePublicId: PRODUCT.imagePublicId,
      }),
    );
    expect(upload).not.toHaveBeenCalled();
    expect(await screen.findByText('Product list')).toBeInTheDocument();
  });

  it('warns upfront and disables creation when Cloudinary is not configured', async () => {
    uploadStatus.mockResolvedValue({ enabled: false });
    renderForm('/products/new');

    expect(
      await screen.findByText(/Cloudinary image storage is not configured/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create product' })).toBeDisabled();
    expect(screen.getByLabelText('Image file')).toBeDisabled();
  });

  it('displays * Required and Optional indicators accurately on create and edit forms', async () => {
    renderForm('/products/new');

    expect(await screen.findAllByText('* Required')).toHaveLength(4);
    expect(screen.getAllByText('Optional')).toHaveLength(4);

    get.mockResolvedValue(PRODUCT);
    renderForm('/products/product-1/edit');
    await screen.findByRole('heading', { name: 'Edit product' });
    expect(screen.getAllByText('* Required').length).toBeGreaterThanOrEqual(4);
    expect(screen.getAllByText('Optional').length).toBeGreaterThanOrEqual(4);
  });

  it('supports uploading multiple images, changing primary, reordering, replacing, and saving ordered gallery', async () => {
    const fileA = new File(['a'], 'a.png', { type: 'image/png' });
    const fileB = new File(['b'], 'b.png', { type: 'image/png' });
    const fileC = new File(['c'], 'c.png', { type: 'image/png' });

    upload
      .mockResolvedValueOnce({
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/dheera/products/a.png',
        imagePublicId: 'dheera/products/00000000-0000-0000-0000-000000000011',
      })
      .mockResolvedValueOnce({
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/dheera/products/b.png',
        imagePublicId: 'dheera/products/00000000-0000-0000-0000-000000000012',
      })
      .mockResolvedValueOnce({
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/dheera/products/c.png',
        imagePublicId: 'dheera/products/00000000-0000-0000-0000-000000000013',
      });
    create.mockResolvedValue(PRODUCT);

    const user = userEvent.setup();
    renderForm('/products/new');

    expect(screen.getByText('Product Images')).toBeInTheDocument();
    await user.upload(screen.getByLabelText('Image file'), [fileA, fileB]);
    expect(await screen.findByText('Uploaded 2 images successfully.')).toBeInTheDocument();

    // Select second image as Primary and move it earlier (to index 0).
    await user.click(screen.getByRole('button', { name: 'Set Primary' }));
    await user.click(screen.getByRole('button', { name: 'Move image 2 earlier' }));

    // Replace second image (formerly first image) with fileC; cleans up old unsaved imageA.
    await user.upload(screen.getByLabelText('Replace image 2'), fileC);
    await waitFor(() =>
      expect(deleteUpload).toHaveBeenCalledWith(
        'products',
        'dheera/products/00000000-0000-0000-0000-000000000011',
      ),
    );

    await user.type(screen.getByLabelText('Name'), 'Layered Aari Blouse');
    await user.type(screen.getByLabelText('Description'), 'Rich gallery blouse');
    await user.type(screen.getByLabelText('Category'), 'Bridal Blouses');
    await user.click(screen.getByRole('button', { name: 'Create product' }));

    expect(await screen.findByText('Product list')).toBeInTheDocument();
    expect(create).toHaveBeenCalledWith(
      'products',
      expect.objectContaining({
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/dheera/products/b.png',
        imagePublicId: 'dheera/products/00000000-0000-0000-0000-000000000012',
        images: [
          expect.objectContaining({
            imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/dheera/products/b.png',
            sortOrder: 0,
            isPrimary: true,
          }),
          expect.objectContaining({
            imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/dheera/products/c.png',
            sortOrder: 1,
            isPrimary: false,
          }),
        ],
      }),
    );
  });

  it('loads existing gallery in edit mode and defers persisted Cloudinary deletion until Save', async () => {
    get.mockResolvedValue({
      ...PRODUCT,
      images: [
        {
          id: 'img-a',
          imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/dheera/products/old-id.png',
          imagePublicId: 'dheera/products/00000000-0000-0000-0000-000000000001',
          sortOrder: 0,
          isPrimary: true,
        },
        {
          id: 'img-b',
          imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/dheera/products/second.png',
          imagePublicId: 'dheera/products/00000000-0000-0000-0000-000000000022',
          sortOrder: 1,
          isPrimary: false,
        },
      ],
    });
    update.mockResolvedValue(PRODUCT);

    const user = userEvent.setup();
    renderForm('/products/product-1/edit');
    await screen.findByRole('heading', { name: 'Edit product' });

    const removeButtons = screen.getAllByRole('button', { name: 'Remove' });
    expect(removeButtons).toHaveLength(2);

    // Removing a persisted image must NOT call deleteUpload immediately before Save.
    await user.click(removeButtons[1]);
    expect(deleteUpload).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(update).toHaveBeenCalled());
    expect(update).toHaveBeenCalledWith(
      'products',
      'product-1',
      expect.objectContaining({
        images: [
          expect.objectContaining({
            id: 'img-a',
            isPrimary: true,
            sortOrder: 0,
          }),
        ],
      }),
    );
  });
});
