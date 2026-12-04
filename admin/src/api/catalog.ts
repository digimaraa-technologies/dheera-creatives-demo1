import type {
  CatalogInput,
  CatalogItem,
  CatalogKind,
  CatalogQuery,
  Paginated,
  ReorderItem,
  UploadedImage,
} from '../types';
import { apiRequest, toQuery, uploadWithProgress } from './client';

export const catalogApi = {
  list(kind: CatalogKind, query: CatalogQuery): Promise<Paginated<CatalogItem>> {
    return apiRequest(`/api/admin/${kind}${toQuery(query)}`);
  },
  get(kind: CatalogKind, id: string): Promise<CatalogItem> {
    return apiRequest(`/api/admin/${kind}/${id}`);
  },
  create(kind: CatalogKind, input: CatalogInput): Promise<CatalogItem> {
    return apiRequest(`/api/admin/${kind}`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  update(kind: CatalogKind, id: string, input: Partial<CatalogInput>): Promise<CatalogItem> {
    return apiRequest(`/api/admin/${kind}/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },
  remove(kind: CatalogKind, id: string): Promise<{ success: true }> {
    return apiRequest(`/api/admin/${kind}/${id}`, { method: 'DELETE' });
  },
  reorder(
    kind: CatalogKind,
    items: ReorderItem[],
  ): Promise<{ success: true; updated: number }> {
    return apiRequest(`/api/admin/${kind}/reorder`, {
      method: 'PATCH',
      body: JSON.stringify({ items }),
    });
  },
  uploadStatus(): Promise<{ enabled: boolean }> {
    return apiRequest('/api/admin/uploads/status');
  },
  upload(
    kind: CatalogKind,
    file: File,
    onProgress?: (percent: number) => void,
  ): Promise<UploadedImage> {
    const body = new FormData();
    body.append('image', file);
    if (onProgress) {
      return uploadWithProgress(`/api/admin/uploads/${kind}`, body, onProgress);
    }
    return apiRequest(`/api/admin/uploads/${kind}`, { method: 'POST', body });
  },
  deleteUpload(kind: CatalogKind, imagePublicId: string): Promise<{ success: true }> {
    return apiRequest(`/api/admin/uploads/${kind}`, {
      method: 'DELETE',
      body: JSON.stringify({ imagePublicId }),
    });
  },
};
