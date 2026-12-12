//! `/v1/batch`: content automation. One template render request plus N data rows
//! gives N posters. In every string of the template, `{{key}}` is replaced by the
//! row's value; a string that is exactly `"{{key}}"` takes the row value as-is, so
//! numbers (width, x, size) and whole images can vary per row too.

use axum::{Json, extract::rejection::JsonRejection, http::StatusCode};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::{
    ApiError, RenderRequest, compose, encode_png_base64, map_json_rejection,
    validate_render_request,
};

const MAX_ROWS: usize = 24;

#[derive(Debug, Deserialize)]
pub(crate) struct BatchRequest {
    template: Value,
    rows: Vec<Map<String, Value>>,
}

#[derive(Debug, Serialize)]
pub(crate) struct BatchItem {
    image: String,
    width: u32,
    height: u32,
}

#[derive(Debug, Serialize)]
pub(crate) struct BatchResponse {
    images: Vec<BatchItem>,
}

pub(crate) async fn handle(
    payload: Result<Json<BatchRequest>, JsonRejection>,
) -> Result<Json<BatchResponse>, ApiError> {
    let Json(req) = payload.map_err(map_json_rejection)?;
    tokio::task::spawn_blocking(move || run(&req))
        .await
        .map_err(|e| {
            ApiError::new(
                StatusCode::INTERNAL_SERVER_ERROR,
                "RENDER_ERROR",
                format!("batch task failed: {e}"),
            )
        })?
        .map(Json)
}

pub(crate) fn run(req: &BatchRequest) -> Result<BatchResponse, ApiError> {
    if req.rows.is_empty() || req.rows.len() > MAX_ROWS {
        return Err(ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "INVALID_INPUT",
            format!("rows must contain between 1 and {MAX_ROWS} entries"),
        )
        .with_details(json!({"field": "rows", "length": req.rows.len()})));
    }
    // Parse and validate every row before rendering any, so a bad row fails fast.
    let renders = req
        .rows
        .iter()
        .enumerate()
        .map(|(i, row)| {
            let filled = fill(&req.template, row);
            let r: RenderRequest = serde_json::from_value(filled).map_err(|e| {
                ApiError::new(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "INVALID_INPUT",
                    format!("rows[{i}] does not produce a valid render request: {e}"),
                )
                .with_details(json!({"field": format!("rows[{i}]")}))
            })?;
            validate_render_request(&r).map_err(|mut e| {
                e.details = json!({"row": i, "cause": e.details});
                e
            })?;
            Ok(r)
        })
        .collect::<Result<Vec<_>, ApiError>>()?;
    let images = renders
        .iter()
        .map(|r| {
            Ok(BatchItem {
                image: encode_png_base64(&compose(r)?)?,
                width: r.width,
                height: r.height,
            })
        })
        .collect::<Result<_, ApiError>>()?;
    Ok(BatchResponse { images })
}

fn fill(v: &Value, row: &Map<String, Value>) -> Value {
    match v {
        Value::String(s) => {
            if let Some(key) = s.strip_prefix("{{").and_then(|k| k.strip_suffix("}}"))
                && let Some(value) = row.get(key)
            {
                return value.clone();
            }
            let mut out = s.clone();
            for (key, value) in row {
                let text = match value {
                    Value::String(t) => t.clone(),
                    other => other.to_string(),
                };
                out = out.replace(&format!("{{{{{key}}}}}"), &text);
            }
            Value::String(out)
        }
        Value::Array(a) => Value::Array(a.iter().map(|x| fill(x, row)).collect()),
        Value::Object(o) => {
            Value::Object(o.iter().map(|(k, x)| (k.clone(), fill(x, row))).collect())
        }
        other => other.clone(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fills_inline_and_whole_value_placeholders() {
        let template = json!({"width": "{{w}}", "layers": [{"text": "Hi {{name}}, {{n}} days"}]});
        let row = json!({"w": 540, "name": "Ana", "n": 3});
        let out = fill(&template, row.as_object().unwrap());
        assert_eq!(
            out,
            json!({"width": 540, "layers": [{"text": "Hi Ana, 3 days"}]})
        );
    }

    #[test]
    fn unknown_placeholders_stay() {
        let row = json!({"a": "x"});
        assert_eq!(
            fill(&json!("{{a}} {{c}}"), row.as_object().unwrap()),
            json!("x {{c}}")
        );
    }
}
