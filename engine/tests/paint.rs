//! Gradient fills and textures through the public `engine::call` API (the same path as HTTP and MCP).
use base64::Engine as _;
use serde_json::{Value, json};

fn pixel(resp: &Value, x: u32, y: u32) -> [u8; 4] {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(resp["image"].as_str().unwrap())
        .unwrap();
    image::load_from_memory(&bytes)
        .unwrap()
        .to_rgba8()
        .get_pixel(x, y)
        .0
}

fn doc(layer: Value) -> Value {
    json!({"width": 200, "height": 100, "background": "#000000", "layers": [layer]})
}

#[test]
fn gradient_and_texture_render_and_export() {
    let layer = json!({"type": "shape", "shape": "rect", "x": 0, "y": 0, "w": 200, "h": 100,
        "color": "#ff0000", "gradient": {"to": "#0000ff", "angle": 0},
        "texture": {"kind": "checker", "color": "#ffffff", "opacity": 1.0, "scale": 20}});
    let img = engine::call("render", doc(layer.clone())).unwrap();
    // First checker cell is on: pure white over the gradient.
    assert_eq!(pixel(&img, 5, 5)[..3], [255, 255, 255]);
    // The next cell is off: the gradient shows, still mostly red at the left.
    let off = pixel(&img, 30, 5);
    assert!(off[0] > 200 && off[2] < 60, "got {off:?}");
    // Far right, an "off" cell is almost blue.
    let right = pixel(&img, 190, 5);
    assert!(right[2] > 200 && right[0] < 60, "got {right:?}");

    let svg = engine::call("svg", doc(layer)).unwrap()["svg"]
        .as_str()
        .unwrap()
        .to_string();
    assert!(svg.contains("<linearGradient id=\"grad0\""), "{svg}");
    assert!(svg.contains("<pattern id=\"tex0\""), "{svg}");
    assert!(svg.contains("fill=\"url(#tex0)\""));
}

#[test]
fn plain_shapes_are_unchanged_and_rotation_works_with_paint() {
    let plain = json!({"type": "shape", "shape": "ellipse", "x": 10, "y": 10, "w": 80, "h": 60, "color": "#336699"});
    let a = engine::call("render", doc(plain.clone())).unwrap();
    assert_eq!(pixel(&a, 50, 40)[..3], [0x33, 0x66, 0x99]);
    let painted = json!({"type": "shape", "shape": "ellipse", "x": 10, "y": 10, "w": 80, "h": 60, "color": "#336699",
        "rotation": 30, "gradient": {"to": "#ffffff", "kind": "radial"}});
    let b = engine::call("render", doc(painted)).unwrap();
    assert!(
        pixel(&b, 50, 40)[0] < 0x60,
        "centre is still the start colour"
    );
    assert_eq!(
        pixel(&b, 150, 90)[..3],
        [0, 0, 0],
        "outside the shape is background"
    );
}

#[test]
fn fade_still_applies_with_a_gradient() {
    let layer = json!({"type": "shape", "shape": "rect", "x": 0, "y": 0, "w": 200, "h": 100, "color": "#ffffff",
        "opacity": 1.0, "to_opacity": 0.0, "gradient": {"to": "#ffffff", "angle": 0}});
    let img = engine::call("render", doc(layer)).unwrap();
    assert!(pixel(&img, 100, 2)[0] > 240);
    assert!(pixel(&img, 100, 97)[0] < 15);
}

#[test]
fn bad_paint_values_are_rejected_with_the_field() {
    for (bad, field) in [
        (
            json!({"texture": {"kind": "plaid", "color": "#ffffff"}}),
            "layers[0].texture.kind",
        ),
        (
            json!({"texture": {"kind": "dots", "color": "white"}}),
            "layers[0].texture.color",
        ),
        (
            json!({"texture": {"kind": "dots", "color": "#ffffff", "scale": 1000}}),
            "layers[0].texture.scale",
        ),
        (json!({"gradient": {"to": "nope"}}), "layers[0].gradient.to"),
        (
            json!({"gradient": {"to": "#ffffff", "kind": "conic"}}),
            "layers[0].gradient.kind",
        ),
    ] {
        let mut layer = json!({"type": "shape", "shape": "rect", "x": 0, "y": 0, "w": 10, "h": 10, "color": "#ffffff"});
        layer
            .as_object_mut()
            .unwrap()
            .extend(bad.as_object().unwrap().clone());
        let (status, body) = engine::call("render", doc(layer)).unwrap_err();
        assert_eq!(status, 422);
        assert_eq!(body["error"]["details"]["field"], field);
    }
}

#[test]
fn painted_shapes_animate_and_batch() {
    let layer = json!({"type": "shape", "shape": "rect", "x": 0, "y": 0, "w": 200, "h": 100, "color": "#ff0000",
        "texture": {"kind": "stripes", "color": "#ffffff"}, "animate": {"scale": 0.5, "start": 0.0, "end": 1.0}});
    let r = engine::call(
        "animate",
        json!({"render": doc(layer), "frames": 3, "fps": 10}),
    )
    .unwrap();
    assert_eq!(r["frames"], 3);
}

#[test]
fn overlay_texture_leaves_the_artwork_visible() {
    let under = json!({"type": "shape", "shape": "rect", "x": 0, "y": 0, "w": 200, "h": 100, "color": "#336699"});
    let grain = json!({"type": "shape", "shape": "rect", "x": 0, "y": 0, "w": 200, "h": 100, "color": "#000000",
        "texture": {"kind": "checker", "color": "#ffffff", "opacity": 1.0, "scale": 10, "overlay": true}});
    let doc =
        json!({"width": 200, "height": 100, "background": "#000000", "layers": [under, grain]});
    let img = engine::call("render", doc.clone()).unwrap();
    assert_eq!(pixel(&img, 5, 5)[..3], [255, 255, 255], "pattern cell");
    assert_eq!(
        pixel(&img, 15, 5)[..3],
        [0x33, 0x66, 0x99],
        "artwork shows between cells"
    );
    let svg = engine::call("svg", doc).unwrap()["svg"]
        .as_str()
        .unwrap()
        .to_string();
    assert!(
        !svg.contains("fill=\"#000000\" opacity"),
        "no fill element for an overlay: {svg}"
    );
    assert!(svg.contains("url(#tex1)"));
}
