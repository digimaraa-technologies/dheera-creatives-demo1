export interface Admin {
  id: string;
  username: string;
  email: string;
  createdAt: string;
  updatedAt: string;
}

export type CatalogKind = 'products' | 'services';

export interface ProductImage {
  id: string;
  imageUrl: string;
  imagePublicId?: string | null;
  imageFilename?: string | null;
  sortOrder: number;
  isPrimary: boolean;
}

export interface ProductImageInput {
  id?: string;
  imageUrl: string;
  imagePublicId?: string | null;
  imageFilename?: string | null;
  sortOrder?: number;
  isPrimary?: boolean;
}

export interface CatalogItem {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: string;
  imageUrl: string;
  imagePublicId?: string | null;
  imageFilename: string | null;
  price: number | null;
  displayOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  images?: ProductImage[];
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  categories: string[];
}

export type SortField = 'displayOrder' | 'createdAt' | 'name';
export type SortDir = 'asc' | 'desc';

export interface CatalogQuery {
  page: number;
  pageSize: number;
  search: string;
  category: string;
  isActive: '' | 'true' | 'false';
  sortBy: SortField;
  sortDir: SortDir;
}

export interface CatalogInput {
  name: string;
  slug?: string;
  description: string;
  category: string;
  imageUrl: string;
  imagePublicId?: string | null;
  imageFilename?: string | null;
  images?: ProductImageInput[];
  price?: number | null;
  displayOrder?: number;
  isActive?: boolean;
}

export interface UploadedImage {
  imageUrl: string;
  imagePublicId: string;
  imageFilename?: string | null;
}

export interface ReorderItem {
  id: string;
  displayOrder: number;
}
