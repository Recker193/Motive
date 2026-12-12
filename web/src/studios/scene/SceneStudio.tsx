import { useEffect, useRef, useState } from "react";

import type { AppProps } from "../../suite/types";
import { Badge, Button, CHROME, Panel } from "../../components/ui";

const SESSION_KEY = "motive.blender.session";
const DEFAULT_BRIDGE = "ws://127.0.0.1:9876";

type Status = "idle" | "connecting" | "connected" | "bound" | "closed" | "error";

interface LogEntry {
  at: string;
  text: string;
}

function newSessionId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `blender-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function savedSession(): string {
  try {
    return window.sessionStorage.getItem(SESSION_KEY) ?? newSessionId();
  } catch {
    return newSessionId();
  }
}

/**
 * Blender owns the 3D layer. This app binds the browser session to a local
 * Blender WebSocket bridge; the bridge sends rendered frames back and they are
 * published to the shared shelf like any other app.
 */
export default function SceneStudio({ publish }: AppProps) {
  const [bridgeUrl, setBridgeUrl] = useState(DEFAULT_BRIDGE);
  const [token, setToken] = useState(savedSession);
  const [status, setStatus] = useState<Status>("idle");
  const [bridgeInfo, setBridgeInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const socketRef = useRef<WebSocket | null>(null);
  const manualClose = useRef(false);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(SESSION_KEY, token);
    } catch {
      // Private-mode storage can refuse writes; the session still works in memory.
    }
  }, [token]);

  useEffect(
    () => () => {
      manualClose.current = true;
      socketRef.current?.close();
    },
    [],
  );

  function addLog(text: string) {
    setLog((current) =>
      [{ at: new Date().toLocaleTimeString(), text }, ...current].slice(0, 12),
    );
  }

  function publishRender(message: Record<string, unknown>) {
    const name =
      typeof message.name === "string" && message.name.trim()
        ? message.name.trim().slice(0, 120)
        : `Blender render ${new Date().toLocaleTimeString()}`;
    const base64 =
      typeof message.pngBase64 === "string" ? message.pngBase64 : null;
    const url =
      typeof message.url === "string" &&
      /^(data:image\/|blob:|https?:\/\/)/.test(message.url)
        ? message.url
        : base64
          ? `data:image/png;base64,${base64}`
          : null;
    if (!url) {
      addLog(`Ignored render “${name}”: no pngBase64 or image url.`);
      return;
    }
    const parentId =
      typeof message.parentId === "string" ? message.parentId : undefined;
    const asset = publish({
      name,
      kind: "image",
      url,
      origin: "artist",
      app: "scene",
      parentId,
    });
    addLog(`Published “${asset.name}” from Blender to the shelf.`);
  }

  function handleMessage(raw: unknown) {
    if (!raw || typeof raw !== "object") return;
    const message = raw as Record<string, unknown>;
    if (message.type === "ready") {
      setStatus("bound");
      const blender =
        typeof message.blender === "string" ? message.blender : "Blender";
      const file = typeof message.file === "string" ? message.file : null;
      setBridgeInfo(`${blender}${file ? ` · ${file}` : ""}`);
      addLog(`Bound to ${blender}${file ? ` (${file})` : ""}.`);
      return;
    }
    if (message.type === "render") {
      publishRender(message);
      return;
    }
    if (message.type === "status" && typeof message.message === "string") {
      addLog(message.message.slice(0, 300));
      return;
    }
    addLog(`Ignored message type “${String(message.type ?? "unknown")}”.`);
  }

  function bind() {
    if (!bridgeUrl.trim() || !token.trim()) {
      setError("Enter both the bridge URL and the session token.");
      return;
    }
    setError(null);
    setBridgeInfo(null);
    setStatus("connecting");
    manualClose.current = true;
    socketRef.current?.close();
    socketRef.current = null;
    manualClose.current = false;
    let socket: WebSocket;
    try {
      socket = new WebSocket(bridgeUrl.trim());
    } catch (cause) {
      setStatus("error");
      setError(cause instanceof Error ? cause.message : "Invalid bridge URL.");
      return;
    }
    socketRef.current = socket;
    socket.onopen = () => {
      setStatus("connected");
      addLog(`Connected to ${bridgeUrl.trim()}; sent the session binding.`);
      socket.send(
        JSON.stringify({
          type: "bind",
          session: token.trim(),
          app: "motive-3d",
          version: 1,
        }),
      );
    };
    socket.onmessage = (event) => {
      try {
        handleMessage(JSON.parse(String(event.data)));
      } catch {
        addLog("Ignored a message that was not JSON.");
      }
    };
    socket.onerror = () => {
      setStatus("error");
      setError(
        `Could not reach the Blender bridge at ${bridgeUrl.trim()}. Start the local bridge and try again.`,
      );
    };
    socket.onclose = () => {
      socketRef.current = null;
      if (!manualClose.current) setStatus("closed");
    };
  }

  function unbind() {
    manualClose.current = true;
    socketRef.current?.close();
    socketRef.current = null;
    setStatus("idle");
    setBridgeInfo(null);
    addLog("Unbound the Blender session.");
  }

  function copyToken() {
    void navigator.clipboard
      ?.writeText(token)
      .then(() => addLog("Session token copied to the clipboard."))
      .catch(() => addLog("Could not copy the token; select it manually."));
  }

  const statusText: Record<Status, string> = {
    idle: "Not bound",
    connecting: "Connecting…",
    connected: "Connected; waiting for Blender to confirm the session",
    bound: "Bound to Blender",
    closed: "Bridge closed",
    error: "Bridge error",
  };
  const active = status === "connected" || status === "bound";

  return (
    <div className="space-y-6">
      <Panel
        title="3D"
        subtitle="Blender is the 3D layer. Bind this session to a local bridge instead of rebuilding a 3D editor here."
        aside={
          <Badge tone={status === "bound" ? "accent" : status === "error" ? "mock" : "neutral"}>
            {statusText[status]}
          </Badge>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-motive-tangerine">
            Bridge WebSocket
            <input
              value={bridgeUrl}
              onChange={(event) => setBridgeUrl(event.target.value)}
              disabled={active || status === "connecting"}
              placeholder={DEFAULT_BRIDGE}
              className={`mt-1 block w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
            />
          </label>
          <label className="text-xs font-semibold text-motive-tangerine">
            Session token
            <span className="mt-1 flex gap-2">
              <input
                value={token}
                onChange={(event) => setToken(event.target.value)}
                disabled={active || status === "connecting"}
                className={`min-w-0 flex-1 rounded-md border border-motive-wood bg-motive-bg px-2 py-1 font-mono text-xs text-motive-cream ${CHROME.focus}`}
              />
              <Button
                variant="secondary"
                onClick={() => setToken(newSessionId())}
                disabled={active || status === "connecting"}
              >
                New
              </Button>
            </span>
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button
            onClick={bind}
            busy={status === "connecting"}
            busyLabel="Binding"
            disabled={active || status === "connecting"}
          >
            Bind Blender
          </Button>
          <Button
            variant="secondary"
            onClick={unbind}
            disabled={!active && status !== "error"}
          >
            Unbind
          </Button>
          <Button variant="ghost" onClick={copyToken}>
            Copy token
          </Button>
          {bridgeInfo ? (
            <span className={`text-xs ${CHROME.muted}`}>{bridgeInfo}</span>
          ) : null}
        </div>

        {error ? (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-motive-velvet bg-motive-velvet/30 p-3 text-sm"
          >
            {error}
          </p>
        ) : null}

        <p className={`mt-3 text-xs ${CHROME.muted}`}>
          The token is kept in this browser session only. A bound Blender can publish a
          render with one message; it appears on the shelf and in the other apps.
        </p>
      </Panel>

      <Panel
        title="Blender bridge protocol"
        subtitle="Any local WebSocket server in front of bpy can speak this; it is four small messages."
      >
        <pre className="overflow-auto whitespace-pre-wrap break-words rounded-lg bg-motive-bg p-3 text-xs">
{`Browser → bridge
{"type":"bind","session":"<token>","app":"motive-3d","version":1}

Bridge → browser
{"type":"ready","blender":"4.5","file":"night-market.blend"}

Bridge → browser (render a frame)
{"type":"render","name":"hero shot","pngBase64":"iVBORw0..."}
{"type":"render","name":"hero shot","url":"blob:http://127.0.0.1/..."}

Optional: {"type":"status","message":"Rendering frame 24/48"}
Optional parentId on a render points at the shelf asset it came from.`}
        </pre>
        <p className={`mt-3 text-xs ${CHROME.muted}`}>
          The bridge is what runs Blender. This app never tries to execute local code, so a
          Blender add-on (or a relay that talks to bpy) is the only missing piece.
        </p>
      </Panel>

      <Panel
        title="Session log"
        subtitle="Connections, Blender messages and shelf publishes for this binding."
      >
        {log.length ? (
          <ol className="space-y-1 text-sm">
            {log.map((entry, index) => (
              <li key={`${entry.at}-${index}`} className="flex gap-2">
                <span className={`flex-1 ${entry.text.startsWith("Published") ? "" : CHROME.muted}`}>
                  {entry.text}
                </span>
                <span className={CHROME.muted}>{entry.at}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className={`text-sm ${CHROME.muted}`}>
            Nothing yet. Bind a bridge to see the handshake and renders here.
          </p>
        )}
      </Panel>
    </div>
  );
}
