import com.sun.net.httpserver.HttpServer;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpExchange;
import com.upokecenter.cbor.CBORObject;
import com.upokecenter.cbor.CBORType;
import com.upokecenter.numbers.EInteger;
import com.upokecenter.numbers.EDecimal;
import com.upokecenter.numbers.EFloat;

import java.io.*;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.*;

public class Server {
    private static final int PORT = Integer.parseInt(System.getenv().getOrDefault("PORT", "8080"));
    private static final String LIBRARY_NAME = "com.upokecenter:cbor";
    private static final String LIBRARY_VERSION = installedVersion();
    private static String installedVersion() {
        try (InputStream stream=CBORObject.class.getResourceAsStream("/META-INF/maven/com.upokecenter/cbor/pom.properties")) {
            if(stream!=null){Properties properties=new Properties();properties.load(stream);return properties.getProperty("version","unknown");}
            String jar=CBORObject.class.getProtectionDomain().getCodeSource().getLocation().getPath();
            java.util.regex.Matcher match=java.util.regex.Pattern.compile("cbor-([0-9.]+)\\.jar$").matcher(jar);return match.find()?match.group(1):"unknown";
        } catch(Exception error){return "unknown";}
    }
    private static final long MAX_BODY_SIZE = 10 * 1024 * 1024; // 10MB limit

    public static void main(String[] args) throws IOException {
        HttpServer server = HttpServer.create(new InetSocketAddress(PORT), 0);
        server.createContext("/health", new HealthHandler());
        server.createContext("/decode", new DecodeHandler());
        server.createContext("/encode", new EncodeHandler());
        server.setExecutor(null);
        System.out.printf("CBOR test container (%s %s) listening on port %d%n",
                          LIBRARY_NAME, LIBRARY_VERSION, PORT);
        server.start();
    }

    private static String hexToBytes(String hex, byte[] result) {
        int len = hex.length();
        if (len % 2 != 0) return "Invalid hex length";
        for (int i = 0; i < len / 2; i++) {
            try {
                result[i] = (byte) Integer.parseInt(hex.substring(i * 2, i * 2 + 2), 16);
            } catch (NumberFormatException e) {
                return "Invalid hex character";
            }
        }
        return null;
    }

    private static String bytesToHex(byte[] bytes) {
        return HexFormat.of().formatHex(bytes);
    }

    private static Map<String,Object> typed(String type,Object value) { Map<String,Object> result=new LinkedHashMap<>();result.put("type",type);result.put("value",value);return result; }
    private static Object toJsonSafe(CBORObject obj) {
        if(obj.isTagged()){Map<String,Object> result=typed("tag",toJsonSafe(obj.UntagOne()));result.put("tag",obj.getMostOuterTag().toString());return result;}
        if(obj.isNull())return typed("simple",22);
        if(obj.isUndefined())return typed("simple",23);
        switch(obj.getType()) {
            case Boolean:return typed("simple",obj.AsBoolean()?21:20);
            case Integer:return typed("integer",obj.AsEIntegerValue().toString());
            case FloatingPoint:
                double number=obj.AsDoubleValue();String text=Double.toString(number);
                if(Double.isNaN(number)){long bits=Double.doubleToRawLongBits(number);text="nan:"+(bits>>>63)+":"+java.math.BigInteger.valueOf(bits&((1L<<52)-1)).shiftLeft(12);}
                return typed("float",text);
            case TextString:return typed("text",obj.AsString());
            case ByteString:return typed("bytes",bytesToHex(obj.GetByteString()));
            case Array:List<Object> a=new ArrayList<>();for(CBORObject v:obj.getValues())a.add(toJsonSafe(v));return typed("array",a);
            case Map:List<Object> pairs=new ArrayList<>();for(CBORObject k:obj.getKeys())pairs.add(Arrays.asList(toJsonSafe(k),toJsonSafe(obj.get(k))));return typed("map",pairs);
            default:return typed("simple",obj.getSimpleValue());
        }
    }
    private static CBORObject fromJsonSafe(CBORObject item) {
        CBORObject value=item.get("value");
        switch(item.get("type").AsString()) {
            case "integer":return CBORObject.FromObject(EInteger.FromString(value.AsString()));
            case "float":
                String text=value.AsString();double number;
                if(text.startsWith("nan:")){String[] parts=text.split(":");long bits=(Long.parseLong(parts[1])<<63)|(2047L<<52)|new java.math.BigInteger(parts[2]).shiftRight(12).longValue();number=Double.longBitsToDouble(bits);}else number=Double.parseDouble(text);
                return CBORObject.FromObject(number);
            case "bytes":String hex=value.AsString();byte[] bytes=new byte[hex.length()/2];String error=hexToBytes(hex,bytes);if(error!=null)throw new IllegalArgumentException(error);return CBORObject.FromObject(bytes);
            case "text":return CBORObject.FromObject(value.AsString());
            case "simple":return CBORObject.FromSimpleValue(value.AsInt32());
            case "tag":return fromJsonSafe(value).WithTag(EInteger.FromString(item.get("tag").AsString()));
            case "array":CBORObject array=CBORObject.NewArray();for(CBORObject child:value.getValues())array.Add(fromJsonSafe(child));return array;
            case "map":CBORObject map=CBORObject.NewMap();for(CBORObject pair:value.getValues())map.set(fromJsonSafe(pair.get(0)),fromJsonSafe(pair.get(1)));return map;
            default:throw new IllegalArgumentException("Unsupported protocol type");
        }
    }

    private static String toJsonString(Object obj) {
        if (obj == null) return "null";
        if (obj instanceof String) return "\"" + escapeJson((String) obj) + "\"";
        if (obj instanceof Number || obj instanceof Boolean) return obj.toString();
        if (obj instanceof List) {
            StringBuilder sb = new StringBuilder("[");
            boolean first = true;
            for (Object item : (List<?>) obj) {
                if (!first) sb.append(",");
                sb.append(toJsonString(item));
                first = false;
            }
            sb.append("]");
            return sb.toString();
        }
        if (obj instanceof Map) {
            StringBuilder sb = new StringBuilder("{");
            boolean first = true;
            for (Map.Entry<?, ?> entry : ((Map<?, ?>) obj).entrySet()) {
                if (!first) sb.append(",");
                sb.append("\"").append(escapeJson(entry.getKey().toString())).append("\":");
                sb.append(toJsonString(entry.getValue()));
                first = false;
            }
            sb.append("}");
            return sb.toString();
        }
        return "\"" + escapeJson(obj.toString()) + "\"";
    }

    private static String escapeJson(String s) {
        if(s==null)return "null";
        StringBuilder result=new StringBuilder();
        for(char c:s.toCharArray()){
            if(c=='"'||c=='\\')result.append('\\').append(c);
            else if(c<32)result.append(String.format(java.util.Locale.ROOT,"\\u%04x",(int)c));
            else result.append(c);
        }
        return result.toString();
    }

    private static void sendResponse(HttpExchange exchange, int status, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, bytes.length);
        try (OutputStream os = exchange.getResponseBody()) {
            os.write(bytes);
        }
    }

    private static String readBody(HttpExchange exchange) throws IOException {
        long contentLength = Long.parseLong(exchange.getRequestHeaders().getFirst("Content-Length"));
        if (contentLength > MAX_BODY_SIZE) {
            throw new IOException("Request body too large (max 10MB)");
        }
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(exchange.getRequestBody(), StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) {
                sb.append(line);
            }
            return sb.toString();
        }
    }

    static class HealthHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            String response = String.format(java.util.Locale.ROOT,
                "{\"status\":\"ok\",\"library\":\"%s\",\"version\":\"%s\",\"language\":\"java\",\"runtime\":\"%s\",\"protocolVersion\":3,\"profiles\":[\"permissive\"],\"operations\":[\"decode\",\"encode\",\"roundtrip\",\"byte-roundtrip\"]}",
                LIBRARY_NAME, LIBRARY_VERSION, System.getProperty("java.runtime.version"));
            sendResponse(exchange, 200, response);
        }
    }

    static class DecodeHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if (!"POST".equals(exchange.getRequestMethod())) {
                sendResponse(exchange, 405, "{\"success\":false,\"error\":\"Method not allowed\"}");
                return;
            }

            String body = readBody(exchange);
            CBORObject request = CBORObject.FromJSONString(body);
            if (!request.ContainsKey("hex")) {
                sendResponse(exchange, 400, "{\"success\":false,\"error\":\"Missing \\\"hex\\\" field\"}");
                return;
            }

            String hex = request.get("hex").AsString();
            long start = System.nanoTime();

            try {
                byte[] bytes = new byte[hex.length() / 2];
                String error = hexToBytes(hex, bytes);
                if (error != null) {
                    sendResponse(exchange, 200, "{\"success\":false,\"error\":\"" + error + "\"}");
                    return;
                }

                CBORObject decoded = CBORObject.DecodeFromBytes(bytes);
                double duration = (System.nanoTime() - start) / 1_000_000.0;

                Object result;
                try { result = toJsonSafe(decoded); }
                catch (Exception e) { sendResponse(exchange, 200, toJsonString(Map.of("success",false,"error",Map.of("code","adapter_limitation","message",String.valueOf(e.getMessage()))))); return; }
                String response = String.format(java.util.Locale.ROOT,
                    "{\"success\":true,\"result\":%s,\"duration_ms\":%.3f}",
                    toJsonString(result), duration);
                sendResponse(exchange, 200, response);

            } catch (Exception e) {
                sendResponse(exchange, 200,
                    toJsonString(Map.of("success",false,"error",Map.of("code",e instanceof com.upokecenter.cbor.CBORException ? "invalid" : "codec_error","message",String.valueOf(e.getMessage())))));
            }
        }
    }

    static class EncodeHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if (!"POST".equals(exchange.getRequestMethod())) {
                sendResponse(exchange, 405, "{\"success\":false,\"error\":\"Method not allowed\"}");
                return;
            }

            String body = readBody(exchange);
            CBORObject request = CBORObject.FromJSONString(body);
            if (!request.ContainsKey("value")) {
                sendResponse(exchange, 400, "{\"success\":false,\"error\":\"Missing \\\"value\\\" field\"}");
                return;
            }

            long start = System.nanoTime();

            try {
                CBORObject value;
                try { value = fromJsonSafe(request.get("value")); }
                catch (Exception e) { sendResponse(exchange,200,toJsonString(Map.of("success",false,"error",Map.of("code","adapter_limitation","message",String.valueOf(e.getMessage())))));return; }
                byte[] encoded = value.EncodeToBytes();
                double duration = (System.nanoTime() - start) / 1_000_000.0;

                String response = String.format(java.util.Locale.ROOT,
                    "{\"success\":true,\"hex\":\"%s\",\"duration_ms\":%.3f}",
                    bytesToHex(encoded), duration);
                sendResponse(exchange, 200, response);

            } catch (Exception e) {
                sendResponse(exchange, 200,
                    "{\"success\":false,\"error\":\"" + escapeJson(e.getMessage()) + "\"}");
            }
        }
    }
}
