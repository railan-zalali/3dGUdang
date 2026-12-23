export type MapObjectType = 'rack' | 'pallet' | 'floor_zone' | 'landmark';

export interface Warehouse {
  id: string;
  name: string;
  width_m: number;
  length_m: number;
}

export interface MapObject {
  id: string;
  warehouse_id: string;
  type: MapObjectType;
  name: string;
  visual_note: string;
  color: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: 0 | 90;
  levels_count: number;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  unit: string;
  tag: string;
  active_ingredients: string;
  image_url: string;
  object_id: string | null;
  level_number: number | null;
  updated_at?: string;
}

export interface NetworkInfo {
  lanUrls: string[];
  port: number;
  totalProducts: number;
  mappedProducts: number;
  unmappedProducts: number;
}

export interface ImageCacheStatus {
  totalUrls: number;
  cachedCount: number;
}
