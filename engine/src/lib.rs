use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, rejection::JsonRejection},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{delete, get, post},
};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use image::{
    ImageFormat, ImageReader, Limits, Rgba, RgbaImage,
    imageops::{self, FilterType},
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::io::Cursor;

mod animate;
mod batch;
pub mod blender;
mod boolean;
mod check;
pub mod filter;
pub mod grade;
mod kitpreview;
mod kits;
mod paint;
pub mod palette;
mod plugins;
mod poly;
mod previews;
mod resize;
mod spatial;
mod svg;
mod text;
mod variants;

const MAX_DIMENSION: u32 = 4096;
const MAX_TEXT_CHARS: usize = 200;
const MIN_TEXT_SIZE: u32 = 8;
const MAX_TEXT_SIZE: u32 = 512;
const MAX_BODY_BYTES: usize = 20 * 1024 * 1024;
// 4096*4096*4 bytes (RGBA8) max allocation guard for decode-bomb safety.
const MAX_ALLOC_BYTES: u64 = 64 * 1024 * 1024;

/// Stateless routes: safe to expose to the internet (renders, checks, previews of kits).
fn public_routes() -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/v1/render", post(render))
        .route("/v1/filter", post(filter::handle))
        .route("/v1/palette", post(palette::handle))
        .route("/v1/boolean", post(boolean::handle))
        .route("/v1/animate", post(animate::handle))
        .route("/v1/svg", post(svg::handle))
        .route("/v1/batch", post(batch::handle))
        .route("/v1/variants", post(variants::handle))
        .route("/v1/check", post(check::handle))
        .route("/v1/resize", post(resize::handle))
        .route("/v1/kits", get(kits::list))
        .route("/v1/kits/combine", post(kits::combine))
        .route("/v1/kits/preview", post(kitpreview::handle))
        .route("/v1/kits/apply", post(kitpreview::handle_apply))
        .route("/v1/spatial", post(spatial::handle))
        .route("/v1/spatial/place", post(spatial::handle_place))
        .route("/v1/spatial/frame", post(spatial::handle_frame))
}

/// Routes that write to disk, hold state or call out: only for a local, single-user engine.
fn local_routes() -> Router {
    Router::new()
        .route("/v1/kits", post(kits::create))
        .route("/v1/kits/{id}", delete(kits::remove))
        .route(
            "/v1/previews",
            get(previews::list)
                .post(previews::push)
                .delete(previews::clear),
        )
        .route("/v1/previews/{id}/image", get(previews::image))
        .route("/v1/plugins", get(plugins::list))
        .route("/v1/plugins/{id}/send", post(plugins::send))
}

/// The full engine, for loopback use.
pub fn app() -> Router {
    public_routes()
        .merge(local_routes())
        .layer(DefaultBodyLimit::max(MAX_BODY_BYTES))
}

/// For a hosted engine (`MOTIVE_BIND` not loopback): no kit writes, previews or plugin webhooks,
/// because the engine has no login. shortcut: still unauthenticated and unthrottled, so put it
/// behind a rate limit or the backend before real traffic.
pub fn public_app() -> Router {
    public_routes().layer(DefaultBodyLimit::max(MAX_BODY_BYTES))
}

async fn health() -> Json<Value> {
    Json(json!({
        "status": "ok",
        "version": env!("CARGO_PKG_VERSION")
    }))
}

#[derive(Debug, Clone, Deserialize)]
pub struct RenderRequest {
    pub width: u32,
    pub height: u32,
    pub background: String,
    #[serde(default)]
    pub layers: Vec<Layer>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Layer {
    Image {
        image: String,
        x: i64,
        y: i64,
        w: u32,
        h: u32,
        #[serde(default)]
        #[allow(dead_code)]
        filter: Option<String>,
        /// "fill" (default): stretch to w x h. "cover": scale to fill w x h keeping the
        /// aspect ratio, then crop the centre, so photos are never distorted.
        #[serde(default)]
        fit: Option<String>,
        /// 1.0..=4.0, default 1.0: zoom into the centre of the image inside its own box.
        #[serde(default)]
        zoom: Option<f32>,
        /// Colour grade applied after `filter`.
        #[serde(default)]
        grade: Option<grade::Grade>,
        /// Degrees clockwise around the layer's box centre.
        #[serde(default)]
        rotation: Option<f32>,
        #[serde(default)]
        animate: Option<animate::Animate>,
    },
    Shape {
        shape: String,
        x: i64,
        y: i64,
        w: u32,
        h: u32,
        color: String,
        /// 0.0..=1.0, default 1.0. With `to_opacity`, the rect fades vertically from
        /// `opacity` (top) to `to_opacity` (bottom): a scrim behind poster titles.
        #[serde(default)]
        opacity: Option<f32>,
        #[serde(default)]
        to_opacity: Option<f32>,
        /// Gradient from `color` to `gradient.to` (linear or radial).
        #[serde(default)]
        gradient: Option<paint::Gradient>,
        /// Pattern over the fill: stripes, dots, grid, checker or noise.
        #[serde(default)]
        texture: Option<paint::Texture>,
        /// For `shape: "polygon"`: contours of [x, y] points in 0..1 box coordinates, filled even-odd
        /// (so a nested contour is a hole). Hexagons, stars, edited nodes and boolean results use this.
        #[serde(default)]
        path: Option<poly::Contours>,
        /// Degrees clockwise around the layer's box centre.
        #[serde(default)]
        rotation: Option<f32>,
        #[serde(default)]
        animate: Option<animate::Animate>,
    },
    Text {
        text: String,
        x: i64,
        y: i64,
        size: u32,
        color: String,
        /// Degrees clockwise around the layer's box centre.
        #[serde(default)]
        rotation: Option<f32>,
        #[serde(default)]
        animate: Option<animate::Animate>,
    },
}

#[derive(Debug, Serialize)]
struct RenderResponse {
    image: String,
    width: u32,
    height: u32,
}

#[derive(Debug, Serialize)]
struct ErrorResponse {
    error: ErrorBody,
}

#[derive(Debug, Serialize)]
struct ErrorBody {
    code: &'static str,
    message: String,
    details: Value,
}

#[derive(Debug)]
pub(crate) struct ApiError {
    pub(crate) status: StatusCode,
    pub(crate) code: &'static str,
    pub(crate) message: String,
    pub(crate) details: Value,
}

impl ApiError {
    pub(crate) fn new(status: StatusCode, code: &'static str, message: impl Into<String>) -> Self {
        Self {
            status,
            code,
            message: message.into(),
            details: json!({}),
        }
    }

    pub(crate) fn with_details(mut self, details: Value) -> Self {
        self.details = details;
        self
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let body = ErrorResponse {
            error: ErrorBody {
                code: self.code,
                message: self.message,
                details: self.details,
            },
        };
        (self.status, Json(body)).into_response()
    }
}

pub(crate) fn map_json_rejection(err: JsonRejection) -> ApiError {
    match &err {
        JsonRejection::JsonDataError(_) => ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "INVALID_INPUT",
            err.body_text(),
        ),
        JsonRejection::JsonSyntaxError(_) => {
            ApiError::new(StatusCode::BAD_REQUEST, "BAD_JSON", err.body_text())
        }
        JsonRejection::MissingJsonContentType(_) => ApiError::new(
            StatusCode::UNSUPPORTED_MEDIA_TYPE,
            "UNSUPPORTED_MEDIA_TYPE",
            err.body_text(),
        ),
        JsonRejection::BytesRejection(bytes_err) => {
            let msg = bytes_err.to_string();
            let lower = msg.to_lowercase();
            if lower.contains("too large") || lower.contains("length limit exceeded") {
                ApiError::new(
                    StatusCode::PAYLOAD_TOO_LARGE,
                    "PAYLOAD_TOO_LARGE",
                    "request body exceeds 20 MB limit",
                )
            } else {
                ApiError::new(StatusCode::BAD_REQUEST, "BAD_REQUEST", msg)
            }
        }
        _ => ApiError::new(StatusCode::BAD_REQUEST, "BAD_REQUEST", err.body_text()),
    }
}

async fn render(
    payload: Result<Json<RenderRequest>, JsonRejection>,
) -> Result<Json<RenderResponse>, ApiError> {
    let Json(req) = payload.map_err(map_json_rejection)?;
    render_sync(&req).map(Json)
}

fn render_sync(req: &RenderRequest) -> Result<RenderResponse, ApiError> {
    validate_render_request(req)?;
    let canvas = compose(req)?;
    Ok(RenderResponse {
        image: encode_png_base64(&canvas)?,
        width: req.width,
        height: req.height,
    })
}

/// Run an endpoint without HTTP, with the same validation and JSON shapes as the
/// routes. Used by the MCP server (`src/bin/motive-mcp.rs`). On error returns
/// the HTTP status and the `{"error": {...}}` body.
pub fn call(endpoint: &str, body: Value) -> Result<Value, (u16, Value)> {
    fn parse<T: serde::de::DeserializeOwned>(body: Value) -> Result<T, ApiError> {
        serde_json::from_value(body)
            .map_err(|e| ApiError::new(StatusCode::BAD_REQUEST, "BAD_REQUEST", e.to_string()))
    }
    fn to_value<T: Serialize>(v: T) -> Value {
        serde_json::to_value(v).expect("response types serialise")
    }
    let result = match endpoint {
        "render" => parse(body).and_then(|r| render_sync(&r)).map(to_value),
        "svg" => parse(body).and_then(|r| svg::run(&r)).map(to_value),
        "animate" => parse(body).and_then(|r| animate::run(&r)).map(to_value),
        "palette" => parse(body).and_then(palette::run).map(to_value),
        "boolean" => parse(body).and_then(|r| boolean::run(&r)).map(to_value),
        "batch" => parse(body).and_then(|r| batch::run(&r)).map(to_value),
        "variants" => parse(body).and_then(|r| variants::run(&r)).map(to_value),
        "check" => parse(body).and_then(|r| check::run(&r)),
        "resize" => parse(body).and_then(|r| resize::run(&r)),
        "kits" => kits::list_json(),
        "kit_apply" => parse(body).and_then(|r| kitpreview::apply_json(&r)),
        "kit_preview" => parse(body).and_then(|r| kitpreview::run(&r)),
        "kit_save" => parse(body).and_then(kits::save_json),
        "kit_delete" => kits::delete_json(body["id"].as_str().unwrap_or_default()),
        "combine" => parse(body).and_then(|r| kits::combine_json(&r)),
        "spatial" => parse(body).and_then(|r| spatial::analyse(&r)),
        "spatial_place" => parse(body).and_then(|r| spatial::place(&r)),
        "spatial_frame" => parse(body).and_then(|r| spatial::frame(&r)),
        "preview_push" => parse(body).and_then(|r| previews::push_json(&r)),
        "previews" => Ok(previews::list_json()),
        "plugins" => plugins::list_json(),
        "plugin_send" => {
            let id = body["plugin"].as_str().unwrap_or_default().to_string();
            parse(body).and_then(|r| plugins::send_blocking(&id, r))
        }
        _ => Err(ApiError::new(
            StatusCode::NOT_FOUND,
            "NOT_FOUND",
            format!("unknown endpoint {endpoint}"),
        )),
    };
    result.map_err(|e| {
        (
            e.status.as_u16(),
            json!({"error": {"code": e.code, "message": e.message, "details": e.details}}),
        )
    })
}

/// Draw the background and every layer in order. Callers validate first.
pub(crate) fn compose(req: &RenderRequest) -> Result<RgbaImage, ApiError> {
    let bg = parse_hex_color(&req.background).ok_or_else(|| {
        ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "INVALID_INPUT",
            "background must be a hex color in #rrggbb format",
        )
        .with_details(json!({"field": "background"}))
    })?;

    let mut canvas: RgbaImage =
        RgbaImage::from_pixel(req.width, req.height, Rgba([bg[0], bg[1], bg[2], 255]));

    for (index, layer) in req.layers.iter().enumerate() {
        render_layer(&mut canvas, layer, index)?;
    }
    Ok(canvas)
}

pub(crate) fn layer_rotation(layer: &Layer) -> f32 {
    match layer {
        Layer::Image { rotation, .. }
        | Layer::Shape { rotation, .. }
        | Layer::Text { rotation, .. } => rotation.unwrap_or(0.0),
    }
}

/// Width and height of a layer's box: the frame it rotates around.
pub(crate) fn layer_box(layer: &Layer) -> Result<(i64, i64, u32, u32), ApiError> {
    Ok(match layer {
        Layer::Image { x, y, w, h, .. } | Layer::Shape { x, y, w, h, .. } => (*x, *y, *w, *h),
        Layer::Text {
            text, x, y, size, ..
        } => {
            let m = text::measure(text, *size as f32)?;
            (*x, *y, m.width.ceil().max(1.0) as u32, *size)
        }
    })
}

fn render_layer(canvas: &mut RgbaImage, layer: &Layer, index: usize) -> Result<(), ApiError> {
    let degrees = layer_rotation(layer);
    if degrees.rem_euclid(360.0) != 0.0 {
        // Draw the layer upright on its own transparent tile, then rotate the tile on.
        let (x, y, w, h) = layer_box(layer)?;
        let mut upright = layer.clone();
        match &mut upright {
            Layer::Image { x, y, rotation, .. }
            | Layer::Shape { x, y, rotation, .. }
            | Layer::Text { x, y, rotation, .. } => {
                (*x, *y, *rotation) = (0, 0, None);
            }
        }
        let mut tile = RgbaImage::new(w, h);
        render_layer(&mut tile, &upright, index)?;
        blend_rotated(canvas, &tile, x, y, degrees);
        return Ok(());
    }
    match layer {
        Layer::Image { x, y, .. } => {
            let pixels = image_layer_pixels(layer, index)?;
            blend_rgba(canvas, &pixels, *x, *y);
            Ok(())
        }
        Layer::Shape {
            shape,
            x,
            y,
            w,
            h,
            color,
            opacity,
            to_opacity,
            gradient,
            texture,
            path,
            ..
        } => {
            if !matches!(shape.as_str(), "rect" | "ellipse" | "polygon") {
                return Err(ApiError::new(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "INVALID_INPUT",
                    "unsupported shape type (supported: rect, ellipse, polygon)",
                )
                .with_details(json!({"field": format!("layers[{index}].shape"), "value": shape})));
            }
            let rgb = parse_hex_color(color).ok_or_else(|| {
                ApiError::new(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "INVALID_INPUT",
                    "shape color must be a hex color in #rrggbb format",
                )
                .with_details(json!({"field": format!("layers[{index}].color"), "value": color}))
            })?;
            let top = opacity.unwrap_or(1.0);
            let bottom = to_opacity.unwrap_or(top);
            if shape == "polygon" {
                poly::validate(index, path.as_ref())?;
                let mut tile =
                    poly::mask_tile(*w, *h, path.as_ref().expect("validated"), top, bottom);
                if gradient.is_some() || texture.is_some() {
                    paint::paint_tile(&mut tile, rgb, gradient.as_ref(), texture.as_ref());
                } else {
                    for pixel in tile.pixels_mut() {
                        pixel[0] = rgb[0];
                        pixel[1] = rgb[1];
                        pixel[2] = rgb[2];
                    }
                }
                blend_rgba(canvas, &tile, *x, *y);
            } else if gradient.is_some() || texture.is_some() {
                // Draw the shape as a white mask, then colour each covered pixel.
                let mut tile = RgbaImage::new(*w, *h);
                if shape == "ellipse" {
                    draw_ellipse(&mut tile, 0, 0, *w, *h, [255; 3], top, bottom);
                } else {
                    draw_rect(&mut tile, 0, 0, *w, *h, [255; 3], top, bottom);
                }
                paint::paint_tile(&mut tile, rgb, gradient.as_ref(), texture.as_ref());
                blend_rgba(canvas, &tile, *x, *y);
            } else if shape == "ellipse" {
                draw_ellipse(canvas, *x, *y, *w, *h, rgb, top, bottom);
            } else {
                draw_rect(canvas, *x, *y, *w, *h, rgb, top, bottom);
            }
            Ok(())
        }
        Layer::Text {
            text,
            x,
            y,
            size,
            color,
            ..
        } => {
            let rgb = parse_hex_color(color).ok_or_else(|| {
                ApiError::new(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "INVALID_INPUT",
                    "text color must be a hex color in #rrggbb format",
                )
                .with_details(json!({"field": format!("layers[{index}].color"), "value": color}))
            })?;
            text::draw_text(canvas, text, *x, *y, *size as f32, rgb)
        }
    }
}

/// An image layer's final pixels at its box size: decoded, fitted, zoomed,
/// filtered and graded. Shared by the raster and SVG outputs.
pub(crate) fn image_layer_pixels(layer: &Layer, index: usize) -> Result<RgbaImage, ApiError> {
    let Layer::Image {
        image,
        w,
        h,
        filter,
        fit,
        zoom,
        grade,
        ..
    } = layer
    else {
        unreachable!("image_layer_pixels is only called for image layers");
    };
    let cover = fit.as_deref() == Some("cover");
    let zoom = zoom.unwrap_or(1.0);
    let mut decoded = decode_image_layer(image, *w, *h, cover, zoom, index)?;
    if let Some(name) = filter {
        filter::apply(&mut decoded, name).map_err(|mut e| {
            // keep apply's message/code/status but add field context
            e.details = json!({"field": format!("layers[{index}].filter"), "value": name, "valid": filter::FILTER_NAMES});
            e
        })?;
    }
    if let Some(g) = grade {
        grade::apply(&mut decoded, g);
    }
    Ok(decoded)
}

fn decode_image_layer(
    data_b64: &str,
    target_w: u32,
    target_h: u32,
    cover: bool,
    zoom: f32,
    index: usize,
) -> Result<RgbaImage, ApiError> {
    let field = format!("layers[{index}].image");
    let decoded = decode_base64_image(data_b64, &field, StatusCode::UNPROCESSABLE_ENTITY)?;
    // Pick the source window, then resize it once: cropping before resizing keeps
    // memory bounded by the source and target sizes for any aspect ratio or zoom.
    let (sw, sh) = (decoded.width() as u64, decoded.height() as u64);
    let (tw, th) = (target_w as u64, target_h as u64);
    let (mut cw, mut ch) = if !cover {
        (sw, sh)
    } else if sw * th > sh * tw {
        (((sh * tw) / th).max(1), sh) // source is wider: trim the sides
    } else {
        (sw, ((sw * th) / tw).max(1)) // source is taller: trim top and bottom
    };
    if zoom > 1.0 {
        cw = ((cw as f32 / zoom).round() as u64).max(1);
        ch = ((ch as f32 / zoom).round() as u64).max(1);
    }
    let (cx, cy) = ((sw - cw) / 2, (sh - ch) / 2);
    let window = imageops::crop_imm(&decoded, cx as u32, cy as u32, cw as u32, ch as u32);
    Ok(imageops::resize(
        &*window,
        target_w,
        target_h,
        FilterType::Triangle,
    ))
}

/// Encode an RGBA image as base64 PNG.
pub(crate) fn encode_png_base64(img: &RgbaImage) -> Result<String, ApiError> {
    let mut buf = Cursor::new(Vec::new());
    img.write_to(&mut buf, ImageFormat::Png).map_err(|err| {
        ApiError::new(
            StatusCode::INTERNAL_SERVER_ERROR,
            "ENCODE_ERROR",
            format!("failed to encode PNG: {err}"),
        )
    })?;
    Ok(STANDARD.encode(buf.into_inner()))
}

/// Decode a base64 image (PNG/JPEG/WebP only). Detects format from bytes,
/// checks dimensions before full decode (decode-bomb safety), and enforces
/// max dimension + allocation limits. `bad_base64_status` controls the status
/// for invalid base64 (routes historically differed; see report).
pub(crate) fn decode_base64_image(
    encoded: &str,
    field: &str,
    bad_base64_status: StatusCode,
) -> Result<RgbaImage, ApiError> {
    let bytes = STANDARD.decode(encoded.as_bytes()).map_err(|err| {
        ApiError::new(
            bad_base64_status,
            "INVALID_INPUT",
            format!("{field} is not valid base64: {err}"),
        )
        .with_details(json!({"field": field}))
    })?;

    let cursor = Cursor::new(&bytes);
    let mut reader = ImageReader::new(cursor)
        .with_guessed_format()
        .map_err(|e| {
            ApiError::new(
                StatusCode::UNPROCESSABLE_ENTITY,
                "INVALID_INPUT",
                format!("failed to read image data: {e}"),
            )
            .with_details(json!({"field": field}))
        })?;

    let format = reader.format().ok_or_else(|| {
        ApiError::new(
            StatusCode::UNSUPPORTED_MEDIA_TYPE,
            "UNSUPPORTED_MEDIA_TYPE",
            "image format could not be detected; supported: PNG, JPEG, WebP",
        )
        .with_details(json!({"field": field, "supported": ["png", "jpeg", "webp"]}))
    })?;

    match format {
        ImageFormat::Png | ImageFormat::Jpeg | ImageFormat::WebP => {}
        other => {
            return Err(ApiError::new(
                StatusCode::UNSUPPORTED_MEDIA_TYPE,
                "UNSUPPORTED_MEDIA_TYPE",
                format!("unsupported image format {other:?}; supported: PNG, JPEG, WebP"),
            )
            .with_details(json!({"field": field, "supported": ["png", "jpeg", "webp"]})));
        }
    }

    let mut limits = Limits::default();
    limits.max_image_width = Some(MAX_DIMENSION);
    limits.max_image_height = Some(MAX_DIMENSION);
    limits.max_alloc = Some(MAX_ALLOC_BYTES);
    reader.limits(limits);

    // Decode-bomb safety: read dimensions first and reject before full decode.
    let (w, h) = reader.into_dimensions().map_err(|e| match &e {
        image::ImageError::Limits(_) => ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "INVALID_INPUT",
            format!("image dimensions must be at most {MAX_DIMENSION}x{MAX_DIMENSION}"),
        )
        .with_details(json!({"field": field})),
        other => ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "INVALID_INPUT",
            format!("failed to read image dimensions: {other}"),
        )
        .with_details(json!({"field": field})),
    })?;
    if w == 0 || h == 0 || w > MAX_DIMENSION || h > MAX_DIMENSION {
        return Err(ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "INVALID_INPUT",
            format!("image dimensions must be at most {MAX_DIMENSION}x{MAX_DIMENSION}"),
        )
        .with_details(json!({"field": field, "width": w, "height": h})));
    }

    // Re-open for decode (bytes are in-memory). Limits are re-applied.
    let mut decode_reader = ImageReader::new(Cursor::new(&bytes))
        .with_guessed_format()
        .map_err(|e| {
            ApiError::new(
                StatusCode::UNPROCESSABLE_ENTITY,
                "INVALID_INPUT",
                format!("failed to read image data: {e}"),
            )
            .with_details(json!({"field": field}))
        })?;
    decode_reader.set_format(format);
    let mut decode_limits = Limits::default();
    decode_limits.max_image_width = Some(MAX_DIMENSION);
    decode_limits.max_image_height = Some(MAX_DIMENSION);
    decode_limits.max_alloc = Some(MAX_ALLOC_BYTES);
    decode_reader.limits(decode_limits);
    let decoded = decode_reader
        .decode()
        .map_err(|e| map_image_decode_error(e, field))?;
    Ok(decoded.to_rgba8())
}

fn map_image_decode_error(err: image::ImageError, field: &str) -> ApiError {
    let msg = err.to_string();
    let lower = msg.to_lowercase();
    if lower.contains("limit")
        || lower.contains("dimension")
        || lower.contains("memory")
        || lower.contains("alloc")
    {
        return ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "INVALID_INPUT",
            format!("image exceeds allowed limits (max {MAX_DIMENSION}x{MAX_DIMENSION}): {msg}"),
        )
        .with_details(json!({"field": field}));
    }
    ApiError::new(
        StatusCode::UNPROCESSABLE_ENTITY,
        "INVALID_INPUT",
        format!("failed to decode image: {msg}"),
    )
    .with_details(json!({"field": field}))
}

fn blend_rgba(canvas: &mut RgbaImage, src: &RgbaImage, x: i64, y: i64) {
    let canvas_w = canvas.width() as i64;
    let canvas_h = canvas.height() as i64;
    for (sx, sy, pixel) in src.enumerate_pixels() {
        let dx = x + sx as i64;
        let dy = y + sy as i64;
        if dx < 0 || dy < 0 || dx >= canvas_w || dy >= canvas_h {
            continue; // clip off-canvas, do not error
        }
        let dst = canvas.get_pixel(dx as u32, dy as u32);
        let blended = blend_pixel(*dst, *pixel);
        canvas.put_pixel(dx as u32, dy as u32, blended);
    }
}

pub(crate) fn blend_pixel(dst: Rgba<u8>, src: Rgba<u8>) -> Rgba<u8> {
    // u32 math: `d * da * (255 - sa)` reaches 255^3, which overflows u16 for
    // any partially transparent source (e.g. antialiased text edges).
    let sa = src[3] as u32;
    let da = dst[3] as u32;
    let out_a = sa + ((da * (255 - sa) + 127) / 255);
    if out_a == 0 {
        return Rgba([0, 0, 0, 0]);
    }
    let blend_channel = |s: u8, d: u8| -> u8 {
        let s = s as u32;
        let d = d as u32;
        let out = (s * sa + ((d * da * (255 - sa) + 127) / 255) + (out_a / 2)) / out_a;
        out.min(255) as u8
    };
    Rgba([
        blend_channel(src[0], dst[0]),
        blend_channel(src[1], dst[1]),
        blend_channel(src[2], dst[2]),
        out_a.min(255) as u8,
    ])
}

#[allow(clippy::too_many_arguments)]
fn draw_rect(
    canvas: &mut RgbaImage,
    x: i64,
    y: i64,
    w: u32,
    h: u32,
    rgb: [u8; 3],
    top_opacity: f32,
    bottom_opacity: f32,
) {
    let canvas_w = canvas.width() as i64;
    let canvas_h = canvas.height() as i64;
    let x0 = x.max(0);
    let y0 = y.max(0);
    let x1 = (x + w as i64).min(canvas_w);
    let y1 = (y + h as i64).min(canvas_h);
    if x0 >= x1 || y0 >= y1 {
        return; // fully off-canvas
    }
    for py in y0..y1 {
        // Row position within the whole rect (not the clipped part), so clipping never shifts the fade.
        let t = if h > 1 {
            (py - y) as f32 / (h - 1) as f32
        } else {
            0.0
        };
        let alpha = (top_opacity + (bottom_opacity - top_opacity) * t) * 255.0;
        let color = Rgba([
            rgb[0],
            rgb[1],
            rgb[2],
            alpha.round().clamp(0.0, 255.0) as u8,
        ]);
        for px in x0..x1 {
            if color[3] == 255 {
                canvas.put_pixel(px as u32, py as u32, color);
            } else if color[3] > 0 {
                let dst = *canvas.get_pixel(px as u32, py as u32);
                canvas.put_pixel(px as u32, py as u32, blend_pixel(dst, color));
            }
        }
    }
}

/// Filled ellipse inscribed in the box, antialiased at the edge, with the same
/// vertical opacity fade as `draw_rect`.
#[allow(clippy::too_many_arguments)]
fn draw_ellipse(
    canvas: &mut RgbaImage,
    x: i64,
    y: i64,
    w: u32,
    h: u32,
    rgb: [u8; 3],
    top_opacity: f32,
    bottom_opacity: f32,
) {
    let (rx, ry) = (w as f32 / 2.0, h as f32 / 2.0);
    let (cx, cy) = (x as f32 + rx, y as f32 + ry);
    let x0 = x.max(0);
    let y0 = y.max(0);
    let x1 = (x + w as i64).min(canvas.width() as i64);
    let y1 = (y + h as i64).min(canvas.height() as i64);
    for py in y0..y1 {
        let t = if h > 1 {
            (py - y) as f32 / (h - 1) as f32
        } else {
            0.0
        };
        let opacity = top_opacity + (bottom_opacity - top_opacity) * t;
        for px in x0..x1 {
            let (dx, dy) = ((px as f32 + 0.5 - cx) / rx, (py as f32 + 0.5 - cy) / ry);
            // Approximate distance to the edge in pixels, for a 1 px antialiased rim.
            let edge = (1.0 - (dx * dx + dy * dy).sqrt()) * rx.min(ry);
            let coverage = (edge + 0.5).clamp(0.0, 1.0);
            let a = (coverage * opacity * 255.0).round() as u8;
            if a > 0 {
                let dst = *canvas.get_pixel(px as u32, py as u32);
                canvas.put_pixel(
                    px as u32,
                    py as u32,
                    blend_pixel(dst, Rgba([rgb[0], rgb[1], rgb[2], a])),
                );
            }
        }
    }
}

/// Blend `tile` onto the canvas rotated by `degrees` (clockwise) around the centre
/// of the box at (`x`, `y`) with the tile's size. Bilinear, premultiplied sampling.
fn blend_rotated(canvas: &mut RgbaImage, tile: &RgbaImage, x: i64, y: i64, degrees: f32) {
    let (tw, th) = (tile.width() as f32, tile.height() as f32);
    let (cx, cy) = (x as f32 + tw / 2.0, y as f32 + th / 2.0);
    let (sin, cos) = degrees.to_radians().sin_cos();
    // Bounding box of the rotated tile.
    let ex = (tw / 2.0 * cos).abs() + (th / 2.0 * sin).abs();
    let ey = (tw / 2.0 * sin).abs() + (th / 2.0 * cos).abs();
    let x0 = ((cx - ex).floor() as i64).max(0);
    let y0 = ((cy - ey).floor() as i64).max(0);
    let x1 = ((cx + ex).ceil() as i64).min(canvas.width() as i64);
    let y1 = ((cy + ey).ceil() as i64).min(canvas.height() as i64);
    let texel = |ix: i64, iy: i64| -> [f32; 4] {
        if ix < 0 || iy < 0 || ix >= tile.width() as i64 || iy >= tile.height() as i64 {
            return [0.0; 4];
        }
        let p = tile.get_pixel(ix as u32, iy as u32);
        let a = p[3] as f32 / 255.0;
        [p[0] as f32 * a, p[1] as f32 * a, p[2] as f32 * a, a]
    };
    for py in y0..y1 {
        for px in x0..x1 {
            let (rx, ry) = (px as f32 + 0.5 - cx, py as f32 + 0.5 - cy);
            // Inverse rotation back into the tile, then to texel-centre space.
            let sx = rx * cos + ry * sin + tw / 2.0 - 0.5;
            let sy = -rx * sin + ry * cos + th / 2.0 - 0.5;
            if sx < -1.0 || sy < -1.0 || sx > tw || sy > th {
                continue;
            }
            let (fx, fy) = (sx.floor(), sy.floor());
            let (ax, ay) = (sx - fx, sy - fy);
            let (ix, iy) = (fx as i64, fy as i64);
            let mut acc = [0.0f32; 4];
            for (dx, dy, wgt) in [
                (0, 0, (1.0 - ax) * (1.0 - ay)),
                (1, 0, ax * (1.0 - ay)),
                (0, 1, (1.0 - ax) * ay),
                (1, 1, ax * ay),
            ] {
                let t = texel(ix + dx, iy + dy);
                for c in 0..4 {
                    acc[c] += t[c] * wgt;
                }
            }
            if acc[3] <= 0.0 {
                continue;
            }
            let src = Rgba([
                (acc[0] / acc[3]).round().clamp(0.0, 255.0) as u8,
                (acc[1] / acc[3]).round().clamp(0.0, 255.0) as u8,
                (acc[2] / acc[3]).round().clamp(0.0, 255.0) as u8,
                (acc[3] * 255.0).round().clamp(0.0, 255.0) as u8,
            ]);
            let dst = *canvas.get_pixel(px as u32, py as u32);
            canvas.put_pixel(px as u32, py as u32, blend_pixel(dst, src));
        }
    }
}

pub(crate) fn validate_render_request(req: &RenderRequest) -> Result<(), ApiError> {
    if req.width == 0 || req.width > MAX_DIMENSION {
        return Err(ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "INVALID_INPUT",
            format!("width must be between 1 and {MAX_DIMENSION}"),
        )
        .with_details(json!({"field": "width", "value": req.width})));
    }
    if req.height == 0 || req.height > MAX_DIMENSION {
        return Err(ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "INVALID_INPUT",
            format!("height must be between 1 and {MAX_DIMENSION}"),
        )
        .with_details(json!({"field": "height", "value": req.height})));
    }
    if parse_hex_color(&req.background).is_none() {
        return Err(ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "INVALID_INPUT",
            "background must be a hex color in #rrggbb format",
        )
        .with_details(json!({"field": "background", "value": req.background})));
    }
    for (i, layer) in req.layers.iter().enumerate() {
        validate_layer(layer, i)?;
    }
    Ok(())
}

fn validate_layer(layer: &Layer, index: usize) -> Result<(), ApiError> {
    let degrees = layer_rotation(layer);
    if !(-3600.0..=3600.0).contains(&degrees) {
        return Err(ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "INVALID_INPUT",
            "rotation must be between -3600 and 3600 degrees",
        )
        .with_details(json!({"field": format!("layers[{index}].rotation"), "value": degrees})));
    }
    match layer {
        Layer::Image {
            image,
            w,
            h,
            fit,
            zoom,
            grade,
            ..
        } => {
            if let Some(g) = grade {
                grade::validate(g, &format!("layers[{index}].grade"))?;
            }
            // NaN also fails `contains`, so it is rejected too.
            if let Some(z) = zoom.filter(|z| !(1.0..=4.0).contains(z)) {
                return Err(ApiError::new(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "INVALID_INPUT",
                    "zoom must be between 1 and 4",
                )
                .with_details(json!({"field": format!("layers[{index}].zoom"), "value": z})));
            }
            if let Some(f) = fit.as_deref().filter(|f| !matches!(*f, "fill" | "cover")) {
                return Err(ApiError::new(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "INVALID_INPUT",
                    "fit must be \"fill\" or \"cover\"",
                )
                .with_details(json!({"field": format!("layers[{index}].fit"), "value": f})));
            }
            if image.is_empty() {
                return Err(ApiError::new(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "INVALID_INPUT",
                    "image layer data must not be empty",
                )
                .with_details(json!({"field": format!("layers[{index}].image")})));
            }
            if *w == 0 || *h == 0 || *w > MAX_DIMENSION || *h > MAX_DIMENSION {
                return Err(ApiError::new(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "INVALID_INPUT",
                    format!("image layer dimensions must be between 1 and {MAX_DIMENSION}"),
                )
                .with_details(json!({"field": format!("layers[{index}].w/h") })));
            }
            Ok(())
        }
        Layer::Shape {
            shape,
            w,
            h,
            color,
            opacity,
            to_opacity,
            gradient,
            texture,
            path,
            ..
        } => {
            paint::validate(index, gradient.as_ref(), texture.as_ref())?;
            if shape == "polygon" {
                poly::validate(index, path.as_ref())?;
            }
            for (name, value) in [("opacity", opacity), ("to_opacity", to_opacity)] {
                // NaN also fails `contains`, so it is rejected too.
                if let Some(v) = value.filter(|v| !(0.0..=1.0).contains(v)) {
                    return Err(ApiError::new(
                        StatusCode::UNPROCESSABLE_ENTITY,
                        "INVALID_INPUT",
                        format!("{name} must be between 0 and 1"),
                    )
                    .with_details(
                        json!({"field": format!("layers[{index}].{name}"), "value": v}),
                    ));
                }
            }
            if !matches!(shape.as_str(), "rect" | "ellipse" | "polygon") {
                return Err(ApiError::new(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "INVALID_INPUT",
                    "unsupported shape type (supported: rect, ellipse, polygon)",
                )
                .with_details(json!({"field": format!("layers[{index}].shape"), "value": shape})));
            }
            if *w == 0 || *h == 0 || *w > MAX_DIMENSION || *h > MAX_DIMENSION {
                return Err(ApiError::new(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "INVALID_INPUT",
                    format!("shape layer dimensions must be between 1 and {MAX_DIMENSION}"),
                )
                .with_details(json!({"field": format!("layers[{index}].w/h") })));
            }
            if parse_hex_color(color).is_none() {
                return Err(ApiError::new(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "INVALID_INPUT",
                    "shape color must be a hex color in #rrggbb format",
                )
                .with_details(json!({"field": format!("layers[{index}].color"), "value": color})));
            }
            Ok(())
        }
        Layer::Text {
            text, size, color, ..
        } => {
            let chars = text.chars().count();
            if chars == 0 || chars > MAX_TEXT_CHARS {
                return Err(ApiError::new(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "INVALID_INPUT",
                    format!("text must be between 1 and {MAX_TEXT_CHARS} characters"),
                )
                .with_details(json!({"field": format!("layers[{index}].text"), "length": chars})));
            }
            if !(MIN_TEXT_SIZE..=MAX_TEXT_SIZE).contains(size) {
                return Err(ApiError::new(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "INVALID_INPUT",
                    format!("text size must be between {MIN_TEXT_SIZE} and {MAX_TEXT_SIZE} px"),
                )
                .with_details(json!({"field": format!("layers[{index}].size"), "value": size})));
            }
            if parse_hex_color(color).is_none() {
                return Err(ApiError::new(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "INVALID_INPUT",
                    "text color must be a hex color in #rrggbb format",
                )
                .with_details(json!({"field": format!("layers[{index}].color"), "value": color})));
            }
            Ok(())
        }
    }
}

pub(crate) fn parse_hex_color(s: &str) -> Option<[u8; 3]> {
    let hex = s.strip_prefix('#')?;
    if hex.len() != 6 || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let r = u8::from_str_radix(&hex[0..2], 16).ok()?;
    let g = u8::from_str_radix(&hex[2..4], 16).ok()?;
    let b = u8::from_str_radix(&hex[4..6], 16).ok()?;
    Some([r, g, b])
}

#[cfg(test)]
mod unit_tests {
    use super::*;

    #[test]
    fn parses_valid_hex_color() {
        assert_eq!(parse_hex_color("#1b1f3a"), Some([0x1b, 0x1f, 0x3a]));
        assert_eq!(parse_hex_color("#FFFFFF"), Some([255, 255, 255]));
    }

    #[test]
    fn blend_pixel_handles_partial_alpha() {
        // 50% white over black: half coverage, no overflow, alpha saturates.
        let out = blend_pixel(Rgba([0, 0, 0, 255]), Rgba([255, 255, 255, 128]));
        assert_eq!(out.0, [128, 128, 128, 255]);
        // 50% of an accent colour over the dark canvas.
        let out = blend_pixel(Rgba([11, 13, 26, 255]), Rgba([255, 60, 172, 128]));
        assert_eq!(out.0, [133, 37, 99, 255]);
    }

    #[test]
    fn rejects_invalid_hex_color() {
        assert_eq!(parse_hex_color("1b1f3a"), None);
        assert_eq!(parse_hex_color("#fff"), None);
        assert_eq!(parse_hex_color("#zzzzzz"), None);
        assert_eq!(parse_hex_color("#12345g"), None);
    }
}

#[cfg(test)]
mod public_tests {
    use axum::{body::Body, http::Request};
    use tower::ServiceExt;

    async fn status(router: axum::Router, method: &str, uri: &str) -> u16 {
        let req = Request::builder()
            .method(method)
            .uri(uri)
            .body(Body::empty())
            .unwrap();
        router.oneshot(req).await.unwrap().status().as_u16()
    }

    #[tokio::test]
    async fn hosted_engine_has_no_stateful_or_outbound_routes() {
        for (m, u) in [
            ("GET", "/v1/previews"),
            ("GET", "/v1/plugins"),
            ("POST", "/v1/plugins/x/send"),
            ("DELETE", "/v1/kits/x"),
            ("POST", "/v1/kits"),
        ] {
            assert_ne!(status(super::public_app(), m, u).await, 200, "{m} {u}");
            assert!(
                matches!(status(super::public_app(), m, u).await, 404 | 405),
                "{m} {u}"
            );
        }
        assert_eq!(status(super::public_app(), "GET", "/v1/kits").await, 200);
        assert_eq!(status(super::public_app(), "GET", "/health").await, 200);
        assert_eq!(
            status(super::app(), "GET", "/v1/previews").await,
            200,
            "local engine keeps them"
        );
        assert_eq!(status(super::app(), "GET", "/v1/plugins").await, 200);
    }
}
