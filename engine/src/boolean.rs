//! `POST /v1/boolean`: union, intersect, difference and xor of two shapes, as contours.
//! Points are in any one coordinate space (the editor sends canvas pixels); the result is in the same space.

use axum::{Json, extract::rejection::JsonRejection, http::StatusCode};
use i_overlay::core::fill_rule::FillRule;
use i_overlay::core::overlay_rule::OverlayRule;
use i_overlay::float::single::SingleFloatOverlay;
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::{ApiError, map_json_rejection};

type Contours = Vec<Vec<[f64; 2]>>;
const MAX_POINTS: usize = 20_000;

#[derive(Debug, Deserialize)]
pub struct BooleanRequest {
    /// `union`, `intersect`, `difference` (a minus b) or `xor`.
    pub op: String,
    pub a: Contours,
    pub b: Contours,
}

#[derive(Debug, Serialize)]
pub struct BooleanResponse {
    /// Contours of the result; holes are separate contours (fill even-odd).
    pub path: Contours,
}

pub(crate) async fn handle(
    payload: Result<Json<BooleanRequest>, JsonRejection>,
) -> Result<Json<BooleanResponse>, ApiError> {
    let Json(req) = payload.map_err(map_json_rejection)?;
    run(&req).map(Json)
}

pub(crate) fn run(req: &BooleanRequest) -> Result<BooleanResponse, ApiError> {
    let bad = |msg: &str, field: &str| {
        ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "INVALID_INPUT",
            msg.to_string(),
        )
        .with_details(json!({ "field": field }))
    };
    let rule = match req.op.as_str() {
        "union" => OverlayRule::Union,
        "intersect" => OverlayRule::Intersect,
        "difference" => OverlayRule::Difference,
        "xor" => OverlayRule::Xor,
        _ => return Err(bad("op must be union, intersect, difference or xor", "op")),
    };
    for (name, side) in [("a", &req.a), ("b", &req.b)] {
        let total: usize = side.iter().map(Vec::len).sum();
        if side.is_empty() || total > MAX_POINTS || side.iter().any(|c| c.len() < 3) {
            return Err(bad(
                "each side needs contours of at least 3 points (max 20000 in total)",
                name,
            ));
        }
        if side
            .iter()
            .flatten()
            .any(|p| !p[0].is_finite() || !p[1].is_finite())
        {
            return Err(bad("points must be finite numbers", name));
        }
    }
    let shapes = req.a.overlay(&req.b, rule, FillRule::EvenOdd);
    Ok(BooleanResponse {
        path: shapes.into_iter().flatten().collect(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rect(x0: f64, y0: f64, x1: f64, y1: f64) -> Contours {
        vec![vec![[x0, y0], [x1, y0], [x1, y1], [x0, y1]]]
    }

    fn area(c: &Contours) -> f64 {
        c.iter()
            .map(|ring| {
                let s: f64 = (0..ring.len())
                    .map(|i| {
                        let (a, b) = (ring[i], ring[(i + 1) % ring.len()]);
                        a[0] * b[1] - b[0] * a[1]
                    })
                    .sum();
                s.abs() / 2.0
            })
            .sum()
    }

    fn go(op: &str, a: Contours, b: Contours) -> Result<BooleanResponse, ApiError> {
        run(&BooleanRequest {
            op: op.into(),
            a,
            b,
        })
    }

    #[test]
    fn overlapping_squares() {
        let (a, b) = (rect(0.0, 0.0, 4.0, 4.0), rect(2.0, 2.0, 6.0, 6.0));
        assert!((area(&go("union", a.clone(), b.clone()).unwrap().path) - 28.0).abs() < 1e-6);
        assert!((area(&go("intersect", a.clone(), b.clone()).unwrap().path) - 4.0).abs() < 1e-6);
        assert!((area(&go("difference", a.clone(), b.clone()).unwrap().path) - 12.0).abs() < 1e-6);
        assert!((area(&go("xor", a, b).unwrap().path) - 24.0).abs() < 1e-6);
    }

    #[test]
    fn difference_can_make_a_hole() {
        let out = go(
            "difference",
            rect(0.0, 0.0, 10.0, 10.0),
            rect(3.0, 3.0, 7.0, 7.0),
        )
        .unwrap();
        assert_eq!(out.path.len(), 2, "outer ring plus hole");
    }

    #[test]
    fn rejects_bad_input() {
        assert!(go("blend", rect(0.0, 0.0, 1.0, 1.0), rect(0.0, 0.0, 1.0, 1.0)).is_err());
        assert!(go("union", vec![], rect(0.0, 0.0, 1.0, 1.0)).is_err());
        assert!(
            go(
                "union",
                vec![vec![[0.0, 0.0], [1.0, 1.0]]],
                rect(0.0, 0.0, 1.0, 1.0)
            )
            .is_err()
        );
    }
}
