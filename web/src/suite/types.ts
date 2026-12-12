/**
 * The contract every Motive app (2D, 3D, video, promo) builds against.
 * Apps share work through the asset shelf; each published asset records who made
 * it (artist, ai or engine) and what it came from, which is the project lineage.
 */

export type AppId = "vector" | "scene" | "video" | "music" | "promo" | "publish" | "settings";

export type Origin = "artist" | "ai" | "engine";

export type AssetKind = "image" | "svg" | "gif" | "video" | "audio" | "model";

export interface SuiteAsset {
  id: string;
  name: string;
  kind: AssetKind;
  /** data: or blob: URL the other apps can load directly. */
  url: string;
  origin: Origin;
  app: AppId;
  /** The asset this one was made from, if any. */
  parentId?: string;
  createdAt: string;
}

export type NewAsset = Omit<SuiteAsset, "id" | "createdAt">;

/** Props every app component receives. */
export interface AppProps {
  /** Everything on the shared shelf, newest last. */
  assets: SuiteAsset[];
  /** Put a finished piece on the shelf so the other apps can use it. */
  publish: (asset: NewAsset) => SuiteAsset;
}
