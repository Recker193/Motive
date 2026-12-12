//! Spatial understanding of a Blender scene, for an AI that cannot see it.
//!
//! The bridge's `/v1/scene` lists objects with location, rotation, scale and (for objects Motive
//! made) a `kind`. This module turns that list into geometry an agent can reason about:
//! real extents, who touches or overlaps whom, what is floating, what the camera sees, and
//! helpers that compute where to put things (`place`) and where to put the camera (`frame`).
//! Pure computation: no Blender needed, so it is testable and also served at `/v1/spatial*`.
//!
//! Conventions (Blender): Z is up, Euler rotation order XYZ in degrees, a camera looks along
//! its local -Z with +X to its right and +Y up. Default primitives span -1..1 on each axis
//! (the plane has zero thickness), so half-extents are `scale`.
//! shortcut: boxes are axis-aligned bounds of the rotated primitive (loose for spheres and
//! rotated shapes) and objects without a `kind` (the user's own meshes) have unknown extent and
//! count as points; add object dimensions to the bridge's scene output to make them exact.

use axum::{Json, extract::rejection::JsonRejection, http::StatusCode};
use serde::Deserialize;
use serde_json::{Value, json};

use crate::{ApiError, map_json_rejection};

const MAX_OBJECTS: usize = 200;
const MAX_RELATION_OBJECTS: usize = 60;
const TOUCH: f64 = 0.02;
const DEFAULT_FOV: f64 = 39.6; // Blender's default 50 mm lens on a 36 mm sensor
const DEFAULT_ASPECT: f64 = 16.0 / 9.0;

type V3 = [f64; 3];

#[derive(Debug, Deserialize)]
struct Obj {
    name: String,
    #[serde(rename = "type", default)]
    ty: String,
    #[serde(default)]
    kind: Option<String>,
    location: V3,
    #[serde(default)]
    rotation_deg: V3,
    #[serde(default = "ones")]
    scale: V3,
}

#[derive(Debug, Deserialize)]
struct Cam {
    location: V3,
    #[serde(default)]
    rotation_deg: V3,
}

#[derive(Debug, Deserialize)]
pub(crate) struct Scene {
    objects: Vec<Obj>,
    #[serde(default)]
    camera: Option<Cam>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct SpatialRequest {
    scene: Scene,
    #[serde(default)]
    fov_deg: Option<f64>,
    #[serde(default)]
    aspect: Option<f64>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct PlaceRequest {
    scene: Scene,
    /// Existing object to move (its size is used) ...
    #[serde(default)]
    name: Option<String>,
    /// ... or a new primitive: kind + scale.
    #[serde(default)]
    kind: Option<String>,
    #[serde(default = "ones")]
    scale: V3,
    /// on_top_of | next_to | toward_camera | on_ground
    relation: String,
    #[serde(default)]
    target: Option<String>,
    /// +x | -x | +y | -y for next_to (default +x).
    #[serde(default)]
    direction: Option<String>,
    #[serde(default)]
    gap: f64,
}

#[derive(Debug, Deserialize)]
pub(crate) struct FrameRequest {
    scene: Scene,
    #[serde(default)]
    names: Vec<String>,
    #[serde(default = "d_az")]
    azimuth_deg: f64,
    #[serde(default = "d_el")]
    elevation_deg: f64,
    #[serde(default)]
    fov_deg: Option<f64>,
    #[serde(default)]
    aspect: Option<f64>,
    #[serde(default = "d_margin")]
    margin: f64,
}

fn ones() -> V3 {
    [1.0; 3]
}
fn d_az() -> f64 {
    -60.0
}
fn d_el() -> f64 {
    25.0
}
fn d_margin() -> f64 {
    1.2
}

fn bad(field: &str, m: impl Into<String>) -> ApiError {
    ApiError::new(StatusCode::UNPROCESSABLE_ENTITY, "INVALID_INPUT", m)
        .with_details(json!({ "field": field }))
}

// ---- geometry -------------------------------------------------------------------------

fn rot_matrix(deg: V3) -> [[f64; 3]; 3] {
    let [x, y, z] = deg.map(f64::to_radians);
    let (sx, cx, sy, cy, sz, cz) = (x.sin(), x.cos(), y.sin(), y.cos(), z.sin(), z.cos());
    // R = Rz * Ry * Rx (Blender "XYZ" Euler)
    [
        [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx],
        [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx],
        [-sy, cy * sx, cy * cx],
    ]
}

fn mul(m: &[[f64; 3]; 3], v: V3) -> V3 {
    [0, 1, 2].map(|r| m[r][0] * v[0] + m[r][1] * v[1] + m[r][2] * v[2])
}
fn sub(a: V3, b: V3) -> V3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
fn dot(a: V3, b: V3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn r2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}
fn r2v(v: V3) -> V3 {
    v.map(r2)
}

/// Half-extents of the unscaled primitive; `None` when the shape is not known.
fn base_half(o: &Obj) -> Option<V3> {
    match o.kind.as_deref()? {
        "cube" | "sphere" | "cylinder" | "cone" => Some([1.0, 1.0, 1.0]),
        "plane" => Some([1.0, 1.0, 0.0]),
        _ => None,
    }
}

#[derive(Debug, Clone)]
struct Shape {
    name: String,
    ty: String,
    kind: Option<String>,
    min: V3,
    max: V3,
    solid: bool,
    known: bool,
}

impl Shape {
    fn center(&self) -> V3 {
        [0, 1, 2].map(|i| (self.min[i] + self.max[i]) / 2.0)
    }
    fn size(&self) -> V3 {
        [0, 1, 2].map(|i| self.max[i] - self.min[i])
    }
}

fn world_box(loc: V3, rot: V3, scale: V3, half: V3) -> (V3, V3) {
    let m = rot_matrix(rot);
    let (mut lo, mut hi) = ([f64::MAX; 3], [f64::MIN; 3]);
    for sx in [-1.0, 1.0] {
        for sy in [-1.0, 1.0] {
            for sz in [-1.0, 1.0] {
                let local = [
                    sx * half[0] * scale[0],
                    sy * half[1] * scale[1],
                    sz * half[2] * scale[2],
                ];
                let w = mul(&m, local);
                for i in 0..3 {
                    lo[i] = lo[i].min(loc[i] + w[i]);
                    hi[i] = hi[i].max(loc[i] + w[i]);
                }
            }
        }
    }
    (lo, hi)
}

fn shapes(scene: &Scene) -> Result<Vec<Shape>, ApiError> {
    if scene.objects.len() > MAX_OBJECTS {
        return Err(bad(
            "scene.objects",
            format!("at most {MAX_OBJECTS} objects"),
        ));
    }
    Ok(scene
        .objects
        .iter()
        .map(|o| {
            let half = base_half(o);
            let (min, max) = world_box(
                o.location,
                o.rotation_deg,
                o.scale,
                half.unwrap_or([0.0; 3]),
            );
            Shape {
                name: o.name.clone(),
                ty: o.ty.clone(),
                kind: o.kind.clone(),
                min,
                max,
                solid: o.ty == "MESH",
                known: half.is_some(),
            }
        })
        .collect())
}

/// Per-axis gap (negative = overlap depth).
fn gaps(a: &Shape, b: &Shape) -> V3 {
    [0, 1, 2].map(|i| (a.min[i] - b.max[i]).max(b.min[i] - a.max[i]))
}

fn camera_basis(c: &Cam) -> (V3, V3, V3) {
    let m = rot_matrix(c.rotation_deg);
    (
        mul(&m, [1.0, 0.0, 0.0]),
        mul(&m, [0.0, 1.0, 0.0]),
        mul(&m, [0.0, 0.0, -1.0]),
    )
}

fn fovs(fov: Option<f64>, aspect: Option<f64>) -> Result<(f64, f64), ApiError> {
    let fov = fov.unwrap_or(DEFAULT_FOV);
    let aspect = aspect.unwrap_or(DEFAULT_ASPECT);
    if !(5.0..=170.0).contains(&fov) {
        return Err(bad("fov_deg", "fov_deg must be between 5 and 170"));
    }
    if !(0.2..=5.0).contains(&aspect) {
        return Err(bad("aspect", "aspect must be between 0.2 and 5"));
    }
    let h = (fov / 2.0).to_radians().tan();
    Ok((h, h / aspect)) // tan of half horizontal and half vertical FOV
}

fn word(v: f64, neg: &'static str, pos: &'static str) -> &'static str {
    if v < -0.25 {
        neg
    } else if v > 0.25 {
        pos
    } else {
        "centre"
    }
}

// ---- analysis -------------------------------------------------------------------------

pub(crate) fn analyse(req: &SpatialRequest) -> Result<Value, ApiError> {
    let sh = shapes(&req.scene)?;
    let (th, tv) = fovs(req.fov_deg, req.aspect)?;
    let solids: Vec<&Shape> = sh.iter().filter(|s| s.solid && s.known).collect();
    let ground = solids.iter().map(|s| s.min[2]).fold(f64::MAX, f64::min);
    let ground = if solids.is_empty() { 0.0 } else { ground };

    let cam = req.scene.camera.as_ref().map(|c| (c, camera_basis(c)));
    let mut objects = Vec::new();
    let mut issues = Vec::new();
    let mut in_view = 0;
    for s in &sh {
        let mut o = json!({
            "name": s.name, "type": s.ty, "kind": s.kind,
            "center": r2v(s.center()), "size": r2v(s.size()),
            "min": r2v(s.min), "max": r2v(s.max),
            "extent_known": s.known,
        });
        if let Some((c, (right, up, fwd))) = &cam {
            let d = sub(s.center(), c.location);
            let (x, y, z) = (dot(d, *right), dot(d, *up), dot(d, *fwd));
            let visible = z > 0.0 && (x / z).abs() <= th && (y / z).abs() <= tv;
            if s.solid {
                if visible {
                    in_view += 1
                } else {
                    issues.push(json!({"kind": "out_of_view", "objects": [s.name], "message": format!("{} is not inside the camera view", s.name)}));
                }
            }
            o["camera"] = if z > 0.0 {
                let (sx, sy) = (x / (z * th), y / (z * tv));
                json!({"in_view": visible, "depth": r2(z), "screen": [r2(sx), r2(sy)],
                       "where": format!("{} {}", word(sy, "lower", "upper"), word(sx, "left", "right")).replace("centre centre", "centre")})
            } else {
                json!({"in_view": false, "depth": r2(z), "where": "behind the camera"})
            };
        }
        objects.push(o);
    }

    // Pairwise relations among known solid objects.
    let rel_set: Vec<&Shape> = solids.iter().copied().take(MAX_RELATION_OBJECTS).collect();
    let mut relations = Vec::new();
    let mut supported = vec![false; rel_set.len()];
    for (i, a) in rel_set.iter().enumerate() {
        for (j, b) in rel_set.iter().enumerate().skip(i + 1) {
            let g = gaps(a, b);
            let overlap_xy = g[0] < 0.0 && g[1] < 0.0;
            if g.iter().all(|v| *v < 0.0) {
                let depth = -g.iter().cloned().fold(f64::MIN, f64::max);
                relations.push(json!({"a": a.name, "b": b.name, "relation": "overlapping", "depth": r2(depth)}));
                if depth > 0.05 {
                    issues.push(json!({"kind": "interpenetrating", "objects": [a.name, b.name], "message": format!("{} and {} overlap by {:.2}", a.name, b.name, depth)}));
                }
            } else if overlap_xy && (a.min[2] - b.max[2]).abs() <= TOUCH {
                relations.push(json!({"a": a.name, "b": b.name, "relation": "on_top_of"}));
                supported[i] = true;
            } else if overlap_xy && (b.min[2] - a.max[2]).abs() <= TOUCH {
                relations.push(json!({"a": b.name, "b": a.name, "relation": "on_top_of"}));
                supported[j] = true;
            } else {
                let dist = g.iter().map(|v| v.max(0.0).powi(2)).sum::<f64>().sqrt();
                if dist <= TOUCH {
                    relations.push(json!({"a": a.name, "b": b.name, "relation": "touching"}));
                }
            }
            // supported also when a sits in the XY footprint of b with its base inside b's top band
            if overlap_xy
                && a.min[2] < b.max[2]
                && a.min[2] >= b.max[2] - 0.5 * b.size()[2].max(0.0)
                && a.center()[2] > b.center()[2]
            {
                supported[i] = true;
            }
        }
    }
    for (i, a) in rel_set.iter().enumerate() {
        if a.min[2] > ground + 0.05 && !supported[i] {
            issues.push(json!({"kind": "floating", "objects": [a.name],
                "message": format!("{} floats {:.2} above the ground with nothing under it", a.name, a.min[2] - ground),
                "fix": {"op": "set_transform", "name": a.name, "location": r2v([a.center()[0], a.center()[1], a.center()[2] - (a.min[2] - ground)])}}));
        }
    }

    // Nearest neighbour per solid object, by box distance.
    let mut nearest = Vec::new();
    for a in &solids {
        let best = solids
            .iter()
            .filter(|b| b.name != a.name)
            .map(|b| {
                let g = gaps(a, b);
                (
                    g.iter().map(|v| v.max(0.0).powi(2)).sum::<f64>().sqrt(),
                    &b.name,
                )
            })
            .min_by(|x, y| x.0.total_cmp(&y.0));
        if let Some((d, n)) = best {
            nearest.push(json!({"object": a.name, "nearest": n, "gap": r2(d)}));
        }
    }

    let (mut lo, mut hi) = ([f64::MAX; 3], [f64::MIN; 3]);
    for s in &solids {
        for i in 0..3 {
            lo[i] = lo[i].min(s.min[i]);
            hi[i] = hi[i].max(s.max[i]);
        }
    }
    let bounds = if solids.is_empty() {
        Value::Null
    } else {
        json!({"min": r2v(lo), "max": r2v(hi), "size": r2v(sub(hi, lo))})
    };
    let unknown = sh.iter().filter(|s| s.solid && !s.known).count();
    let mut summary = format!(
        "{} objects ({} solid with known size{}). Ground at z={:.2}.",
        sh.len(),
        solids.len(),
        if unknown > 0 {
            format!(", {unknown} meshes of unknown size treated as points")
        } else {
            String::new()
        },
        ground
    );
    if let Some((c, (_, _, fwd))) = &cam {
        summary += &format!(
            " Camera at {:?} looks toward ({:.2}, {:.2}, {:.2}); {} of {} solid objects are in view.",
            r2v(c.location),
            fwd[0],
            fwd[1],
            fwd[2],
            in_view,
            sh.iter().filter(|s| s.solid).count()
        );
    } else {
        summary += " No camera in the scene.";
    }
    if issues.is_empty() {
        summary += " No spatial problems found.";
    } else {
        summary += &format!(" {} problem(s) found.", issues.len());
    }
    Ok(json!({
        "summary": summary, "axes": "Z up; +X right, +Y away from the default front view; camera looks along local -Z",
        "ground_z": r2(ground), "bounds": bounds, "objects": objects, "relations": relations,
        "nearest": nearest, "issues": issues,
        "truncated_relations": solids.len() > MAX_RELATION_OBJECTS,
    }))
}

// ---- placement ------------------------------------------------------------------------

pub(crate) fn place(req: &PlaceRequest) -> Result<Value, ApiError> {
    let sh = shapes(&req.scene)?;
    let find = |n: &str, field: &str| {
        sh.iter()
            .find(|s| s.name == n)
            .ok_or_else(|| bad(field, format!("no object named {n:?} in the scene")))
    };
    // Half size of the thing being placed, and its current rotation-aware extent.
    let (half, name) = match (&req.name, &req.kind) {
        (Some(n), _) => {
            let s = find(n, "name")?;
            (s.size().map(|v| v / 2.0), Some(n.clone()))
        }
        (None, Some(k)) => {
            let probe = Obj {
                name: String::new(),
                ty: "MESH".into(),
                kind: Some(k.clone()),
                location: [0.0; 3],
                rotation_deg: [0.0; 3],
                scale: req.scale,
            };
            let h = base_half(&probe)
                .ok_or_else(|| bad("kind", "kind must be cube, sphere, plane, cylinder or cone"))?;
            ([0, 1, 2].map(|i| h[i] * req.scale[i]), None)
        }
        (None, None) => {
            return Err(bad(
                "name",
                "give name (an existing object) or kind (a new primitive)",
            ));
        }
    };
    let ground = sh
        .iter()
        .filter(|s| s.solid && s.known)
        .map(|s| s.min[2])
        .fold(f64::MAX, f64::min);
    let ground = if ground == f64::MAX { 0.0 } else { ground };
    let target = |field| -> Result<&Shape, ApiError> {
        let t = req
            .target
            .as_deref()
            .ok_or_else(|| bad(field, "this relation needs a target object"))?;
        find(t, "target")
    };
    let loc: V3 = match req.relation.as_str() {
        "on_ground" => {
            let c = name
                .as_deref()
                .map(|n| find(n, "name"))
                .transpose()?
                .map(Shape::center)
                .unwrap_or([0.0; 3]);
            [c[0], c[1], ground + half[2] + req.gap]
        }
        "on_top_of" => {
            let t = target("target")?;
            let c = t.center();
            [c[0], c[1], t.max[2] + half[2] + req.gap]
        }
        "next_to" => {
            let t = target("target")?;
            let c = t.center();
            let (axis, sign) = match req.direction.as_deref().unwrap_or("+x") {
                "+x" => (0, 1.0),
                "-x" => (0, -1.0),
                "+y" => (1, 1.0),
                "-y" => (1, -1.0),
                _ => return Err(bad("direction", "direction must be +x, -x, +y or -y")),
            };
            let mut l = [c[0], c[1], t.min[2] + half[2]]; // rest on the same level as the target's base
            l[axis] = if sign > 0.0 {
                t.max[axis] + half[axis] + req.gap
            } else {
                t.min[axis] - half[axis] - req.gap
            };
            l
        }
        "toward_camera" => {
            let t = target("target")?;
            let cam = req
                .scene
                .camera
                .as_ref()
                .ok_or_else(|| bad("relation", "the scene has no camera"))?;
            let c = t.center();
            let (dx, dy) = (cam.location[0] - c[0], cam.location[1] - c[1]);
            let n = dx.hypot(dy).max(1e-9);
            let reach = (t.size()[0].hypot(t.size()[1]) + half[0].hypot(half[1])) / 2.0 + req.gap;
            [
                c[0] + dx / n * reach,
                c[1] + dy / n * reach,
                t.min[2] + half[2],
            ]
        }
        other => {
            return Err(bad(
                "relation",
                format!(
                    "unknown relation {other:?}; use on_top_of, next_to, toward_camera or on_ground"
                ),
            ));
        }
    };
    let loc = r2v(loc);
    let op = match &name {
        Some(n) => json!({"op": "set_transform", "name": n, "location": loc}),
        None => {
            json!({"op": "add_primitive", "kind": req.kind, "location": loc, "scale": req.scale})
        }
    };
    Ok(json!({"location": loc, "op": op, "note": "pass op inside blender_ops"}))
}

// ---- camera framing -------------------------------------------------------------------

pub(crate) fn frame(req: &FrameRequest) -> Result<Value, ApiError> {
    let sh = shapes(&req.scene)?;
    let chosen: Vec<&Shape> = if req.names.is_empty() {
        sh.iter().filter(|s| s.solid && s.known).collect()
    } else {
        req.names
            .iter()
            .map(|n| {
                sh.iter()
                    .find(|s| &s.name == n)
                    .ok_or_else(|| bad("names", format!("no object named {n:?}")))
            })
            .collect::<Result<_, _>>()?
    };
    if chosen.is_empty() {
        return Err(bad(
            "names",
            "nothing to frame: the scene has no solid objects of known size",
        ));
    }
    if !(0.0..=89.0).contains(&req.elevation_deg) || !(1.0..=5.0).contains(&req.margin) {
        return Err(bad(
            "elevation_deg",
            "elevation_deg must be 0..89 and margin 1..5",
        ));
    }
    let (th, tv) = fovs(req.fov_deg, req.aspect)?;
    let (mut lo, mut hi) = ([f64::MAX; 3], [f64::MIN; 3]);
    for s in &chosen {
        for i in 0..3 {
            lo[i] = lo[i].min(s.min[i]);
            hi[i] = hi[i].max(s.max[i]);
        }
    }
    let centre = [0, 1, 2].map(|i| (lo[i] + hi[i]) / 2.0);
    let radius = (sub(hi, lo).iter().map(|v| v * v).sum::<f64>()).sqrt() / 2.0;
    let half_fov = th.min(tv).atan();
    let dist = (radius * req.margin / half_fov.sin()).max(0.5);
    let (az, el) = (req.azimuth_deg.to_radians(), req.elevation_deg.to_radians());
    let (cx, cy) = (az.cos(), az.sin());
    let loc = [
        centre[0] + dist * el.cos() * cx,
        centre[1] + dist * el.cos() * cy,
        centre[2] + dist * el.sin(),
    ];
    let rot = [90.0 - req.elevation_deg, 0.0, cx.atan2(-cy).to_degrees()];
    Ok(json!({
        "location": r2v(loc), "rotation_deg": r2v(rot), "distance": r2(dist),
        "looking_at": r2v(centre), "op": {"op": "set_camera", "location": r2v(loc), "rotation_deg": r2v(rot)},
        "note": "pass op inside blender_ops",
    }))
}

// ---- routes ---------------------------------------------------------------------------

macro_rules! route {
    ($name:ident, $req:ty, $f:path) => {
        pub(crate) async fn $name(
            p: Result<Json<$req>, JsonRejection>,
        ) -> Result<Json<Value>, ApiError> {
            let Json(req) = p.map_err(map_json_rejection)?;
            $f(&req).map(Json)
        }
    };
}
route!(handle, SpatialRequest, analyse);
route!(handle_place, PlaceRequest, place);
route!(handle_frame, FrameRequest, frame);

#[cfg(test)]
mod tests {
    use super::*;

    fn scene(v: Value) -> Scene {
        serde_json::from_value(v).unwrap()
    }
    fn obj(name: &str, kind: &str, loc: V3, scale: V3) -> Value {
        json!({"name": name, "type": "MESH", "kind": kind, "location": loc, "rotation_deg": [0,0,0], "scale": scale})
    }
    fn issue_kinds(v: &Value) -> Vec<String> {
        v["issues"]
            .as_array()
            .unwrap()
            .iter()
            .map(|i| i["kind"].as_str().unwrap().to_string())
            .collect()
    }

    #[test]
    fn rotation_widens_the_box_and_scale_sets_the_size() {
        let (lo, hi) = world_box([0.0; 3], [0.0, 0.0, 45.0], [1.0; 3], [1.0, 1.0, 1.0]);
        assert!((hi[0] - 2f64.sqrt()).abs() < 1e-9 && (lo[0] + 2f64.sqrt()).abs() < 1e-9);
        let (lo, hi) = world_box([1.0, 2.0, 3.0], [0.0; 3], [2.0, 1.0, 0.5], [1.0; 3]);
        assert_eq!((lo, hi), ([-1.0, 1.0, 2.5], [3.0, 3.0, 3.5]));
    }

    #[test]
    fn finds_stacking_overlap_and_floating() {
        let s = scene(json!({"objects": [
            obj("Table", "cube", [0.0, 0.0, 0.5], [2.0, 2.0, 0.5]),
            obj("Cup", "cylinder", [0.0, 0.0, 1.5], [0.3, 0.3, 0.5]),     // sits on the table
            obj("Ghost", "sphere", [6.0, 0.0, 4.0], [0.5, 0.5, 0.5]),     // floating
            obj("Clip", "cube", [1.5, 0.0, 0.5], [1.0, 1.0, 0.5]),        // pokes into the table
        ]}));
        let out = analyse(&SpatialRequest {
            scene: s,
            fov_deg: None,
            aspect: None,
        })
        .unwrap();
        let rel = out["relations"].to_string();
        assert!(
            rel.contains(r#""a":"Cup","b":"Table","relation":"on_top_of""#),
            "{rel}"
        );
        assert!(rel.contains("overlapping"), "{rel}");
        let kinds = issue_kinds(&out);
        assert!(
            kinds.contains(&"floating".to_string())
                && kinds.contains(&"interpenetrating".to_string()),
            "{kinds:?}"
        );
        let floating = out["issues"]
            .as_array()
            .unwrap()
            .iter()
            .find(|i| i["kind"] == "floating")
            .unwrap();
        assert_eq!(floating["objects"][0], "Ghost");
        assert_eq!(out["ground_z"], 0.0);
        assert_eq!(
            out["issues"]
                .as_array()
                .unwrap()
                .iter()
                .filter(|i| i["kind"] == "floating")
                .count(),
            1,
            "the cup is supported"
        );
    }

    #[test]
    fn camera_sees_what_is_ahead_and_not_what_is_behind() {
        // Camera at -10 on Y looking along +Y (rotation 90,0,0).
        let s = scene(json!({
            "objects": [obj("Ahead", "cube", [0.0, 0.0, 0.0], [1.0; 3]), obj("Behind", "cube", [0.0, -20.0, 0.0], [1.0; 3]),
                        obj("Side", "cube", [30.0, 0.0, 0.0], [1.0; 3])],
            "camera": {"location": [0.0, -10.0, 0.0], "rotation_deg": [90.0, 0.0, 0.0]}}));
        let out = analyse(&SpatialRequest {
            scene: s,
            fov_deg: None,
            aspect: None,
        })
        .unwrap();
        let by = |n: &str| {
            out["objects"]
                .as_array()
                .unwrap()
                .iter()
                .find(|o| o["name"] == n)
                .unwrap()
                .clone()
        };
        assert_eq!(by("Ahead")["camera"]["in_view"], true);
        assert_eq!(by("Behind")["camera"]["in_view"], false);
        assert_eq!(by("Behind")["camera"]["where"], "behind the camera");
        assert_eq!(by("Side")["camera"]["in_view"], false);
        assert_eq!(
            out["issues"]
                .as_array()
                .unwrap()
                .iter()
                .filter(|i| i["kind"] == "out_of_view")
                .count(),
            2
        );
    }

    #[test]
    fn place_stacks_and_sits_beside_without_overlap() {
        let s =
            || scene(json!({"objects": [obj("Table", "cube", [0.0, 0.0, 1.0], [2.0, 2.0, 1.0])]}));
        let top = place(&PlaceRequest {
            scene: s(),
            name: None,
            kind: Some("sphere".into()),
            scale: [0.5; 3],
            relation: "on_top_of".into(),
            target: Some("Table".into()),
            direction: None,
            gap: 0.0,
        })
        .unwrap();
        assert_eq!(top["location"], json!([0.0, 0.0, 2.5]));
        let side = place(&PlaceRequest {
            scene: s(),
            name: None,
            kind: Some("cube".into()),
            scale: [0.5; 3],
            relation: "next_to".into(),
            target: Some("Table".into()),
            direction: Some("-x".into()),
            gap: 0.1,
        })
        .unwrap();
        assert_eq!(side["location"], json!([-2.6, 0.0, 0.5]));
        assert_eq!(side["op"]["kind"], "cube");
        let err = place(&PlaceRequest {
            scene: s(),
            name: None,
            kind: Some("cube".into()),
            scale: [1.0; 3],
            relation: "on_top_of".into(),
            target: Some("Nope".into()),
            direction: None,
            gap: 0.0,
        });
        assert!(err.is_err());
    }

    #[test]
    fn framed_camera_looks_at_the_target_and_fits_it() {
        let s = scene(json!({"objects": [obj("A", "cube", [4.0, -2.0, 1.0], [1.0; 3])]}));
        let out = frame(&FrameRequest {
            scene: s,
            names: vec![],
            azimuth_deg: 30.0,
            elevation_deg: 40.0,
            fov_deg: None,
            aspect: None,
            margin: 1.2,
        })
        .unwrap();
        let (loc, rot) = (
            out["location"].as_array().unwrap(),
            out["rotation_deg"].as_array().unwrap(),
        );
        let loc: V3 = [0, 1, 2].map(|i| loc[i].as_f64().unwrap());
        let rot: V3 = [0, 1, 2].map(|i| rot[i].as_f64().unwrap());
        let fwd = mul(&rot_matrix(rot), [0.0, 0.0, -1.0]);
        let to_target = sub([4.0, -2.0, 1.0], loc);
        let len = dot(to_target, to_target).sqrt();
        assert!(
            dot(fwd, to_target) / len > 0.999,
            "camera must point at the target"
        );
        // the whole box fits the narrower field of view
        let (th, tv) = fovs(None, None).unwrap();
        let d = out["distance"].as_f64().unwrap();
        assert!(
            d * th.min(tv) >= 3f64.sqrt() * 1.0,
            "distance {d} too small"
        );
    }
}
