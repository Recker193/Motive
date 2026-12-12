import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CheckCircle2, Copy, MessageSquarePlus, RotateCcw, Trash2, UserPlus } from "lucide-react";
import { Badge, Button, CHROME, Panel, TextField } from "@/components/suite-ui";
import type { AppId } from "@/suite/types";

type CollabRole = "Artist" | "Director" | "3D Lead" | "Sound" | "AI Collaborator";
type NoteArea = "2D" | "3D" | "Video" | "Music" | "Promo";

interface Collaborator {
  id: string;
  name: string;
  role: CollabRole;
  status: "active" | "invited";
}

interface ReviewNote {
  id: string;
  author: string;
  area: NoteArea;
  text: string;
  resolved: boolean;
  createdAt: string;
}

interface CollabState {
  members: Collaborator[];
  notes: ReviewNote[];
}

const STORAGE_PREFIX = "motive.collab.";

const DEFAULT_STATE: CollabState = {
  members: [
    { id: "m-artist", name: "You (Lead Artist)", role: "Artist", status: "active" },
    { id: "m-ai", name: "Motive AI", role: "AI Collaborator", status: "active" },
  ],
  notes: [],
};

function loadState(projectId: string): CollabState {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${projectId}`);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<CollabState>;
    return {
      members: Array.isArray(parsed.members) && parsed.members.length > 0 ? parsed.members : DEFAULT_STATE.members,
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
    };
  } catch {
    return DEFAULT_STATE;
  }
}

export function CollaborationPage() {
  const { projectId = "default" } = useParams<{ projectId: string }>();
  const [state, setState] = useState<CollabState>(() => loadState(projectId));
  const [memberName, setMemberName] = useState("");
  const [memberRole, setMemberRole] = useState<CollabRole>("Director");
  const [noteArea, setNoteArea] = useState<NoteArea>("2D");
  const [noteAuthor, setNoteAuthor] = useState("You (Lead Artist)");
  const [noteText, setNoteText] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(`${STORAGE_PREFIX}${projectId}`, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [projectId, state]);

  function addMember() {
    const trimmed = memberName.trim();
    if (!trimmed) return;
    setState((prev) => ({
      ...prev,
      members: [
        ...prev.members,
        {
          id: `m-${Date.now()}`,
          name: trimmed,
          role: memberRole,
          status: "invited",
        },
      ],
    }));
    setMemberName("");
  }

  function removeMember(id: string) {
    setState((prev) => ({
      ...prev,
      members: prev.members.filter((m) => m.id !== id),
    }));
  }

  function addNote() {
    const trimmed = noteText.trim();
    if (!trimmed) return;
    setState((prev) => ({
      ...prev,
      notes: [
        {
          id: `n-${Date.now()}`,
          author: noteAuthor.trim() || "Artist",
          area: noteArea,
          text: trimmed,
          resolved: false,
          createdAt: new Date().toLocaleTimeString(),
        },
        ...prev.notes,
      ],
    }));
    setNoteText("");
  }

  function toggleResolved(id: string) {
    setState((prev) => ({
      ...prev,
      notes: prev.notes.map((n) => (n.id === id ? { ...n, resolved: !n.resolved } : n)),
    }));
  }

  function removeNote(id: string) {
    setState((prev) => ({
      ...prev,
      notes: prev.notes.filter((n) => n.id !== id),
    }));
  }

  function copyInviteLink() {
    const url = `${window.location.origin}/app/projects/${projectId}/collaborate`;
    void navigator.clipboard?.writeText(url).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    });
  }

  const openCount = state.notes.filter((n) => !n.resolved).length;
  const quickLinks: { label: string; to: string; area: AppId }[] = [
    { label: "Open 2D Studio", to: `/app/projects/${projectId}/2d`, area: "vector" },
    { label: "Open 3D Studio", to: `/app/projects/${projectId}/3d`, area: "scene" },
    { label: "Open Full Suite", to: "/app/suite", area: "promo" },
  ];

  return (
    <div className="space-y-6">
      <Panel
        title="Collaboration"
        subtitle="Manage team roles and leave review notes across 2D, 3D, Video, Music, and Promo. Stored locally in this browser."
        aside={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="mock">local workspace</Badge>
            <Button variant="secondary" onClick={copyInviteLink}>
              <Copy className="size-4" aria-hidden="true" />
              {copied ? "Copied link" : "Copy link"}
            </Button>
          </div>
        }
      >
        <div className="flex flex-wrap gap-2">
          {quickLinks.map((item) => (
            <Link
              key={item.label}
              to={item.to}
              className={`rounded-lg border border-motive-line bg-motive-bg px-3 py-1.5 text-sm font-semibold text-motive-cream hover:border-motive-tangerine ${CHROME.focus}`}
            >
              {item.label}
            </Link>
          ))}
        </div>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
        <Panel
          title={`Collaborators (${state.members.length})`}
          subtitle="Invite teammates and assign studio roles."
        >
          <form
            className="mb-4 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              addMember();
            }}
          >
            <TextField
              id="collab-member-name"
              label="Name or handle"
              value={memberName}
              onChange={(e) => setMemberName(e.target.value)}
              placeholder="e.g. Alex (Motion)"
            />
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex-1 text-sm font-semibold text-motive-tangerine">
                Role
                <select
                  aria-label="Collaborator role"
                  value={memberRole}
                  onChange={(e) => setMemberRole(e.target.value as CollabRole)}
                  className={`mt-1 block w-full rounded-lg border border-motive-line bg-motive-bg px-3 py-2 text-sm text-motive-cream ${CHROME.focus}`}
                >
                  <option value="Artist">Artist</option>
                  <option value="Director">Director</option>
                  <option value="3D Lead">3D Lead</option>
                  <option value="Sound">Sound</option>
                  <option value="AI Collaborator">AI Collaborator</option>
                </select>
              </label>
              <Button type="submit">
                <UserPlus className="size-4" aria-hidden="true" />
                Add
              </Button>
            </div>
          </form>

          <ul className="space-y-2" aria-label="Project collaborators">
            {state.members.map((m) => (
              <li
                key={m.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-motive-line bg-motive-bg/60 px-3 py-2 text-sm"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-motive-cream">{m.name}</p>
                  <p className={`text-xs ${CHROME.muted}`}>{m.role}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={m.status === "active" ? "accent" : "neutral"}>{m.status}</Badge>
                  {m.id !== "m-artist" && m.id !== "m-ai" ? (
                    <button
                      type="button"
                      aria-label={`Remove ${m.name}`}
                      onClick={() => removeMember(m.id)}
                      className={`rounded p-1 text-motive-cream/70 hover:text-motive-tangerine ${CHROME.focus}`}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel
          title={`Review notes (${openCount} open)`}
          subtitle="Track feedback across studio tabs and resolve items as you iterate."
        >
          <form
            className="mb-4 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              addNote();
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField
                id="collab-note-author"
                label="Author"
                value={noteAuthor}
                onChange={(e) => setNoteAuthor(e.target.value)}
              />
              <label className="text-sm font-semibold text-motive-tangerine">
                Studio area
                <select
                  aria-label="Note studio area"
                  value={noteArea}
                  onChange={(e) => setNoteArea(e.target.value as NoteArea)}
                  className={`mt-1 block w-full rounded-lg border border-motive-line bg-motive-bg px-3 py-2 text-sm text-motive-cream ${CHROME.focus}`}
                >
                  <option value="2D">2D</option>
                  <option value="3D">3D</option>
                  <option value="Video">Video</option>
                  <option value="Music">Music</option>
                  <option value="Promo">Promo</option>
                </select>
              </label>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-[220px] flex-1">
                <TextField
                  id="collab-note-text"
                  label="Review note"
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="e.g. Shift the key light warmer in the 3D scene"
                />
              </div>
              <Button type="submit">
                <MessageSquarePlus className="size-4" aria-hidden="true" />
                Post
              </Button>
            </div>
          </form>

          {state.notes.length ? (
            <ul className="space-y-2" aria-label="Review notes">
              {state.notes.map((n) => (
                <li
                  key={n.id}
                  className={`rounded-lg border px-3 py-2.5 text-sm ${
                    n.resolved
                      ? "border-motive-line/50 bg-motive-bg/35 opacity-70"
                      : "border-motive-line bg-motive-bg/70"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge tone="accent">{n.area}</Badge>
                      <span className="font-semibold text-motive-cream">{n.author}</span>
                      <span className={`text-xs ${CHROME.muted}`}>{n.createdAt}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={n.resolved ? "Reopen note" : "Resolve note"}
                        onClick={() => toggleResolved(n.id)}
                        className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-motive-tangerine hover:bg-motive-bg ${CHROME.focus}`}
                      >
                        {n.resolved ? (
                          <>
                            <RotateCcw className="size-3.5" aria-hidden="true" /> Reopen
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="size-3.5" aria-hidden="true" /> Resolve
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        aria-label="Delete note"
                        onClick={() => removeNote(n.id)}
                        className={`rounded p-1 text-motive-cream/70 hover:text-motive-tangerine ${CHROME.focus}`}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <p className={`mt-1.5 ${n.resolved ? "line-through" : ""} text-motive-cream`}>
                    {n.text}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className={`text-sm ${CHROME.muted}`}>
              No review notes yet. Post feedback above to coordinate 2D, 3D, Video, and Music edits.
            </p>
          )}
        </Panel>
      </div>
    </div>
  );
}
