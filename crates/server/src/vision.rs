use serde::{Deserialize, Serialize};
use tracing::warn;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VisionVerdict {
    pub approved: bool,
    pub confidence: f32,
    pub reason: String,
}

/// Calls Gemini Vision REST API (`gemini-3.5-flash-lite` by default) to verify a live photo proof.
/// Returns `Ok(None)` cleanly if `GEMINI_API_KEY` is not configured, allowing seamless fallback to Peer Voting.
pub async fn verify_photo_with_gemini(
    http: &reqwest::Client,
    api_key: Option<&str>,
    model: &str,
    image_base64: &str,
    mime_type: &str,
    task_description: &str,
) -> Result<Option<VisionVerdict>, String> {
    let Some(key) = api_key.filter(|k| !k.trim().is_empty()) else {
        return Ok(None);
    };

    // Strip potential data URL prefix (`data:image/jpeg;base64,...`)
    let clean_b64 = image_base64
        .split_once("base64,")
        .map(|(_, data)| data)
        .unwrap_or(image_base64)
        .trim();

    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={key}"
    );

    let prompt = format!(
        "You are an anti-cheat referee for a morning alarm race app. \
        Verify whether this live camera photo genuinely proves the user completed the task: \"{task_description}\". \
        Reject photos that appear to be a photo of another phone/computer screen, completely dark/blurry, or unrelated. \
        Respond strictly with JSON: {{\"approved\": boolean, \"confidence\": number, \"reason\": string}}."
    );

    let body = serde_json::json!({
        "contents": [{
            "parts": [
                { "text": prompt },
                {
                    "inline_data": {
                        "mime_type": mime_type,
                        "data": clean_b64
                    }
                }
            ]
        }],
        "generationConfig": {
            "responseMimeType": "application/json",
            "temperature": 0.1
        }
    });

    let resp = http
        .post(&url)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Gemini request error: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        warn!("Gemini API non-200 ({status}): {text}");
        return Err(format!("Gemini API returned {status}"));
    }

    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Gemini parse error: {e}"))?;

    let raw_text = json
        .pointer("/candidates/0/content/parts/0/text")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "Missing Gemini text response".to_string())?;

    let verdict: VisionVerdict = serde_json::from_str(raw_text)
        .map_err(|e| format!("Invalid Gemini JSON verdict: {e} ({raw_text})"))?;

    Ok(Some(verdict))
}
