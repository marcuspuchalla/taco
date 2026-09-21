using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Text;
using System.Text.Json;
using PeterO.Cbor;

class Server
{
    const int Port = 8080;
    const string LibraryName = "PeterO.Cbor";
    const string LibraryVersion = "4.5.5";
    static string InstalledVersion()
    {
        using var deps = JsonDocument.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory,"CborServer.deps.json")));
        foreach(var library in deps.RootElement.GetProperty("libraries").EnumerateObject())
            if(library.Name.StartsWith("PeterO.Cbor/",StringComparison.OrdinalIgnoreCase)) return library.Name.Split('/')[1];
        return "unknown";
    }
    static readonly JsonSerializerOptions JsonOptions = new() { MaxDepth = 2048 };
    static string Serialize(object value) => JsonSerializer.Serialize(value, JsonOptions);
    const long MaxBodySize = 10 * 1024 * 1024; // 10MB limit

    static void Main(string[] args)
    {
        var listener = new HttpListener();
        listener.Prefixes.Add($"http://*:{Port}/");
        listener.Start();
        Console.WriteLine($"CBOR test container ({LibraryName} {LibraryVersion}) listening on port {Port}");

        while (true)
        {
            var context = listener.GetContext();
            try
            {
                HandleRequest(context);
            }
            catch (Exception ex)
            {
                SendResponse(context.Response, 500,
                    Serialize(new { success = false, error = ex.Message }));
            }
        }
    }

    static void HandleRequest(HttpListenerContext context)
    {
        var request = context.Request;
        var response = context.Response;

        if (request.HttpMethod == "GET" && request.Url?.AbsolutePath == "/health")
        {
            HandleHealth(response);
        }
        else if (request.HttpMethod == "POST" && request.Url?.AbsolutePath == "/decode")
        {
            HandleDecode(request, response);
        }
        else if (request.HttpMethod == "POST" && request.Url?.AbsolutePath == "/encode")
        {
            HandleEncode(request, response);
        }
        else
        {
            SendResponse(response, 404, Serialize(new { error = "Not found" }));
        }
    }

    static void HandleHealth(HttpListenerResponse response)
    {
        var result = new { status = "ok", protocolVersion = 3, library = LibraryName, version = InstalledVersion(), assemblyVersion = typeof(CBORObject).Assembly.GetName().Version?.ToString(), packagePin = LibraryVersion, runtime = Environment.Version.ToString(), language = "csharp", profiles = new[]{"permissive"}, operations = new[]{"decode","encode","roundtrip","byte-roundtrip"}, fidelity = "Native CBORObject types, tags and map keys; native duplicate map policy" };
        SendResponse(response, 200, Serialize(result));
    }

    static void HandleDecode(HttpListenerRequest request, HttpListenerResponse response)
    {
        if (request.ContentLength64 > MaxBodySize)
        {
            SendResponse(response, 413,
                Serialize(new { success = false, error = "Request body too large (max 10MB)" }));
            return;
        }
        using var reader = new StreamReader(request.InputStream, request.ContentEncoding);
        var body = reader.ReadToEnd();

        using var doc = JsonDocument.Parse(body, new JsonDocumentOptions { MaxDepth = 2048 });
        if (!doc.RootElement.TryGetProperty("hex", out var hexElement))
        {
            SendResponse(response, 400,
                Serialize(new { success = false, error = "Missing \"hex\" field" }));
            return;
        }

        var hex = hexElement.GetString();
        if (string.IsNullOrEmpty(hex))
        {
            SendResponse(response, 200,
                Serialize(new { success = false, error = "Empty hex string" }));
            return;
        }

        var sw = Stopwatch.StartNew();
        try
        {
            var bytes = HexToBytes(hex);
            var decoded = CBORObject.DecodeFromBytes(bytes);
            sw.Stop();

            object result;
            try { result = ToJsonSafe(decoded); }
            catch(Exception ex) { SendResponse(response,200,Serialize(new {success=false,error=new {code="adapter_limitation",message=ex.Message}}));return; }
            var responseObj = new Dictionary<string, object?>
            {
                ["success"] = true,
                ["result"] = result,
                ["duration_ms"] = sw.Elapsed.TotalMilliseconds
            };
            SendResponse(response, 200, Serialize(responseObj));
        }
        catch (Exception ex)
        {
            SendResponse(response, 200,
                Serialize(new { success = false, error = new {code=ex is CBORException ? "invalid" : "codec_error",message=ex.Message} }));
        }
    }

    static void HandleEncode(HttpListenerRequest request, HttpListenerResponse response)
    {
        if (request.ContentLength64 > MaxBodySize)
        {
            SendResponse(response, 413,
                Serialize(new { success = false, error = "Request body too large (max 10MB)" }));
            return;
        }
        using var reader = new StreamReader(request.InputStream, request.ContentEncoding);
        var body = reader.ReadToEnd();

        using var doc = JsonDocument.Parse(body, new JsonDocumentOptions { MaxDepth = 2048 });
        if (!doc.RootElement.TryGetProperty("value", out var valueElement))
        {
            SendResponse(response, 400,
                Serialize(new { success = false, error = "Missing \"value\" field" }));
            return;
        }

        var sw = Stopwatch.StartNew();
        try
        {
            CBORObject cbor;
            try { cbor = FromJsonSafe(valueElement); }
            catch(Exception ex) { SendResponse(response,200,Serialize(new {success=false,error=new {code="adapter_limitation",message=ex.Message}}));return; }
            var bytes = cbor.EncodeToBytes();
            sw.Stop();

            var responseObj = new Dictionary<string, object>
            {
                ["success"] = true,
                ["hex"] = BytesToHex(bytes),
                ["duration_ms"] = sw.Elapsed.TotalMilliseconds
            };
            SendResponse(response, 200, Serialize(responseObj));
        }
        catch (Exception ex)
        {
            SendResponse(response, 200,
                Serialize(new { success = false, error = ex.Message }));
        }
    }

    static Dictionary<string, object?> Typed(string type, object? value) => new() { ["type"] = type, ["value"] = value };
    static object ToJsonSafe(CBORObject obj)
    {
        if (obj.IsTagged) { var t=Typed("tag",ToJsonSafe(obj.UntagOne()));t["tag"]=obj.MostOuterTag.ToString();return t; }
        if (obj.IsNull) return Typed("simple",22);
        if (obj.IsUndefined) return Typed("simple",23);
        switch (obj.Type) {
            case CBORType.Boolean: return Typed("simple",obj.AsBoolean()?21:20);
            case CBORType.Integer: return Typed("integer",obj.AsEIntegerValue().ToString());
            case CBORType.FloatingPoint:
                var d=obj.AsDoubleValue(); string text;
                if (double.IsNaN(d)) { ulong bits=unchecked((ulong)BitConverter.DoubleToInt64Bits(d)); var payload=new System.Numerics.BigInteger(bits & ((1UL<<52)-1))<<12; text=$"nan:{bits>>63}:{payload}"; }
                else text=d.ToString("R",System.Globalization.CultureInfo.InvariantCulture);
                return Typed("float",text);
            case CBORType.ByteString: return Typed("bytes",BytesToHex(obj.GetByteString()));
            case CBORType.TextString: return Typed("text",obj.AsString());
            case CBORType.Array:
                var list=new List<object>();foreach(var value in obj.Values)list.Add(ToJsonSafe(value));return Typed("array",list);
            case CBORType.Map:
                var pairs=new List<object[]>();foreach(var key in obj.Keys)pairs.Add(new object[]{ToJsonSafe(key),ToJsonSafe(obj[key])});return Typed("map",pairs);
            default: return Typed("simple",obj.SimpleValue);
        }
    }
    static CBORObject FromJsonSafe(JsonElement item)
    {
        var value=item.GetProperty("value");
        switch(item.GetProperty("type").GetString()) {
            case "integer": return CBORObject.FromObject(PeterO.Numbers.EInteger.FromString(value.GetString()));
            case "float":
                string text=value.GetString()!; double number;
                if(text.StartsWith("nan:")){var parts=text.Split(':');ulong bits=(ulong.Parse(parts[1])<<63)|(2047UL<<52)|(ulong)(System.Numerics.BigInteger.Parse(parts[2])>>12);number=BitConverter.Int64BitsToDouble(unchecked((long)bits));}
                else number=double.Parse(text,System.Globalization.CultureInfo.InvariantCulture);
                return CBORObject.FromObject(number);
            case "text": return CBORObject.FromObject(value.GetString());
            case "bytes": return CBORObject.FromObject(HexToBytes(value.GetString()!));
            case "simple": return CBORObject.FromSimpleValue(value.GetInt32());
            case "tag": return FromJsonSafe(value).WithTag(PeterO.Numbers.EInteger.FromString(item.GetProperty("tag").GetString()));
            case "array":var array=CBORObject.NewArray();foreach(var child in value.EnumerateArray())array.Add(FromJsonSafe(child));return array;
            case "map":var map=CBORObject.NewMap();foreach(var pair in value.EnumerateArray())map[FromJsonSafe(pair[0])]=FromJsonSafe(pair[1]);return map;
            default:throw new ArgumentException("Unsupported protocol type");
        }
    }

    static byte[] HexToBytes(string hex)
    {
        if (hex.Length % 2 != 0) throw new ArgumentException("Invalid hex length");
        var bytes = new byte[hex.Length / 2];
        for (int i = 0; i < bytes.Length; i++)
            bytes[i] = Convert.ToByte(hex.Substring(i * 2, 2), 16);
        return bytes;
    }

    static string BytesToHex(byte[] bytes)
    {
        var sb = new StringBuilder(bytes.Length * 2);
        foreach (var b in bytes)
            sb.Append(b.ToString("x2"));
        return sb.ToString();
    }

    static void SendResponse(HttpListenerResponse response, int statusCode, string body)
    {
        response.StatusCode = statusCode;
        response.ContentType = "application/json";
        var buffer = Encoding.UTF8.GetBytes(body);
        response.ContentLength64 = buffer.Length;
        response.OutputStream.Write(buffer, 0, buffer.Length);
        response.OutputStream.Close();
    }
}
