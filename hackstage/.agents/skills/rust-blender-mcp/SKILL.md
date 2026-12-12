---
name: rust-blender-mcp
description: Folosește când lucrezi cu Blender, 3D, randări sau integrarea MCP Rust
  (rust-blender-mcp) în backend-ul din server/. Explică tool-urile, cum le apelezi și cum
  depanezi conexiunea.
---

# Skill: rust-blender-mcp

Server MCP în Rust pentru Blender. Comunică prin stdio. Binarul `rust-blender-mcp`
este deja instalat — nu îl reinstala. Verificare: `rust-blender-mcp doctor`.
În Blender, sidebar-ul N → tab-ul MCP arată statusul bridge-ului.

## Tool-uri (21)

**See**
- `scene` — inspectează scena activă (obiecte, colecții, context).
- `inspect` — detalii despre un obiect/element selectat.
- `look` — imagine/preview al scenei dintr-un unghi.
- `measure` — măsoară distanțe și dimensiuni.

**Build**
- `object` — creează/modifică/șterge obiecte (ex. cub, sferă).
- `modifier` — adaugă/șterge/modifică modificatori.
- `mesh_edit` — editare la nivel de mesh (vârfuri, muchii, fețe).
- `set` — setează proprietăți (transform, vizibilitate etc.).

**Shade**
- `material` — creează/asignează materiale.
- `nodes` — editează noduri de shading/compoziție.
- `uv` — operații UV (unwrap, mapare).
- `bake` — coace texturi (lightmaps, AO etc.).
- `assets` — importă/gestionează asset-uri.

**Animate/render**
- `animate` — keyframe-uri și animație.
- `stage` — aranjează lumini/cameră pentru randare.
- `render` — randează imagine/animăție.

**Files/sessions**
- `file` — deschide/salvează/exportă fișiere .blend.
- `undo` — anulează ultima operație.
- `session` — stare sesiune (conexiune, proiect activ).

**Altele**
- `exec` — execută Python în Blender ca tranzacție (folosește doar când nu există
  tool tipizat).
- `batch` — rulează până la 200 de apeluri într-o singură tranzacție (un singur
  undo, totul sau nimic).

**Prompts:** `game_asset`, `product_render`, `print_ready`, `review_scene`.
**Resources:** `blender://scene`, `blender://file`, `blender://instances`.

## Utilizare din backend (server/)

Modulul `server/blender_mcp.py` expune:
- `GET /api/blender/status` — stare conexiune.
- `GET /api/blender/tools` — lista tool-urilor și schemele lor (sursa de adevăr
  pentru argumente).
- `POST /api/blender/call` — apelează un tool.
- `GET /api/blender/scene` — starea scenei.

Exemplu body pentru `/call` (creare cub). Argumentele se iau din
`/api/blender/tools` — nu inventa argumente:

```json
{"tool": "object", "args": {}}
```

Umple `args` conform schemei returnate de `GET /api/blender/tools`.
Detalii în `references/tool-schemas.md`.

## Reguli

- Preferă tool-urile tipizate în loc de `exec`.
- Folosește `batch` pentru multe operații.
- Lasă `BMCP_EXEC` pe guarded (nu activa exec decât dacă e nevoie).
- Folosește `BMCP_READ_ONLY` când doar citești.

## Variabile de mediu

`BLENDER_MCP_CMD`, `BMCP_EXEC`, `BMCP_READ_ONLY`, `BLENDER_PATH`, `BMCP_CONNECT`,
`BMCP_TOKEN`.

## Depanare

- Blender nu e deschis → pornește Blender și verifică tab-ul MCP.
- Extensia lipsește → `rust-blender-mcp install`.
- Procesul MCP a murit → backend-ul îl repornește; verifică `/api/blender/status`.
- Timeout la randări lungi → mărește timeout-ul clientului.
