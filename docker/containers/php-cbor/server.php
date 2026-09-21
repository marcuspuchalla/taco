<?php
/**
 * CBOR Test Container - PHP with spomky-labs/cbor-php
 */

require_once __DIR__ . '/vendor/autoload.php';

use CBOR\Decoder;
use CBOR\StringStream;
use CBOR\ByteStringObject;
use CBOR\TextStringObject;
use CBOR\UnsignedIntegerObject;
use CBOR\NegativeIntegerObject;
use CBOR\ListObject;
use CBOR\MapObject;
use CBOR\Tag;
use CBOR\IndefiniteLengthByteStringObject;
use CBOR\IndefiniteLengthTextStringObject;
use CBOR\IndefiniteLengthListObject;
use CBOR\IndefiniteLengthMapObject;

define('PORT', (int)(getenv('PORT') ?: 8080));
const LIBRARY_NAME = 'spomky-labs/cbor-php';
const LIBRARY_VERSION = '3.1.0';
const MAX_BODY_SIZE = 10 * 1024 * 1024; // 10MB limit

function typed(string $type, mixed $value): array { return ['type'=>$type,'value'=>$value]; }
function toJsonSafe($item) {
    if ($item instanceof Tag) {
        $data=$item->getData();$tag=$data===null?(string)$item->getAdditionalInformation():gmp_strval(gmp_init(bin2hex($data),16));
        return ['type'=>'tag','tag'=>$tag,'value'=>toJsonSafe($item->getValue())];
    }
    if ($item instanceof \CBOR\OtherObject\FalseObject) return typed('simple',20);
    if ($item instanceof \CBOR\OtherObject\TrueObject) return typed('simple',21);
    if ($item instanceof \CBOR\OtherObject\NullObject) return typed('simple',22);
    if ($item instanceof \CBOR\OtherObject\UndefinedObject) return typed('simple',23);
    if ($item instanceof \CBOR\OtherObject\SimpleObject) return typed('simple',$item->normalize());
    if ($item instanceof \CBOR\OtherObject\HalfPrecisionFloatObject || $item instanceof \CBOR\OtherObject\SinglePrecisionFloatObject || $item instanceof \CBOR\OtherObject\DoublePrecisionFloatObject) {
        $number=$item->normalize();$text='';
        if (is_nan($number)) { $precision=$item instanceof \CBOR\OtherObject\HalfPrecisionFloatObject?10:($item instanceof \CBOR\OtherObject\SinglePrecisionFloatObject?23:52);$payload=gmp_mul($item->getMantissa(),gmp_pow(2,64-$precision));$text='nan:'.($item->getSign()<0?'1':'0').':'.gmp_strval($payload); }
        elseif(is_infinite($number))$text=$number>0?'Infinity':'-Infinity';
        elseif($number==0 && $item->getSign()<0)$text='-0';
        else $text=sprintf('%.17g',(float)$number);
        return typed('float',$text);
    }
    if ($item instanceof UnsignedIntegerObject || $item instanceof NegativeIntegerObject) return typed('integer',(string)$item->normalize());
    if ($item instanceof ByteStringObject || $item instanceof IndefiniteLengthByteStringObject) return typed('bytes',bin2hex($item->normalize()));
    if ($item instanceof TextStringObject || $item instanceof IndefiniteLengthTextStringObject) return typed('text',$item->normalize());
    if ($item instanceof ListObject || $item instanceof IndefiniteLengthListObject) {
        $values=[];foreach($item as $value)$values[]=toJsonSafe($value);return typed('array',$values);
    }
    if ($item instanceof MapObject || $item instanceof IndefiniteLengthMapObject) {
        $pairs=[];foreach($item as $pair)$pairs[]=[toJsonSafe($pair->getKey()),toJsonSafe($pair->getValue())];return typed('map',$pairs);
    }
    throw new RuntimeException('adapter_limitation: unsupported native CBOR object '.get_debug_type($item));
}
function fromTyped(array $item) {
    $value=$item['value'];
    switch($item['type']) {
        case 'integer':return str_starts_with($value,'-')?NegativeIntegerObject::createFromString($value):UnsignedIntegerObject::createFromString($value);
        case 'text':return TextStringObject::create($value);
        case 'bytes':return ByteStringObject::create(hex2bin($value));
        case 'simple':return \CBOR\OtherObject\SimpleObject::create($value);
        case 'float':
            if(str_starts_with($value,'nan:')) {[, $sign,$payload]=explode(':',$value);$bits=gmp_or(gmp_or(gmp_mul($sign,gmp_pow(2,63)),gmp_mul(2047,gmp_pow(2,52))),gmp_div_q($payload,gmp_pow(2,12)));$bytes=hex2bin(str_pad(gmp_strval($bits,16),16,'0',STR_PAD_LEFT));}
            else {$number=match($value){'NaN'=>NAN,'Infinity'=>INF,'-Infinity'=>-INF,default=>(float)$value};$bytes=pack('E',$number);}
            return \CBOR\OtherObject\DoublePrecisionFloatObject::create($bytes);
        case 'array':return ListObject::create(array_map('fromTyped',$value));
        case 'map':$map=MapObject::create();foreach($value as [$key,$val])$map->add(fromTyped($key),fromTyped($val));return $map;
        case 'tag':
            $tag=gmp_init($item['tag'],10);$data=null;
            if(gmp_cmp($tag,24)<0)$ai=(int)$item['tag'];
            else { $bits=gmp_cmp($tag,256)<0?8:(gmp_cmp($tag,65536)<0?16:(gmp_cmp($tag,'4294967296')<0?32:64));$ai=match($bits){8=>24,16=>25,32=>26,64=>27};$data=hex2bin(str_pad(gmp_strval($tag,16),$bits/4,'0',STR_PAD_LEFT)); }
            return \CBOR\Tag\GenericTag::createFromLoadedData($ai,$data,fromTyped($value));
    }
    throw new RuntimeException('unsupported: protocol type');
}
/** Adds a position counter to the library stream without inspecting CBOR bytes. */
final class CountingStream implements \CBOR\Stream {
    public int $position=0;
    public function __construct(private \CBOR\StringStream $inner) {}
    public function read(int $length): string { $bytes=$this->inner->read($length);$this->position+=strlen($bytes);return $bytes; }
}

function handleHealth(): array {
    return [
        'status' => 'ok',
        'library' => LIBRARY_NAME,
        'version' => \Composer\InstalledVersions::getPrettyVersion('spomky-labs/cbor-php'),
        'protocolVersion'=>3,'runtime'=>PHP_VERSION,'profiles'=>['permissive'],'operations'=>['decode','encode','roundtrip','byte-roundtrip'],'fidelity'=>'Native CBOR objects and map entry keys',
        'language' => 'php'
    ];
}

function handleDecode(array $body): array {
    if (!isset($body['hex'])) {
        return ['success' => false, 'error' => 'Missing "hex" field'];
    }

    $hex = $body['hex'];
    $start = microtime(true);

    try {
        $bytes = hex2bin($hex);
        if ($bytes === false) {
            return ['success' => false, 'error' => 'Invalid hex string'];
        }

        $stream = new CountingStream(StringStream::create($bytes));
        $decoder = Decoder::create();
        $decoded = $decoder->decode($stream);
        if($stream->position!==strlen($bytes))throw new RuntimeException('Trailing data after one CBOR item');

        $duration = (microtime(true) - $start) * 1000;

        try { $result=toJsonSafe($decoded); }
        catch(Throwable $e) { return ['success'=>false,'error'=>['code'=>'adapter_limitation','message'=>$e->getMessage()]]; }
        return [
            'success' => true,
            'result' => $result,
            'duration_ms' => $duration
        ];
    } catch (Throwable $e) {
        return ['success'=>false,'error'=>['code'=>$e instanceof \Error?'codec_error':'invalid','message'=>$e->getMessage()]];
    }
}

function handleEncode(array $body): array {
    try { $object=fromTyped($body['value']);return ['success'=>true,'hex'=>bin2hex((string)$object)]; }
    catch(Throwable $e) { return ['success'=>false,'error'=>['code'=>str_contains($e->getMessage(),'adapter_limitation')?'adapter_limitation':'unsupported','message'=>$e->getMessage()]]; }
}

// Simple HTTP server
$socket = stream_socket_server("tcp://0.0.0.0:" . PORT, $errno, $errstr);
if (!$socket) {
    die("Failed to create socket: $errstr ($errno)\n");
}

echo "CBOR test container (" . LIBRARY_NAME . " " . LIBRARY_VERSION . ") listening on port " . PORT . "\n";

while ($conn = stream_socket_accept($socket, -1)) {
    $request = '';
    while (($line = fgets($conn)) !== false) {
        $request .= $line;
        if ($line === "\r\n") break;
    }

    // Parse request
    preg_match('/^(\w+)\s+(\S+)/', $request, $matches);
    $method = $matches[1] ?? 'GET';
    $path = $matches[2] ?? '/';

    // Get content length and read body
    $body = '';
    if (preg_match('/Content-Length:\s*(\d+)/i', $request, $clMatches)) {
        $contentLength = (int)$clMatches[1];
        if ($contentLength > MAX_BODY_SIZE) {
            $json = json_encode(['success' => false, 'error' => 'Request body too large (max 10MB)']);
            $httpResponse = "HTTP/1.1 413 Payload Too Large\r\n";
            $httpResponse .= "Content-Type: application/json\r\n";
            $httpResponse .= "Content-Length: " . strlen($json) . "\r\n";
            $httpResponse .= "Connection: close\r\n\r\n";
            $httpResponse .= $json;
            fwrite($conn, $httpResponse);
            fclose($conn);
            continue;
        }
        while(strlen($body)<$contentLength && !feof($conn)) { $part=fread($conn,$contentLength-strlen($body));if($part===false||$part==='')break;$body.=$part; }
    }

    // Route request
    $response = null;
    $status = 200;

    if ($method === 'GET' && $path === '/health') {
        $response = handleHealth();
    } elseif ($method === 'POST' && $path === '/decode') {
        $bodyArr = json_decode($body, true) ?? [];
        $response = handleDecode($bodyArr);
        if (!$response['success'] && isset($bodyArr['hex']) === false) {
            $status = 400;
        }
    } elseif ($method === 'POST' && $path === '/encode') {
        $bodyArr = json_decode($body, true) ?? [];
        $response = handleEncode($bodyArr);
    } else {
        $response = ['error' => 'Not found'];
        $status = 404;
    }

    $json = json_encode($response, JSON_UNESCAPED_SLASHES);
    if($json===false) $json=json_encode(['success'=>false,'error'=>['code'=>json_last_error()===JSON_ERROR_DEPTH?'resource_limit':'codec_error','origin'=>'native-output','message'=>'Native output cannot be represented as UTF-8 JSON: '.json_last_error_msg()]]);
    $httpResponse = "HTTP/1.1 $status OK\r\n";
    $httpResponse .= "Content-Type: application/json\r\n";
    $httpResponse .= "Content-Length: " . strlen($json) . "\r\n";
    $httpResponse .= "Connection: close\r\n";
    $httpResponse .= "\r\n";
    $httpResponse .= $json;

    fwrite($conn, $httpResponse);
    fclose($conn);
}
