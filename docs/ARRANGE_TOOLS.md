# Arrange tools (Inkscape-style spacing)

The 2D studio now has an **Arrange** panel for the current selection.

## Alignment

Six actions: **Left**, **Centre**, **Right**, **Top**, **Middle**, **Bottom**.
Choose **Relative to: Selection** or **Canvas**:

- Selection aligns the outer bounding box of the selected layers, useful for
  tidying a multi-selection.
- Canvas aligns to the 1080×1350 page, useful for a single layer.

Alignment uses the rotated axis-aligned bounds (`bounds()`), so a rotated layer
moves to the requested edge correctly. Text width uses the loaded Bebas Neue
metrics, not a character-count estimate.

## Equal-gap spacing

**Space horizontally** and **Space vertically** require at least three selected
layers. The outer two layers stay fixed and the gaps between all selected
bounding boxes become equal. With two layers there is only one gap, so the
action is disabled.

## Duplicate and rotate

- **Duplicate (Ctrl+D)** appends copies offset by 24 px and selects the copies.
- **Rotate 90°** adds 90° clockwise to every selected layer's existing rotation.

## Snapping

**Snap drags to 8 px** rounds the primary dragged layer to the grid and applies
the same delta to the rest of the selection, preserving relative spacing.
Snapping is off by default and affects drags only, not resize handles or numeric
fields.

## Not added

This is not a full Inkscape replacement: there are no bezier paths, boolean path
operations, persistent groups, layers, guides, stroke/fill separation, or
text-on-path yet. Shape primitives are rect and ellipse, both already supported
by the Rust engine.
