import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  blenderOps,
  blenderRender,
  blenderRestore,
  blenderScene,
  blenderSnapshot,
  blenderStatus,
  blenderViewport,
  getBridgeToken,
  setBridgeToken,
  type BlenderOp,
  type BlenderPrimitiveKind,
  type BlenderScene,
  type BlenderSceneObject,
} from "../../lib/api";
import { Badge, Button, CHROME, Panel, TextField } from "../../components/suite-ui";
import { Copilot } from "../../suite/Copilot";
import type { AppProps } from "../../suite/types";

type ConnectionState = "disconnected" | "connected" | "not_running" | "bad_token";

interface LogEntry {
  by: "artist" | "ai";
  text: string;
  at: string;
}

interface SceneDocObject {
  name: string;
  type: string;
  kind?: string;
  location: [number, number, number];
  rotation_deg: [number, number, number];
  scale: [number, number, number];
  color?: string | null;
  energy?: number;
}

interface SceneDoc {
  schema: "motive.scene/1";
  world_color: string;
  camera?: {
    location: [number, number, number];
    rotation_deg: [number, number, number];
  };
  objects: SceneDocObject[];
}

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const BASE64_RE = /^[A-Za-z0-9+/=]+$/;

function isVec3(v: unknown): v is [number, number, number] {
  return (
    Array.isArray(v) &&
    v.length === 3 &&
    v.every((n) => typeof n === "number" && Number.isFinite(n))
  );
}

function isSceneDoc(candidate: unknown): candidate is SceneDoc {
  if (!candidate || typeof candidate !== "object") return false;
  const doc = candidate as Record<string, unknown>;
  if (doc.schema !== "motive.scene/1") return false;
  if (typeof doc.world_color !== "string" || !HEX_RE.test(doc.world_color)) return false;
  if (doc.camera !== undefined) {
    if (!doc.camera || typeof doc.camera !== "object") return false;
    const cam = doc.camera as Record<string, unknown>;
    if (!isVec3(cam.location) || !isVec3(cam.rotation_deg)) return false;
  }
  if (!Array.isArray(doc.objects)) return false;
  return doc.objects.every((item) => {
    if (!item || typeof item !== "object") return false;
    const o = item as Record<string, unknown>;
    if (typeof o.name !== "string" || !o.name.trim() || o.name.length > 64) return false;
    if (!isVec3(o.location) || !isVec3(o.rotation_deg) || !isVec3(o.scale)) return false;
    if (o.color !== undefined && o.color !== null) {
      if (typeof o.color !== "string" || !HEX_RE.test(o.color)) return false;
    }
    return true;
  });
}

function vec3Equal(a: [number, number, number], b: [number, number, number]): boolean {
  return (
    Math.abs(a[0] - b[0]) < 1e-3 &&
    Math.abs(a[1] - b[1]) < 1e-3 &&
    Math.abs(a[2] - b[2]) < 1e-3
  );
}

function diffSceneToOps(current: SceneDoc, next: SceneDoc): BlenderOp[] {
  const ops: BlenderOp[] = [];
  if (current.world_color.toUpperCase() !== next.world_color.toUpperCase()) {
    ops.push({ op: "set_world_color", color: next.world_color });
  }
  if (
    next.camera &&
    (!current.camera ||
      !vec3Equal(current.camera.location, next.camera.location) ||
      !vec3Equal(current.camera.rotation_deg, next.camera.rotation_deg))
  ) {
    ops.push({
      op: "set_camera",
      location: next.camera.location,
      rotation_deg: next.camera.rotation_deg,
    });
  }

  const currentMap = new Map(current.objects.map((o) => [o.name, o]));
  const nextMap = new Map(next.objects.map((o) => [o.name, o]));

  for (const prev of current.objects) {
    if (!nextMap.has(prev.name)) {
      ops.push({ op: "delete", name: prev.name });
    }
  }

  for (const target of next.objects) {
    const prev = currentMap.get(target.name);
    if (!prev) {
      const isLight =
        target.type === "LIGHT" ||
        target.kind === "point" ||
        target.kind === "sun" ||
        target.kind === "area";
      if (isLight) {
        const lightKind =
          target.kind === "sun" || target.kind === "area" ? target.kind : "point";
        ops.push({
          op: "add_light",
          kind: lightKind,
          name: target.name,
          location: target.location,
          rotation_deg: target.rotation_deg,
          energy: typeof target.energy === "number" ? target.energy : 300,
          color: target.color ?? "#FFFFFF",
        });
      } else {
        const primKind: BlenderPrimitiveKind =
          target.kind === "sphere" ||
          target.kind === "plane" ||
          target.kind === "cylinder" ||
          target.kind === "cone"
            ? target.kind
            : "cube";
        ops.push({
          op: "add_primitive",
          kind: primKind,
          name: target.name,
          location: target.location,
          rotation_deg: target.rotation_deg,
          scale: target.scale,
          color: target.color ?? undefined,
        });
      }
      continue;
    }

    if (
      !vec3Equal(prev.location, target.location) ||
      !vec3Equal(prev.rotation_deg, target.rotation_deg) ||
      !vec3Equal(prev.scale, target.scale)
    ) {
      ops.push({
        op: "set_transform",
        name: target.name,
        location: target.location,
        rotation_deg: target.rotation_deg,
        scale: target.scale,
      });
    }

    if (target.color && target.color.toUpperCase() !== (prev.color ?? "").toUpperCase()) {
      ops.push({ op: "set_color", name: target.name, color: target.color });
    }
  }

  return ops;
}

function nowLabel(): string {
  return new Date().toLocaleTimeString();
}

export default function SceneStudio({ publish }: AppProps) {
  const [tokenInput, setTokenInput] = useState(() => getBridgeToken());
  const [conn, setConn] = useState<ConnectionState>("disconnected");
  const [blenderVersion, setBlenderVersion] = useState<string>("");
  const [scene, setScene] = useState<BlenderScene | null>(null);
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [renderUrl, setRenderUrl] = useState<string | null>(null);
  const [renderEngine, setRenderEngine] = useState<"EEVEE" | "WORKBENCH">("EEVEE");
  const [rendering, setRendering] = useState(false);
  const [busyOp, setBusyOp] = useState(false);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [hasSnapshot, setHasSnapshot] = useState(false);
  const [aiTouched, setAiTouched] = useState(false);
  const [log, setLog] = useState<LogEntry[]>([]);
  const mountedRef = useRef(true);

  const handleDisconnect = useCallback(() => {
    setBridgeToken("");
    setTokenInput("");
    setScene(null);
    setSelectedName(null);
    setRenderUrl(null);
    setHasSnapshot(false);
    setConn("disconnected");
    setError(null);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshScene = useCallback(async () => {
    try {
      const nextScene = await blenderScene();
      if (!mountedRef.current) return;
      setScene(nextScene);
      setConn("connected");
      setError(null);
    } catch (cause) {
      if (!mountedRef.current) return;
      if (cause instanceof ApiError) {
        if (cause.status === 401) {
          setConn("bad_token");
          setScene(null);
          return;
        }
        if (cause.status === 0) {
          setConn("not_running");
          setScene(null);
          return;
        }
      }
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, []);

  const handleConnect = useCallback(async () => {
    setError(null);
    setBridgeToken(tokenInput);
    try {
      const st = await blenderStatus();
      if (!mountedRef.current) return;
      setBlenderVersion(st.blender);
      await refreshScene();
    } catch (cause) {
      if (!mountedRef.current) return;
      if (cause instanceof ApiError && cause.status === 0) {
        setConn("not_running");
        setScene(null);
      } else {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    }
  }, [refreshScene, tokenInput]);

  useEffect(() => {
    if (!getBridgeToken()) return;
    let cancelled = false;
    void (async () => {
      try {
        const st = await blenderStatus();
        const nextScene = await blenderScene();
        if (cancelled || !mountedRef.current) return;
        setBlenderVersion(st.blender);
        setScene(nextScene);
        setConn("connected");
      } catch (cause) {
        if (cancelled || !mountedRef.current) return;
        if (cause instanceof ApiError && cause.status === 401) {
          setConn("bad_token");
        } else if (cause instanceof ApiError && cause.status === 0) {
          setConn("not_running");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (conn !== "connected") return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshScene();
      }
    }, 2000);
    return () => window.clearInterval(id);
  }, [conn, refreshScene]);

  const connected = conn === "connected";

  const motiveObjects = useMemo(
    () => (scene?.objects ?? []).filter((o) => o.motive),
    [scene],
  );

  const selectedObj: BlenderSceneObject | null = useMemo(
    () => motiveObjects.find((o) => o.name === selectedName) ?? null,
    [motiveObjects, selectedName],
  );

  const copilotDoc: SceneDoc = useMemo(
    () => ({
      schema: "motive.scene/1",
      world_color: scene?.world_color ?? "#2B1A12",
      ...(scene?.camera
        ? {
            camera: {
              location: scene.camera.location,
              rotation_deg: scene.camera.rotation_deg,
            },
          }
        : {}),
      objects: motiveObjects.map((o) => ({
        name: o.name,
        type: o.type,
        kind: o.kind,
        location: o.location,
        rotation_deg: o.rotation_deg,
        scale: o.scale,
        color: o.color,
        energy: o.energy,
      })),
    }),
    [motiveObjects, scene],
  );

  async function runOps(ops: BlenderOp[], logText: string, by: "artist" | "ai" = "artist") {
    if (!connected || ops.length === 0) return;
    setBusyOp(true);
    setError(null);
    try {
      await blenderOps(ops);
      await refreshScene();
      setRevision((r) => r + 1);
      setLog((l) => [...l, { by, text: logText, at: nowLabel() }]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusyOp(false);
    }
  }

  async function handleAddPrimitive(kind: BlenderPrimitiveKind) {
    const label = `${kind.charAt(0).toUpperCase()}${kind.slice(1)}`;
    const name = `Motive${label}_${motiveObjects.length + 1}`;
    await runOps(
      [
        {
          op: "add_primitive",
          kind,
          name,
          location: [0, 0, 0],
          color: "#E07A1F",
        },
      ],
      `Added ${kind} (${name})`,
    );
    setSelectedName(name);
  }

  async function handleAddLight() {
    const name = `MotiveLight_${motiveObjects.length + 1}`;
    await runOps(
      [
        {
          op: "add_light",
          kind: "point",
          name,
          location: [3, -3, 4],
          energy: 500,
          color: "#F3E6D3",
        },
      ],
      `Added point light (${name})`,
    );
    setSelectedName(name);
  }

  async function handleRender() {
    if (!connected) return;
    setRendering(true);
    setError(null);
    try {
      const res = await blenderRender({ width: 960, height: 960, samples: 32, engine: renderEngine });
      if (!BASE64_RE.test(res.png_base64)) {
        throw new Error("Invalid PNG payload received from Blender bridge.");
      }
      setRenderUrl(`data:image/png;base64,${res.png_base64}`);
      setLog((l) => [...l, { by: "artist", text: `Rendered ${res.width}×${res.height} (${renderEngine})`, at: nowLabel() }]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setRendering(false);
    }
  }

  async function handleViewport() {
    if (!connected) return;
    setRendering(true);
    setError(null);
    try {
      const res = await blenderViewport();
      if (!BASE64_RE.test(res.png_base64)) {
        throw new Error("Invalid PNG payload received from Blender bridge.");
      }
      setRenderUrl(`data:image/png;base64,${res.png_base64}`);
      setLog((l) => [...l, { by: "artist", text: `Captured viewport (${res.width}×${res.height})`, at: nowLabel() }]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setRendering(false);
    }
  }

  function handlePublish() {
    if (!renderUrl) return;
    publish({
      name: `3D scene ${nowLabel()}`,
      kind: "image",
      url: renderUrl,
      origin: aiTouched ? "ai" : "artist",
      app: "scene",
    });
    setAiTouched(false);
    setLog((l) => [...l, { by: "artist", text: "Published render to the shelf", at: nowLabel() }]);
  }

  async function handleAiApply(next: SceneDoc, summary: string) {
    if (!connected) return;
    setBusyOp(true);
    setError(null);
    try {
      await blenderSnapshot();
      const ops = diffSceneToOps(copilotDoc, next);
      if (ops.length > 0) {
        await blenderOps(ops);
      }
      await refreshScene();
      setRevision((r) => r + 1);
      setHasSnapshot(true);
      setAiTouched(true);
      setLog((l) => [...l, { by: "ai", text: summary, at: nowLabel() }]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusyOp(false);
    }
  }

  async function handleUndoAi() {
    if (!connected) return;
    setBusyOp(true);
    setError(null);
    try {
      await blenderRestore();
      await refreshScene();
      setRevision((r) => r + 1);
      setHasSnapshot(false);
      setAiTouched(false);
      setLog((l) => [...l, { by: "artist", text: "Undid the AI edit", at: nowLabel() }]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusyOp(false);
    }
  }

  const statusBadge =
    conn === "connected"
      ? { tone: "accent" as const, label: `Connected · Blender ${blenderVersion || "4.x"}` }
      : conn === "bad_token"
        ? { tone: "mock" as const, label: "Bad token" }
        : conn === "not_running"
          ? { tone: "neutral" as const, label: "Blender not running" }
          : { tone: "neutral" as const, label: "Disconnected" };

  return (
    <div className="space-y-6">
      <Panel
        title="Blender Bridge"
        subtitle="In Blender: enable the Motive Bridge add-on, click Start, paste the token here."
        aside={<Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>}
      >
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void handleConnect();
          }}
        >
          <div className="min-w-[260px] flex-1">
            <TextField
              id="blender-bridge-token"
              label="Bridge token"
              type="password"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Paste token from Blender N-panel > Motive"
            />
          </div>
          <Button type="submit">Connect</Button>
          {connected || tokenInput ? (
            <Button variant="secondary" onClick={handleDisconnect}>
              Disconnect
            </Button>
          ) : null}
        </form>
        {error ? (
          <p className="mt-3 rounded-lg border border-motive-danger/50 bg-motive-danger-bg px-3 py-2 text-sm text-motive-cream" role="alert">
            {error}
          </p>
        ) : null}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
        <div className="space-y-4">
          <Panel
            title="Scene objects"
            subtitle="Only objects created by Motive (motive=1) can be edited or deleted."
            aside={
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" disabled={!connected || busyOp} onClick={() => void handleAddPrimitive("cube")}>
                  + Cube
                </Button>
                <Button variant="secondary" disabled={!connected || busyOp} onClick={() => void handleAddPrimitive("sphere")}>
                  + Sphere
                </Button>
                <Button variant="secondary" disabled={!connected || busyOp} onClick={() => void handleAddPrimitive("plane")}>
                  + Plane
                </Button>
                <Button variant="secondary" disabled={!connected || busyOp} onClick={() => void handleAddPrimitive("cylinder")}>
                  + Cylinder
                </Button>
                <Button variant="secondary" disabled={!connected || busyOp} onClick={() => void handleAddPrimitive("cone")}>
                  + Cone
                </Button>
                <Button variant="secondary" disabled={!connected || busyOp} onClick={() => void handleAddLight()}>
                  + Light
                </Button>
              </div>
            }
          >
            {!connected ? (
              <div className="space-y-2 rounded-lg border border-motive-line bg-motive-bg/60 p-3 text-sm">
                <p className="font-semibold text-motive-tangerine">Connect Blender checklist</p>
                <ol className={`list-decimal space-y-1 pl-5 text-xs ${CHROME.muted}`}>
                  <li>Install and enable <span className="font-semibold text-motive-cream">blender/motive_bridge.py</span> in Blender 4.x.</li>
                  <li>Open the 3D Viewport N-panel → <span className="font-semibold text-motive-cream">Motive</span> → click <span className="font-semibold text-motive-cream">Start Bridge</span>.</li>
                  <li>Click <span className="font-semibold text-motive-cream">Copy Token</span>, paste it above, and press <span className="font-semibold text-motive-cream">Connect</span>.</li>
                </ol>
              </div>
            ) : scene && scene.objects.length > 0 ? (
              <ul className="space-y-2" aria-label="Blender scene objects">
                {scene.objects.map((obj) => {
                  const active = obj.name === selectedName;
                  return (
                    <li key={obj.name}>
                      <button
                        type="button"
                        disabled={!obj.motive}
                        onClick={() => setSelectedName(obj.name)}
                        className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-sm transition ${CHROME.focus} ${
                          active
                            ? "border-motive-tangerine bg-motive-bg text-motive-cream"
                            : "border-motive-wood bg-motive-bg/60 text-motive-cream hover:border-motive-tangerine/60"
                        } disabled:cursor-not-allowed disabled:opacity-60`}
                      >
                        <span className="font-semibold">
                          {obj.name}{" "}
                          <span className={`text-xs font-normal ${CHROME.muted}`}>({obj.type})</span>
                        </span>
                        <Badge tone={obj.motive ? "accent" : "neutral"}>
                          {obj.motive ? "motive" : "blender"}
                        </Badge>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className={`text-sm ${CHROME.muted}`}>Scene is empty. Add a primitive or light above.</p>
            )}
          </Panel>

          {connected && selectedObj ? (
            <ObjectInspector
              key={`${selectedObj.name}:${revision}`}
              obj={selectedObj}
              disabled={busyOp}
              onUpdate={(ops, label) => void runOps(ops, label)}
              onDelete={() => {
                const target = selectedObj.name;
                setSelectedName(null);
                void runOps([{ op: "delete", name: target }], `Deleted ${target}`);
              }}
            />
          ) : null}

          {connected && scene ? (
            <>
              <WorldCameraPanel
                key={`world-cam:${revision}`}
                worldColor={scene.world_color}
                camera={scene.camera}
                disabled={busyOp}
                onApply={(ops, label) => void runOps(ops, label)}
              />
              <MotionPanel
                key={`motion:${revision}`}
                timeline={scene.timeline ?? { frame_current: 1, frame_start: 1, frame_end: 120, fps: 24 }}
                selectedObj={selectedObj}
                disabled={busyOp}
                onApply={(ops, label) => void runOps(ops, label)}
              />
            </>
          ) : null}

          <Panel
            title="Render & Publish"
            subtitle="Capture a quick viewport preview or full 960×960 render and publish to the shared shelf."
            aside={
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Render engine"
                  disabled={!connected || rendering}
                  value={renderEngine}
                  onChange={(e) => setRenderEngine(e.target.value as "EEVEE" | "WORKBENCH")}
                  className={`rounded-lg border border-motive-wood bg-motive-bg px-2.5 py-2 text-sm text-motive-cream ${CHROME.focus}`}
                >
                  <option value="EEVEE">EEVEE</option>
                  <option value="WORKBENCH">Workbench</option>
                </select>
                <Button variant="secondary" disabled={!connected || rendering} onClick={() => void handleViewport()}>
                  Viewport
                </Button>
                <Button disabled={!connected || rendering} busy={rendering} busyLabel="Rendering" onClick={() => void handleRender()}>
                  Render
                </Button>
                <Button variant="secondary" disabled={!connected || !renderUrl} onClick={handlePublish}>
                  Publish to shelf
                </Button>
              </div>
            }
          >
            {renderUrl ? (
              <img
                src={renderUrl}
                alt="Latest Blender render"
                decoding="async"
                className="mx-auto max-h-96 w-auto rounded-lg border border-motive-wood object-contain"
              />
            ) : (
              <p className={`text-sm ${CHROME.muted}`}>
                {connected ? "Click Render to capture the current Blender scene." : "Connect to Blender to render."}
              </p>
            )}
          </Panel>
        </div>

        <div className="space-y-4">
          {connected ? (
            <Copilot
              studio="scene"
              document={copilotDoc}
              validate={isSceneDoc}
              suggestions={[
                "Add a warm tangerine key light and a subtle backdrop plane",
                "Arrange the cubes in a balanced three-piece podium",
                "Set the world to deep espresso #2B1A12 and warm up the scene",
              ]}
              onApply={(next, summary) => void handleAiApply(next, summary)}
            />
          ) : (
            <Panel title="AI collaborator" subtitle="Connect to Blender to collaborate with the AI on your 3D scene.">
              <p className={`text-sm ${CHROME.muted}`}>AI scene edits are disabled while disconnected.</p>
            </Panel>
          )}

          <Panel
            title="Collaboration log"
            subtitle="Who changed what. AI edits snapshot the scene for one-click undo."
            aside={
              hasSnapshot ? (
                <Button variant="ghost" disabled={!connected || busyOp} onClick={() => void handleUndoAi()}>
                  Undo AI edit
                </Button>
              ) : null
            }
          >
            {log.length ? (
              <ol className="space-y-1 text-sm">
                {log.map((e, i) => (
                  <li key={i} className="flex gap-2">
                    <Badge tone={e.by === "ai" ? "accent" : "neutral"}>{e.by}</Badge>
                    <span className="flex-1">{e.text}</span>
                    <span className={CHROME.muted}>{e.at}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className={`text-sm ${CHROME.muted}`}>Edit by hand or ask the AI; both show up here.</p>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

function ObjectInspector({
  obj,
  disabled,
  onUpdate,
  onDelete,
}: {
  obj: BlenderSceneObject;
  disabled: boolean;
  onUpdate: (ops: BlenderOp[], label: string) => void;
  onDelete: () => void;
}) {
  const [loc, setLoc] = useState<[number, number, number]>(obj.location);
  const [rot, setRot] = useState<[number, number, number]>(obj.rotation_deg);
  const [scale, setScale] = useState<[number, number, number]>(obj.scale);
  const [color, setColor] = useState<string>(obj.color ?? "#E07A1F");

  function applyTransform() {
    onUpdate(
      [
        {
          op: "set_transform",
          name: obj.name,
          location: loc,
          rotation_deg: rot,
          scale,
        },
        ...(HEX_RE.test(color) ? [{ op: "set_color", name: obj.name, color } as BlenderOp] : []),
      ],
      `Updated ${obj.name}`,
    );
  }

  return (
    <Panel
      title={`Inspector · ${obj.name}`}
      aside={
        <Button variant="ghost" disabled={disabled} onClick={onDelete}>
          Delete
        </Button>
      }
    >
      <div className="space-y-3">
        <Vec3Row label="Position" values={loc} onChange={setLoc} idPrefix="pos" />
        <Vec3Row label="Rotation (°)" values={rot} onChange={setRot} idPrefix="rot" />
        <Vec3Row label="Scale" values={scale} onChange={setScale} idPrefix="scale" />
        <div className="flex items-end gap-3">
          <div className="flex-1">
            <TextField
              id="inspector-color"
              label="Color (#RRGGBB)"
              value={color}
              onChange={(e) => setColor(e.target.value)}
            />
          </div>
          <Button disabled={disabled} onClick={applyTransform}>
            Apply
          </Button>
        </div>
      </div>
    </Panel>
  );
}

function Vec3Row({
  label,
  values,
  onChange,
  idPrefix,
}: {
  label: string;
  values: [number, number, number];
  onChange: (next: [number, number, number]) => void;
  idPrefix: string;
}) {
  const axes = ["X", "Y", "Z"] as const;
  return (
    <div>
      <span className="block text-sm font-semibold text-motive-tangerine">{label}</span>
      <div className="mt-1 grid grid-cols-3 gap-2">
        {axes.map((axis, idx) => (
          <label key={axis} className="flex items-center gap-1.5 text-xs text-motive-cream">
            <span className="w-3 font-semibold">{axis}</span>
            <input
              id={`${idPrefix}-${axis.toLowerCase()}`}
              aria-label={`${label} ${axis}`}
              type="number"
              step="0.1"
              value={values[idx]}
              onChange={(e) => {
                const num = Number(e.target.value);
                if (!Number.isFinite(num)) return;
                const copy: [number, number, number] = [...values] as [number, number, number];
                copy[idx] = num;
                onChange(copy);
              }}
              className={`w-full rounded-lg border border-motive-wood bg-motive-bg px-2 py-1.5 text-sm text-motive-cream ${CHROME.focus}`}
            />
          </label>
        ))}
      </div>
    </div>
  );
}

function WorldCameraPanel({
  worldColor,
  camera,
  disabled,
  onApply,
}: {
  worldColor: string;
  camera?: { name: string; location: [number, number, number]; rotation_deg: [number, number, number] };
  disabled: boolean;
  onApply: (ops: BlenderOp[], label: string) => void;
}) {
  const [world, setWorld] = useState(worldColor);
  const [camLoc, setCamLoc] = useState<[number, number, number]>(camera?.location ?? [5, -5, 4]);
  const [camRot, setCamRot] = useState<[number, number, number]>(camera?.rotation_deg ?? [60, 0, 45]);

  function applyWorldAndCamera() {
    const ops: BlenderOp[] = [];
    if (HEX_RE.test(world)) {
      ops.push({ op: "set_world_color", color: world });
    }
    ops.push({ op: "set_camera", location: camLoc, rotation_deg: camRot });
    onApply(ops, "Updated world & camera");
  }

  return (
    <Panel
      title="World & Camera"
      subtitle="Background color and active Motive camera."
      aside={
        <Button variant="secondary" disabled={disabled} onClick={applyWorldAndCamera}>
          Apply
        </Button>
      }
    >
      <div className="space-y-3">
        <TextField
          id="world-color-input"
          label="World color (#RRGGBB)"
          value={world}
          onChange={(e) => setWorld(e.target.value)}
        />
        <Vec3Row label="Camera position" values={camLoc} onChange={setCamLoc} idPrefix="cam-pos" />
        <Vec3Row label="Camera rotation (°)" values={camRot} onChange={setCamRot} idPrefix="cam-rot" />
      </div>
    </Panel>
  );
}

function MotionPanel({
  timeline,
  selectedObj,
  disabled,
  onApply,
}: {
  timeline: { frame_current: number; frame_start: number; frame_end: number; fps: number };
  selectedObj: BlenderSceneObject | null;
  disabled: boolean;
  onApply: (ops: BlenderOp[], label: string) => void;
}) {
  const [frame, setFrame] = useState(timeline.frame_current);
  const [fps, setFps] = useState(timeline.fps);
  const [endFrame, setEndFrame] = useState(timeline.frame_end);

  return (
    <Panel
      title="Motion & Animation"
      subtitle="Timeline scrubbing and keyframe groundwork in Blender."
      aside={
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={disabled || !selectedObj}
            onClick={() => {
              if (!selectedObj) return;
              onApply(
                [
                  {
                    op: "set_keyframe",
                    name: selectedObj.name,
                    frame,
                    location: selectedObj.location,
                    rotation_deg: selectedObj.rotation_deg,
                    scale: selectedObj.scale,
                  },
                ],
                `Keyframed ${selectedObj.name} @ f${frame}`,
              );
            }}
          >
            + Keyframe
          </Button>
          <Button
            variant="secondary"
            disabled={disabled || !selectedObj}
            onClick={() => {
              if (!selectedObj) return;
              const [rx, ry, rz] = selectedObj.rotation_deg;
              onApply(
                [
                  { op: "set_frame_range", start: 1, end: endFrame, fps },
                  { op: "set_keyframe", name: selectedObj.name, frame: 1, rotation_deg: [rx, ry, rz] },
                  { op: "set_keyframe", name: selectedObj.name, frame: endFrame, rotation_deg: [rx, ry, rz + 360] },
                ],
                `Added 360° turntable to ${selectedObj.name} (${fps} fps)`,
              );
            }}
          >
            Turntable 360°
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex flex-1 items-center gap-2 text-xs text-motive-cream">
            <span className="font-semibold text-motive-tangerine">Frame {frame}</span>
            <input
              aria-label="Timeline frame"
              type="range"
              min={timeline.frame_start}
              max={endFrame}
              value={frame}
              onChange={(e) => setFrame(Number(e.target.value))}
              className={`flex-1 accent-motive-tangerine ${CHROME.focus}`}
            />
          </label>
          <Button
            variant="secondary"
            disabled={disabled}
            onClick={() => onApply([{ op: "set_frame", frame }], `Scrubbed to frame ${frame}`)}
          >
            Go
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-2 text-motive-cream">
            <span className="font-semibold text-motive-tangerine">FPS</span>
            <select
              aria-label="Timeline FPS"
              value={fps}
              onChange={(e) => setFps(Number(e.target.value))}
              className={`rounded-lg border border-motive-wood bg-motive-bg px-2 py-1 text-motive-cream ${CHROME.focus}`}
            >
              <option value={24}>24 fps</option>
              <option value={30}>30 fps</option>
              <option value={60}>60 fps</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-motive-cream">
            <span className="font-semibold text-motive-tangerine">End</span>
            <input
              aria-label="End frame"
              type="number"
              min={12}
              max={600}
              value={endFrame}
              onChange={(e) => setEndFrame(Math.max(12, Math.min(600, Number(e.target.value) || 48)))}
              className={`w-20 rounded-lg border border-motive-wood bg-motive-bg px-2 py-1 text-motive-cream ${CHROME.focus}`}
            />
          </label>
          <Button
            variant="ghost"
            disabled={disabled}
            onClick={() =>
              onApply([{ op: "set_frame_range", start: 1, end: endFrame, fps }], `Timeline 1–${endFrame} @ ${fps} fps`)
            }
          >
            Apply range
          </Button>
        </div>
      </div>
    </Panel>
  );
}
