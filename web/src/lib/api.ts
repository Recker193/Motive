/**
 * Thin typed fetch wrapper for the two local services.
 *
 * - Backend (Python/FastAPI, port 8000): routes under `/api/v1`. Errors look
 *   like `{"detail": "...", "code": "..."}`.
 * - Engine (Rust, port 8787): reached through `/engine`, prefix stripped by the
 *   Vite dev proxy. Errors look like
 *   `{"error": {"code": "...", "message": "...", "details": {...}}}`.
 *
 * Both shapes are normalised into `ApiError` so the UI can just show
 * `error.message`. Requests never throw anything that is not an `ApiError`.
 */

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "/api/v1";
const ENGINE_BASE = (import.meta.env.VITE_ENGINE_BASE_URL as string | undefined) ?? "/engine";

export const API_BASE_URL = API_BASE;
export const ENGINE_BASE_URL = ENGINE_BASE;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

/**
 * Bearer token: in memory, mirrored to sessionStorage (this tab only, never localStorage) under
 * the same key the account pages use, so one sign-in covers the whole app including /app/suite.
 */
const TOKEN_KEY = "motive:auth-token:v1";
let authToken: string | null = null;
try {
  authToken = sessionStorage.getItem(TOKEN_KEY);
} catch {
  // storage blocked: the token stays in memory only
}

export function setAuthToken(token: string | null): void {
  authToken = token;
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // storage blocked: memory only
  }
}

export function getAuthToken(): string | null {
  return authToken;
}

type BackendErrorBody = {
  code?: unknown;
  message?: unknown;
  detail?: unknown;
  error?: { code?: unknown; message?: unknown; details?: unknown };
};

function isEngineUrl(url: string): boolean {
  return url.startsWith(ENGINE_BASE);
}

function unreachable(url: string): ApiError {
  const where = isEngineUrl(url)
    ? "The Rust engine is not reachable on port 8787 — start it and check http://127.0.0.1:8787/health."
    : "The backend is not reachable on port 8000 — start it and try again.";
  return new ApiError(0, "network_error", `${where} (${url})`);
}

async function toApiError(response: Response): Promise<ApiError> {
  let body: BackendErrorBody = {};
  try {
    body = (await response.json()) as BackendErrorBody;
  } catch {
    // Empty or non-JSON body: fall back to the status text.
  }
  const engineError = body.error;
  const code =
    (typeof engineError?.code === "string" && engineError.code) ||
    (typeof body.code === "string" && body.code) ||
    `http_${response.status}`;
  const message =
    (typeof engineError?.message === "string" && engineError.message) ||
    (typeof body.message === "string" && body.message) ||
    (typeof body.detail === "string" && body.detail) ||
    response.statusText ||
    "Request failed";
  return new ApiError(response.status, code, message);
}

async function request<T>(url: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw unreachable(url);
  }
  if (!response.ok) {
    throw await toApiError(response);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

function authHeaders(): Record<string, string> {
  return authToken ? { Authorization: `Bearer ${authToken}` } : {};
}

export async function apiJson<T>(
  path: string,
  init: RequestInit & { json?: unknown } = {},
): Promise<T> {
  const { json, headers, ...rest } = init;
  return request<T>(`${API_BASE}${path}`, {
    ...rest,
    headers: {
      ...(json === undefined ? {} : { "Content-Type": "application/json" }),
      ...authHeaders(),
      ...(headers as Record<string, string> | undefined),
    },
    body: json === undefined ? rest.body : JSON.stringify(json),
  });
}

async function engineJson<T>(path: string, json: unknown): Promise<T> {
  return request<T>(`${ENGINE_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(json),
  });
}

/* ------------------------------------------------------------------ types */

export type ProjectType = "image" | "music" | "video" | "mixed";

export interface Project {
  id: number;
  owner_id: number;
  title: string;
  description: string;
  type: ProjectType;
  created_at: string;
  updated_at: string;
}

export type AssetKind = "image" | "audio" | "video" | "text";
export type AssetSource = "upload" | "generated";
export type AssetOrigin = "artist" | "ai" | "engine";

export interface Asset {
  id: number;
  project_id: number;
  owner_id: number;
  parent_asset_id: number | null;
  origin: AssetOrigin;
  kind: AssetKind;
  filename: string;
  path: string;
  mime_type: string;
  size_bytes: number;
  source: AssetSource;
  prompt: string | null;
  created_at: string;
  /** Present on /generate/image: true when a provider drew it, false for the mock. */
  ai_generated?: boolean;
  provider?: string;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
}

export interface EngineAnimateBlock {
  dx?: number;
  dy?: number;
  scale?: number;
  opacity?: number;
  start?: number;
  end?: number;
}

export interface EngineGradient {
  to: string;
  angle?: number;
  kind?: "linear" | "radial";
}

export interface EngineTexture {
  kind: "stripes" | "dots" | "grid" | "checker" | "noise";
  color: string;
  opacity?: number;
  scale?: number;
  angle?: number;
  /** Draw only the pattern, with no fill underneath. */
  overlay?: boolean;
}

/** Editor-only flags; hidden layers are left out of every render and export. */
export interface LayerFlags {
  hidden?: boolean;
  locked?: boolean;
}

export interface EngineRectLayer extends LayerFlags {
  type: "shape";
  shape: "rect" | "ellipse" | "polygon";
  /** For polygons: contours of [x, y] in 0..1 box coordinates, filled even-odd. */
  path?: [number, number][][];
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  opacity?: number;
  to_opacity?: number;
  gradient?: EngineGradient;
  texture?: EngineTexture;
  rotation?: number;
  animate?: EngineAnimateBlock;
}

export interface EngineImageLayer extends LayerFlags {
  type: "image";
  image: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fit?: "fill" | "cover";
  filter?: string;
  zoom?: number;
  grade?: EngineGrade;
  rotation?: number;
  animate?: EngineAnimateBlock;
}

export interface EngineGrade {
  exposure?: number;
  contrast?: number;
  saturation?: number;
  temperature?: number;
  vignette?: number;
}

export interface EngineTextLayer extends LayerFlags {
  type: "text";
  text: string;
  x: number;
  y: number;
  size: number;
  color: string;
  rotation?: number;
  animate?: EngineAnimateBlock;
}

export type EngineLayer = EngineRectLayer | EngineImageLayer | EngineTextLayer;

export interface EngineRenderRequest {
  width: number;
  height: number;
  background: string;
  layers: EngineLayer[];
}

export interface EngineRenderResponse {
  image: string;
  width: number;
  height: number;
}

export interface EnginePaletteResponse {
  colors: string[];
}

export interface EngineAnimateRequest {
  render: EngineRenderRequest;
  frames: number;
  fps: number;
}

export interface EngineAnimateResponse {
  image: string;
  width: number;
  height: number;
  frames: number;
  fps: number;
}

export interface EngineHealth {
  status: string;
  version: string;
}

/* -------------------------------------------------------------- backend */

export async function login(username: string, password: string): Promise<LoginResponse> {
  const response = await apiJson<LoginResponse>("/auth/login", {
    method: "POST",
    json: { username, password },
  });
  setAuthToken(response.access_token);
  return response;
}

export async function register(input: {
  username: string;
  email: string;
  password: string;
  display_name?: string;
}): Promise<void> {
  await apiJson<unknown>("/auth/register", { method: "POST", json: input });
}

/** Permanently deletes the signed-in account and all its data (password re-checked server-side). */
export async function deleteAccount(password: string): Promise<void> {
  await apiJson<void>("/users/me", { method: "DELETE", json: { password } });
  setAuthToken(null);
}

/** Validates the stored token; rejects when it is missing, expired or revoked. */
export async function currentUser(): Promise<{ username?: string }> {
  return apiJson<{ username?: string }>("/auth/me", { method: "GET" });
}

export async function createProject(input: {
  title: string;
  description: string;
  type?: ProjectType;
}): Promise<Project> {
  return apiJson<Project>("/projects", {
    method: "POST",
    json: { type: "mixed", ...input },
  });
}

export async function generateImage(projectId: number, prompt: string): Promise<Asset> {
  const key = getAiKey();
  return apiJson<Asset>("/generate/image", {
    method: "POST",
    json: { project_id: projectId, prompt },
    headers: key ? { "X-Motive-AI-Key": key } : {},
  });
}

export async function generateMusic(
  projectId: number,
  prompt: string,
  options: Record<string, unknown> = {},
): Promise<Asset> {
  return apiJson<Asset>("/generate/music", {
    method: "POST",
    json: { project_id: projectId, prompt, options },
  });
}

export async function uploadAsset(
  projectId: number,
  file: File,
  origin: "artist" | "engine" = "artist",
  parentAssetId: number | null = null,
): Promise<Asset> {
  const form = new FormData();
  form.append("file", file);
  form.append("origin", origin);
  if (parentAssetId !== null) {
    form.append("parent_asset_id", String(parentAssetId));
  }
  return request<Asset>(`${API_BASE}/projects/${projectId}/assets`, {
    method: "POST",
    headers: authHeaders(),
    body: form,
  });
}

/** SVG source is stored as text; the upload route does not accept .svg files. */
export async function uploadTextAsset(
  projectId: number,
  input: {
    filename: string;
    content: string;
    parentAssetId: number | null;
  },
): Promise<Asset> {
  return apiJson<Asset>(`/projects/${projectId}/assets/text`, {
    method: "POST",
    json: {
      filename: input.filename,
      content: input.content,
      parent_asset_id: input.parentAssetId,
    },
  });
}

/**
 * Asset files are owner-only unless published, and `<img src>` cannot send an
 * Authorization header, so the file is fetched with the token and handed to the
 * <img> as an object URL. Callers own the URL and should revoke it.
 */
export async function fetchAssetBlob(assetId: number): Promise<Blob> {
  let response: Response;
  const url = `${API_BASE}/assets/${assetId}/file`;
  try {
    response = await fetch(url, { headers: authHeaders() });
  } catch {
    throw unreachable(url);
  }
  if (!response.ok) {
    throw await toApiError(response);
  }
  return response.blob();
}

export async function fetchAssetObjectUrl(assetId: number): Promise<string> {
  return URL.createObjectURL(await fetchAssetBlob(assetId));
}

/* ----------------------------------------------------------- subscription */

export interface Plan {
  id: number;
  name: string;
  display_name: string;
  price_monthly: number;
  features: string[];
}

export interface Subscription {
  id: number;
  user_id: number;
  plan_id: number;
  status: string;
  started_at: string;
  cancelled_at: string | null;
  plan: Plan;
}

export async function getPlans(): Promise<Plan[]> {
  return apiJson<Plan[]>("/plans", { method: "GET" });
}

export async function getSubscription(): Promise<Subscription | null> {
  return apiJson<Subscription | null>("/subscription", { method: "GET" });
}

export async function checkoutSubscription(planId: number): Promise<Subscription> {
  return apiJson<Subscription>("/subscription/checkout", {
    method: "POST",
    json: { plan_id: planId },
  });
}

export async function cancelSubscription(): Promise<Subscription> {
  return apiJson<Subscription>("/subscription/cancel", { method: "POST" });
}

/* --------------------------------------------------------------- engine */

// shortcut: frontend calls engine directly until backend /render exists
export async function enginePalette(image: string, count = 5): Promise<string[]> {
  const response = await engineJson<EnginePaletteResponse>("/v1/palette", { image, count });
  return response.colors;
}

// shortcut: frontend calls engine directly until backend /render exists
export async function engineRender(
  payload: EngineRenderRequest,
): Promise<EngineRenderResponse> {
  return engineJson<EngineRenderResponse>("/v1/render", payload);
}

export async function engineAnimate(
  payload: EngineAnimateRequest,
): Promise<EngineAnimateResponse> {
  return engineJson<EngineAnimateResponse>("/v1/animate", payload);
}

export async function engineHealth(): Promise<EngineHealth> {
  return request<EngineHealth>(`${ENGINE_BASE}/health`, { method: "GET" });
}

export interface ServiceProbe {
  api: boolean;
  engine: boolean;
}

async function isReachable(url: string): Promise<boolean> {
  try {
    await fetch(url, { headers: authHeaders() });
    return true;
  } catch {
    return false;
  }
}

/** True for a service that answered at all (even with 401), false only when down. */
export async function probeServices(): Promise<ServiceProbe> {
  const [api, engine] = await Promise.all([
    isReachable(`${API_BASE}/projects`),
    isReachable(`${ENGINE_BASE}/health`),
  ]);
  return { api, engine };
}

export async function engineSvg(payload: EngineRenderRequest): Promise<{ svg: string }> {
  return engineJson<{ svg: string }>("/v1/svg", payload);
}

/** Content automation: `{{key}}` placeholders in the template are filled from each row. */
export async function engineBatch(
  template: unknown,
  rows: Record<string, string>[],
): Promise<{ images: EngineRenderResponse[] }> {
  return engineJson<{ images: EngineRenderResponse[] }>("/v1/batch", { template, rows });
}

/** Seeded poster variants: one brief and a seed give differently composed posters. */
export interface EngineVariantsRequest {
  title: string;
  subtitle?: string;
  details?: string;
  palette?: string[];
  /** Hero photo, base64. */
  image?: string;
  seed: number;
  count: number;
  width?: number;
  height?: number;
}

export interface EngineVariant {
  index: number;
  seed: number;
  layout: string;
  colors: { background: string; accent: string; ink: string };
  /** A render request; the hero photo appears as the string `heroPlaceholder`. */
  document: EngineRenderRequest;
  /** PNG, base64. */
  image: string;
}

/** Union, intersect, difference (a minus b) or xor of two outlines in canvas pixels. */
export async function engineBoolean(
  op: "union" | "intersect" | "difference" | "xor",
  a: [number, number][][],
  b: [number, number][][],
): Promise<[number, number][][]> {
  const out = await engineJson<{ path: [number, number][][] }>("/v1/boolean", { op, a, b });
  return out.path;
}

export async function engineVariants(
  payload: EngineVariantsRequest,
): Promise<{ seed: number; heroPlaceholder: string; variants: EngineVariant[] }> {
  const out = await engineJson<{
    seed: number;
    hero_placeholder: string;
    variants: EngineVariant[];
  }>("/v1/variants", { ...payload, render: true });
  return { seed: out.seed, heroPlaceholder: out.hero_placeholder, variants: out.variants };
}

/* ------------------------------------------------------------------- AI */

const AI_KEY_STORAGE = "motive.aiKey";

/**
 * The user's own AI key, kept in this browser's localStorage (local-first app) and sent
 * only to our backend, per request. The backend never stores or logs it.
 */
export function getAiKey(): string {
  return localStorage.getItem(AI_KEY_STORAGE) ?? "";
}

export function setAiKey(key: string): void {
  if (key.trim()) localStorage.setItem(AI_KEY_STORAGE, key.trim());
  else localStorage.removeItem(AI_KEY_STORAGE);
}

export interface AiConcept {
  title: string;
  moodWords: string[];
  composition: string;
  colorDirection: string;
  provider: string;
  model: string;
}

export async function generateConcept(brief: string): Promise<AiConcept> {
  const key = getAiKey();
  return apiJson<AiConcept>("/generate/concept", {
    method: "POST",
    json: { brief },
    headers: key ? { "X-Motive-AI-Key": key } : {},
  });
}

export async function aiStatus(): Promise<{ server_key: boolean; model: string }> {
  return apiJson<{ server_key: boolean; model: string }>("/settings/ai", { method: "GET" });
}

export interface AiAssistResponse<T> {
  summary: string;
  document: T;
  model: string;
}

/** AI co-pilot: Claude edits the app's document; the caller validates and applies it. */
export async function aiAssist<T>(
  studio: "vector" | "scene" | "video" | "promo",
  instruction: string,
  document: unknown,
): Promise<AiAssistResponse<T>> {
  const key = getAiKey();
  return apiJson<AiAssistResponse<T>>("/ai/assist", {
    method: "POST",
    json: { studio, instruction, document },
    headers: key ? { "X-Motive-AI-Key": key } : {},
  });
}

/* -------------------------------------------------------------- blender */

const BLENDER_BASE = (import.meta.env.VITE_BLENDER_BASE_URL as string | undefined) ?? "/blender";
const BRIDGE_TOKEN_STORAGE = "motive.blenderToken";

export function getBridgeToken(): string {
  return localStorage.getItem(BRIDGE_TOKEN_STORAGE) ?? "";
}

export function setBridgeToken(token: string): void {
  if (token.trim()) localStorage.setItem(BRIDGE_TOKEN_STORAGE, token.trim());
  else localStorage.removeItem(BRIDGE_TOKEN_STORAGE);
}

export interface BlenderStatus {
  blender: string;
  file: string;
  scene: string;
  auth_required: boolean;
}

export interface BlenderSceneObject {
  name: string;
  type: string;
  motive: boolean;
  location: [number, number, number];
  rotation_deg: [number, number, number];
  scale: [number, number, number];
  color: string | null;
  selected: boolean;
  kind?: string;
  energy?: number;
}

export interface BlenderScene {
  objects: BlenderSceneObject[];
  world_color: string;
  timeline?: {
    frame_current: number;
    frame_start: number;
    frame_end: number;
    fps: number;
  };
  camera?: {
    name: string;
    location: [number, number, number];
    rotation_deg: [number, number, number];
  };
}

export type BlenderPrimitiveKind = "cube" | "sphere" | "plane" | "cylinder" | "cone";
export type BlenderLightKind = "point" | "sun" | "area";

export type BlenderOp =
  | {
      op: "add_primitive";
      kind: BlenderPrimitiveKind;
      name?: string;
      location?: [number, number, number];
      rotation_deg?: [number, number, number];
      scale?: [number, number, number];
      color?: string;
    }
  | {
      op: "set_transform";
      name: string;
      location?: [number, number, number];
      rotation_deg?: [number, number, number];
      scale?: [number, number, number];
    }
  | { op: "set_color"; name: string; color: string }
  | {
      op: "add_light";
      kind: BlenderLightKind;
      name?: string;
      location: [number, number, number];
      rotation_deg?: [number, number, number];
      energy: number;
      color?: string;
    }
  | { op: "delete"; name: string }
  | { op: "select"; names: string[] }
  | { op: "set_world_color"; color: string }
  | { op: "set_camera"; location: [number, number, number]; rotation_deg: [number, number, number] }
  | { op: "set_frame"; frame: number }
  | { op: "set_frame_range"; start: number; end: number; fps?: number }
  | {
      op: "set_keyframe";
      name: string;
      frame: number;
      location?: [number, number, number];
      rotation_deg?: [number, number, number];
      scale?: [number, number, number];
    };

export interface BlenderOpsResult {
  ok: boolean;
  applied: unknown[];
  errors: { index: number; op: string | null; status: number; error: string }[];
}

export interface BlenderRenderRequest {
  width?: number;
  height?: number;
  samples?: number;
  engine?: "EEVEE" | "WORKBENCH";
}

export interface BlenderRenderResponse {
  png_base64: string;
  width: number;
  height: number;
}

async function blenderRequest<T>(
  path: string,
  init: RequestInit & { json?: unknown; withAuth?: boolean } = {},
): Promise<T> {
  const { json, headers, withAuth = true, ...rest } = init;
  const token = withAuth ? getBridgeToken() : "";
  let response: Response;
  try {
    response = await fetch(`${BLENDER_BASE}${path}`, {
      ...rest,
      headers: {
        ...(json === undefined ? {} : { "Content-Type": "application/json" }),
        ...(token ? { "X-Motive-Token": token } : {}),
        ...(headers as Record<string, string> | undefined),
      },
      body: json === undefined ? rest.body : JSON.stringify(json),
    });
  } catch {
    throw new ApiError(
      0,
      "blender_unreachable",
      "Blender bridge is not reachable on port 8788. Enable Motive Bridge in Blender and click Start.",
    );
  }
  if (!response.ok) {
    let msg = response.statusText || "Blender request failed";
    try {
      const errBody = (await response.json()) as { error?: unknown };
      if (typeof errBody.error === "string") msg = errBody.error;
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiError(response.status, `blender_${response.status}`, msg);
  }
  return (await response.json()) as T;
}

export async function blenderStatus(): Promise<BlenderStatus> {
  return blenderRequest<BlenderStatus>("/v1/status", { method: "GET", withAuth: false });
}

export async function blenderScene(): Promise<BlenderScene> {
  return blenderRequest<BlenderScene>("/v1/scene", { method: "GET" });
}

export async function blenderOps(ops: BlenderOp[]): Promise<BlenderOpsResult> {
  return blenderRequest<BlenderOpsResult>("/v1/ops", {
    method: "POST",
    json: { ops },
  });
}

export async function blenderRender(
  payload: BlenderRenderRequest = {},
): Promise<BlenderRenderResponse> {
  return blenderRequest<BlenderRenderResponse>("/v1/render", {
    method: "POST",
    json: payload,
  });
}

export async function blenderViewport(): Promise<BlenderRenderResponse> {
  return blenderRequest<BlenderRenderResponse>("/v1/viewport", { method: "GET" });
}

export async function blenderSnapshot(): Promise<{ ok: boolean; count: number }> {
  return blenderRequest<{ ok: boolean; count: number }>("/v1/snapshot", { method: "POST" });
}

export async function blenderRestore(): Promise<{ ok: boolean; restored: number }> {
  return blenderRequest<{ ok: boolean; restored: number }>("/v1/restore", { method: "POST" });
}

/* ------------------------------------- poster check, size pack, kits, plugins */

export interface PosterIssue {
  layer: number | null;
  kind: string;
  severity: "error" | "warning";
  message: string;
  fix: string;
}
export interface BrandKit {
  id: string;
  name: string;
  palette: string[];
  roles?: string[];
  builtin?: boolean;
  accent?: string | null;
  subaccent?: string | null;
  background?: string | null;
  ink?: string | null;
}
export interface SizedPoster {
  name: string;
  width: number;
  height: number;
  document: EngineRenderRequest;
  image?: string;
}

async function engineGet<T>(path: string): Promise<T> {
  return request<T>(`${ENGINE_BASE}${path}`, { method: "GET" });
}

export const engineCheck = (render: EngineRenderRequest) =>
  engineJson<{ ok: boolean; issues: PosterIssue[] }>("/v1/check", render);

export const engineResize = (render: EngineRenderRequest, targets?: { name: string; width: number; height: number }[]) =>
  engineJson<{ sizes: SizedPoster[] }>("/v1/resize", { render, targets, png: true });

export const engineKitApply = (kit: string, render: EngineRenderRequest) =>
  engineJson<{ render: EngineRenderRequest }>("/v1/kits/apply", { kit, render }).then((r) => r.render);

export const engineKits = () => engineGet<{ kits: BrandKit[] }>("/v1/kits").then((r) => r.kits);

export const enginePlugins = () =>
  engineGet<{ plugins: { id: string; name: string; description?: string }[] }>("/v1/plugins").then((r) => r.plugins);

export const enginePluginSend = (id: string, render: EngineRenderRequest) =>
  engineJson<{ delivered: boolean; status: number }>(`/v1/plugins/${encodeURIComponent(id)}/send`, { render });
