//! CBOR Test Container - Rust with ciborium library
//! Implements the standard HTTP bridge protocol

use ciborium::value::Value;
use serde_json::{json, Value as JsonValue};
use std::io::Read;
use std::time::Instant;
use tiny_http::{Header, Method, Response, Server};

const PORT: u16 = 8080;
const LIBRARY_NAME: &str = "ciborium";
const LIBRARY_VERSION: &str = env!("CIBORIUM_VERSION");
const LANGUAGE: &str = "rust";
const MAX_BODY_SIZE: usize = 10 * 1024 * 1024; // 10MB limit

/// Conversion uses native ciborium Values; it never repairs values from input bytes.
fn cbor_to_json(value: Value) -> JsonValue {
    match value {
        Value::Integer(i) => json!({"type":"integer","value":i128::from(i).to_string()}),
        Value::Bytes(b) => json!({"type":"bytes","value":hex::encode(b)}),
        Value::Text(s) => json!({"type":"text","value":s}),
        Value::Bool(b) => json!({"type":"simple","value":if b {21} else {20}}),
        Value::Null => json!({"type":"simple","value":22}),
        Value::Float(f) => { let text = if f.is_nan() { format!("nan:{}:{}", f.to_bits() >> 63, ((f.to_bits() & ((1u64 << 52)-1)) as u128) << 12) } else if f.is_infinite() { if f.is_sign_positive() {"Infinity".into()} else {"-Infinity".into()} } else { f.to_string() }; json!({"type":"float","value":text}) },
        Value::Array(a) => json!({"type":"array","value":a.into_iter().map(cbor_to_json).collect::<Vec<_>>()}),
        Value::Map(m) => json!({"type":"map","value":m.into_iter().map(|(k,v)|vec![cbor_to_json(k),cbor_to_json(v)]).collect::<Vec<_>>()}),
        Value::Tag(t,v) => json!({"type":"tag","tag":t.to_string(),"value":cbor_to_json(*v)}),
        _ => json!({"type":"unsupported-native-value","value":null}),
    }
}
fn json_to_cbor(item: &JsonValue) -> Result<Value,String> {
    let value = &item["value"];
    let text = || value.as_str().ok_or_else(||"Expected string payload".to_string());
    match item["type"].as_str().unwrap_or("") {
        "integer" => { let n = text()?.parse::<i128>().map_err(|e|e.to_string())?; Ok(Value::Integer(ciborium::value::Integer::try_from(n).map_err(|e|e.to_string())?)) },
        "float" => { let s=text()?; let f = if s.starts_with("nan:") { let parts:Vec<_>=s.split(':').collect(); let sign=parts[1].parse::<u64>().map_err(|e|e.to_string())?; let payload=parts[2].parse::<u128>().map_err(|e|e.to_string())?; f64::from_bits((sign<<63)|(2047u64<<52)|((payload>>12) as u64)) } else { match s { "Infinity"=>f64::INFINITY, "-Infinity"=>f64::NEG_INFINITY, "NaN"=>f64::NAN, _=>s.parse::<f64>().map_err(|e|e.to_string())? } }; Ok(Value::Float(f)) },
        "bytes" => Ok(Value::Bytes(hex::decode(text()?).map_err(|e|e.to_string())?)),
        "text" => Ok(Value::Text(text()?.into())),
        "simple" => match value.as_u64() { Some(20)=>Ok(Value::Bool(false)),Some(21)=>Ok(Value::Bool(true)),Some(22)=>Ok(Value::Null),_=>Err("Unsupported simple value in ciborium Value".into()) },
        "array" => Ok(Value::Array(value.as_array().ok_or("Expected array")?.iter().map(json_to_cbor).collect::<Result<Vec<_>,_>>()?)),
        "map" => Ok(Value::Map(value.as_array().ok_or("Expected map entries")?.iter().map(|p|Ok((json_to_cbor(&p[0])?,json_to_cbor(&p[1])?))).collect::<Result<Vec<_>,String>>()?)),
        "tag" => Ok(Value::Tag(item["tag"].as_str().ok_or("Expected tag")?.parse::<u64>().map_err(|e|e.to_string())?,Box::new(json_to_cbor(value)?))),
        _ => Err("Unsupported protocol type".into())
    }
}

/// Decode CBOR hex string
fn decode_cbor(hex_string: &str) -> JsonValue {
    let start = Instant::now();

    let bytes = match hex::decode(hex_string) {
        Ok(b) => b,
        Err(e) => {
            return json!({
                "success": false,
                "error": format!("Invalid hex: {}", e)
            });
        }
    };

    let mut cursor = std::io::Cursor::new(&bytes);
    let value: Value = match ciborium::from_reader(&mut cursor) {
        Ok(v) => v,
        Err(e) => {
            return json!({
                "success": false,
                "error": format!("CBOR decode error: {}", e)
            });
        }
    };

    if cursor.position() != bytes.len() as u64 { return json!({"success":false,"error":{"code":"malformed","message":"Trailing data"}}); }
    let json_result = cbor_to_json(value);
    let duration_ms = start.elapsed().as_secs_f64() * 1000.0;

    json!({
        "success": true,
        "result": json_result,
        "duration_ms": duration_ms
    })
}

/// Encode value to CBOR hex string
fn encode_cbor(value: JsonValue) -> JsonValue {
    let start = Instant::now();

    let cbor_value = match json_to_cbor(&value) { Ok(v)=>v,Err(e)=>return json!({"success":false,"error":{"code":"unsupported","message":e}}) };

    let mut bytes = Vec::new();
    if let Err(e) = ciborium::into_writer(&cbor_value, &mut bytes) {
        return json!({
            "success": false,
            "error": format!("CBOR encode error: {}", e)
        });
    }

    let hex_string = hex::encode(&bytes);
    let duration_ms = start.elapsed().as_secs_f64() * 1000.0;

    json!({
        "success": true,
        "hex": hex_string,
        "duration_ms": duration_ms
    })
}

fn main() {
    let port = std::env::var("PORT").ok().and_then(|p|p.parse::<u16>().ok()).unwrap_or(PORT);
    let addr = format!("0.0.0.0:{}", port);
    let server = Server::http(&addr).expect("Failed to start server");

    println!(
        "CBOR test container ({} {}) listening on port {}",
        LIBRARY_NAME, LIBRARY_VERSION, PORT
    );

    for mut request in server.incoming_requests() {
        let content_type = Header::from_bytes("Content-Type", "application/json").unwrap();

        let response = match (request.method(), request.url()) {
            // Health check
            (&Method::Get, "/health") => {
                let body = json!({
                    "status": "ok",
                    "library": LIBRARY_NAME,
                    "version": LIBRARY_VERSION,
                    "language": LANGUAGE, "runtime":env!("RUST_RUNTIME"), "protocolVersion":3, "profiles":["permissive"], "operations":["decode","encode","roundtrip","byte-roundtrip"], "fidelity":"Native ciborium Value; all map entries preserved"
                });
                Response::from_string(body.to_string()).with_header(content_type)
            }

            // Decode endpoint
            (&Method::Post, "/decode") => {
                let mut body = String::new();
                let bytes_read = request.as_reader().take(MAX_BODY_SIZE as u64 + 1).read_to_string(&mut body).unwrap_or(0);

                if bytes_read > MAX_BODY_SIZE {
                    let result = json!({"success": false, "error": "Request body too large (max 10MB)"});
                    let _ = request.respond(Response::from_string(result.to_string()).with_header(content_type).with_status_code(413));
                    continue;
                }

                let result = match serde_json::from_str::<JsonValue>(&body) {
                    Ok(json) => {
                        if let Some(hex) = json.get("hex").and_then(|v| v.as_str()) {
                            decode_cbor(hex)
                        } else {
                            json!({"success": false, "error": "Missing \"hex\" field"})
                        }
                    }
                    Err(e) => json!({"success": false, "error": format!("Invalid JSON: {}", e)}),
                };

                Response::from_string(result.to_string()).with_header(content_type)
            }

            // Encode endpoint
            (&Method::Post, "/encode") => {
                let mut body = String::new();
                let bytes_read = request.as_reader().take(MAX_BODY_SIZE as u64 + 1).read_to_string(&mut body).unwrap_or(0);

                if bytes_read > MAX_BODY_SIZE {
                    let result = json!({"success": false, "error": "Request body too large (max 10MB)"});
                    let _ = request.respond(Response::from_string(result.to_string()).with_header(content_type).with_status_code(413));
                    continue;
                }

                let result = match serde_json::from_str::<JsonValue>(&body) {
                    Ok(json) => {
                        if let Some(value) = json.get("value") {
                            encode_cbor(value.clone())
                        } else {
                            json!({"success": false, "error": "Missing \"value\" field"})
                        }
                    }
                    Err(e) => json!({"success": false, "error": format!("Invalid JSON: {}", e)}),
                };

                Response::from_string(result.to_string()).with_header(content_type)
            }

            // Not found
            _ => {
                let body = json!({"error": "Not found"});
                Response::from_string(body.to_string())
                    .with_header(content_type)
                    .with_status_code(404)
            }
        };

        let _ = request.respond(response);
    }
}
