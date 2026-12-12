//! Colour grade for image layers (the "Resolve" part of the workflow): exposure,
//! contrast, saturation, white balance and vignette, applied after any filter.
//! Deterministic, per pixel, alpha preserved.

use axum::http::StatusCode;
use image::RgbaImage;
use serde::Deserialize;
use serde_json::json;

use crate::ApiError;

#[derive(Debug, Clone, Deserialize)]
pub struct Grade {
    /// Stops, -2..=2.
    #[serde(default)]
    pub exposure: f32,
    /// 0..=2, 1 = unchanged.
    #[serde(default = "one")]
    pub contrast: f32,
    /// 0..=2, 0 = black and white, 1 = unchanged.
    #[serde(default = "one")]
    pub saturation: f32,
    /// -1 (cool, blue) ..= 1 (warm, orange).
    #[serde(default)]
    pub temperature: f32,
    /// 0..=1: how much the corners darken.
    #[serde(default)]
    pub vignette: f32,
}

fn one() -> f32 {
    1.0
}

pub(crate) fn validate(g: &Grade, field: &str) -> Result<(), ApiError> {
    for (name, value, lo, hi) in [
        ("exposure", g.exposure, -2.0, 2.0),
        ("contrast", g.contrast, 0.0, 2.0),
        ("saturation", g.saturation, 0.0, 2.0),
        ("temperature", g.temperature, -1.0, 1.0),
        ("vignette", g.vignette, 0.0, 1.0),
    ] {
        // NaN also fails `contains`, so it is rejected too.
        if !(lo..=hi).contains(&value) {
            return Err(ApiError::new(
                StatusCode::UNPROCESSABLE_ENTITY,
                "INVALID_INPUT",
                format!("{name} must be between {lo} and {hi}"),
            )
            .with_details(json!({"field": format!("{field}.{name}"), "value": value})));
        }
    }
    Ok(())
}

pub(crate) fn apply(img: &mut RgbaImage, g: &Grade) {
    let gain = 2f32.powf(g.exposure);
    let warm = g.temperature * 0.12;
    let (cx, cy) = (img.width() as f32 / 2.0, img.height() as f32 / 2.0);
    let max_d2 = (cx * cx + cy * cy).max(1.0);
    for (x, y, p) in img.enumerate_pixels_mut() {
        let mut c = [p[0], p[1], p[2]].map(|v| v as f32 / 255.0 * gain);
        c = c.map(|v| (v - 0.5) * g.contrast + 0.5);
        let luma = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
        c = c.map(|v| luma + (v - luma) * g.saturation);
        c[0] += warm;
        c[2] -= warm;
        if g.vignette > 0.0 {
            let (dx, dy) = (x as f32 + 0.5 - cx, y as f32 + 0.5 - cy);
            let falloff = 1.0 - g.vignette * 0.85 * ((dx * dx + dy * dy) / max_d2);
            c = c.map(|v| v * falloff);
        }
        for (i, v) in c.into_iter().enumerate() {
            p[i] = (v.clamp(0.0, 1.0) * 255.0).round() as u8;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    fn neutral() -> Grade {
        Grade {
            exposure: 0.0,
            contrast: 1.0,
            saturation: 1.0,
            temperature: 0.0,
            vignette: 0.0,
        }
    }

    #[test]
    fn neutral_grade_is_identity() {
        let mut img = RgbaImage::from_fn(4, 4, |x, y| Rgba([x as u8 * 60, y as u8 * 60, 90, 200]));
        let before = img.clone();
        apply(&mut img, &neutral());
        assert_eq!(img, before);
    }

    #[test]
    fn zero_saturation_is_grey_and_warm_shifts_red_up() {
        let mut img = RgbaImage::from_pixel(1, 1, Rgba([200, 40, 40, 255]));
        apply(
            &mut img,
            &Grade {
                saturation: 0.0,
                ..neutral()
            },
        );
        let p = img.get_pixel(0, 0);
        assert!(p[0] == p[1] && p[1] == p[2]);

        let mut img = RgbaImage::from_pixel(1, 1, Rgba([100, 100, 100, 255]));
        apply(
            &mut img,
            &Grade {
                temperature: 1.0,
                ..neutral()
            },
        );
        let p = img.get_pixel(0, 0);
        assert!(p[0] > 100 && p[2] < 100 && p[3] == 255);
    }

    #[test]
    fn vignette_darkens_corners_not_centre() {
        let mut img = RgbaImage::from_pixel(101, 101, Rgba([200, 200, 200, 255]));
        apply(
            &mut img,
            &Grade {
                vignette: 1.0,
                ..neutral()
            },
        );
        assert!(img.get_pixel(0, 0)[0] < 60);
        assert!(img.get_pixel(50, 50)[0] >= 199);
    }

    #[test]
    fn out_of_range_and_nan_are_rejected() {
        assert!(
            validate(
                &Grade {
                    exposure: 3.0,
                    ..neutral()
                },
                "g"
            )
            .is_err()
        );
        assert!(
            validate(
                &Grade {
                    contrast: f32::NAN,
                    ..neutral()
                },
                "g"
            )
            .is_err()
        );
        assert!(validate(&neutral(), "g").is_ok());
    }
}
