"""TACO v3: cbor2 native values with explicit typed transport."""
import io, json, math, platform, struct
from importlib.metadata import version
from http.server import HTTPServer, BaseHTTPRequestHandler
import cbor2

class AdapterLimitation(Exception): pass
class NativeOutputError(Exception): pass

def typed(value):
    if value is None: return {'type':'simple','value':22}
    if value is cbor2.undefined: return {'type':'simple','value':23}
    if isinstance(value, bool): return {'type':'simple','value':21 if value else 20}
    if isinstance(value, cbor2.CBORSimpleValue):
        if 24 <= value.value <= 31: raise NativeOutputError('Native decoder accepted a reserved CBOR simple value')
        return {'type':'simple','value':value.value}
    if isinstance(value, int): return {'type':'integer','value':str(value)}
    if isinstance(value, float):
        if math.isnan(value):
            bits = int.from_bytes(struct.pack('>d',value),'big'); text = f'nan:{bits >> 63}:{(bits & ((1 << 52)-1)) << 12}'
        elif math.isinf(value): text = 'Infinity' if value > 0 else '-Infinity'
        elif value == 0 and math.copysign(1,value) < 0: text = '-0'
        else: text = repr(value); text = text[:-2] if text.endswith('.0') else text
        return {'type':'float','value':text}
    if isinstance(value, str): return {'type':'text','value':value}
    if isinstance(value, (bytes,bytearray)): return {'type':'bytes','value':value.hex()}
    if isinstance(value, cbor2.CBORTag): return {'type':'tag','tag':str(value.tag),'value':typed(value.value)}
    if isinstance(value, (list,tuple)): return {'type':'array','value':[typed(v) for v in value]}
    if isinstance(value, dict): return {'type':'map','value':[[typed(k),typed(v)] for k,v in value.items()]}
    raise AdapterLimitation(f'Native {type(value).__name__} cannot retain its original tag')

def native(item, key=False):
    kind, value = item['type'], item['value']
    if kind == 'integer': return int(value)
    if kind == 'float':
        if value.startswith('nan:'):
            _, sign, payload = value.split(':'); return struct.unpack('>d',((int(sign)<<63)|(2047<<52)|(int(payload)>>12)).to_bytes(8,'big'))[0]
        return float(value)
    if kind == 'bytes': return bytes.fromhex(value)
    if kind == 'text': return value
    if kind == 'simple': return {20:False,21:True,22:None,23:cbor2.undefined}.get(value, cbor2.CBORSimpleValue(value))
    if kind == 'array': return tuple(native(v,True) for v in value) if key else [native(v) for v in value]
    if kind == 'map':
        try: return {native(k,True):native(v) for k,v in value}
        except TypeError as error: raise AdapterLimitation('Native map cannot use this CBOR key type') from error
    if kind == 'tag': return cbor2.CBORTag(int(item['tag']),native(value,key))
    raise AdapterLimitation('Unknown typed input')

def decode(hex_value):
    source = io.BytesIO(bytes.fromhex(hex_value)); value = cbor2.CBORDecoder(source).decode()
    if source.read(1): raise ValueError('Trailing data after one CBOR item')
    return value

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def send(self,body,status=200):
        self.send_response(status); self.send_header('Content-Type','application/json'); self.end_headers(); self.wfile.write(json.dumps(body).encode())
    def do_GET(self):
        self.send({'status':'ok','protocolVersion':3,'library':'cbor2','version':version('cbor2'),'runtime':platform.python_version(),'profiles':['permissive'],'operations':['decode','encode','roundtrip','byte-roundtrip','deterministic'],'fidelity':'Native Python types; automatic semantic tags and native map equality may lose wire distinctions'})
    def do_POST(self):
        length = int(self.headers.get('Content-Length',0))
        if length > 10*1024*1024: return self.send({'success':False,'error':{'code':'resource_limit','message':'Request exceeds 10 MB'}},413)
        try: data = json.loads(self.rfile.read(length))
        except Exception as error: return self.send({'success':False,'error':{'code':'bridge_error','message':str(error)}},400)
        if data.get('profile','permissive') != 'permissive': return self.send({'success':False,'error':{'code':'unsupported','message':'Unsupported profile'}})
        try:
            if self.path == '/decode':
                value = decode(data['hex'])
                try: result = typed(value)
                except Exception as error: return self.send({'success':False,'error':{'code':'codec_error' if isinstance(error,NativeOutputError) else 'adapter_limitation','message':str(error)}})
                return self.send({'success':True,'protocolVersion':3,'result':result})
            if self.path == '/encode':
                value = native(data['value']); encoded = cbor2.dumps(value, canonical=data.get('options',{}).get('canonical',False))
                return self.send({'success':True,'protocolVersion':3,'hex':encoded.hex()})
            return self.send({'success':False,'error':{'code':'unsupported','message':'Unknown operation'}})
        except AdapterLimitation as error: return self.send({'success':False,'error':{'code':'adapter_limitation','message':str(error)}})
        except Exception as error: return self.send({'success':False,'error':{'code':'resource_limit' if isinstance(error,(MemoryError,RecursionError)) else 'codec_error' if isinstance(error,(TypeError,AttributeError)) else 'invalid','message':str(error)}})

if __name__ == '__main__': HTTPServer(('0.0.0.0',8080),Handler).serve_forever()
