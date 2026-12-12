# 2D colour tools

The Design studio's **Colour system** panel is now actionable, not just
diagnostic. It works on the current selection and keeps the existing undo
history intact.

## Palette and roles

- Every swatch in **Artwork palette** is a button. Clicking it applies that
  colour to the selected layer, or to every selected layer when the selection
  has more than one item.
- With nothing selected, a palette click sets the canvas background.
- The four role cards (**Background**, **Ink**, **Accent**, **Surface**) are
  buttons too. Background sets the canvas; the other roles apply their colour
  to the selection.
- Image layers are skipped: they use the photo filter/grade rather than a fill
  colour.

## Harmony generator

Choose a **Harmony base** (the accent by default, the selected layer's colour
with **Use selected**, or any colour picker value) and a scheme:

| Scheme | Result |
| --- | --- |
| Complementary | Base plus its opposite, with light/dark variants |
| Analogous | Five neighbouring hues |
| Triadic | Three evenly spaced hues plus variants |
| Split complementary | Opposite split both ways |
| Monochrome | One hue across five values |

The five swatches apply to the selection. **Colour N shapes** distributes the
harmony across every shape layer in document order, leaving text and images
alone. This is useful for recolouring a set of rules and panels without
touching the type.

## Layer inspector

For text and shape layers the inspector adds:

- The existing native colour picker.
- A compact palette of the document's colours.
- **Copy colour** / **Paste colour**, so a colour can move between layers.
- **Text-safe ink** on text layers, which picks the most readable palette
  colour that passes AA against the canvas (falling back to black or cream).

## Colour maths

`web/src/lib/colour.ts` provides the dependency-free HSL conversion and
`harmonyPalette()`. It reuses the existing WCAG luminance/contrast helpers, so
the text-safe action and the contrast report agree.

## Limitations

- Layers use solid fills. There are no gradients, strokes, blend modes or
  per-layer alpha for text yet; shapes retain their existing top/bottom opacity
  fade.
- Image colour remains a filter/grade concern in the Colour & Motion studio.
- Harmony distribution is document-order, not spatial; reorder layers first if
  a specific sequence is wanted.
