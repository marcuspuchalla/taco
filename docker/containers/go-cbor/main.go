package main

import (
	"encoding/hex"
	"encoding/json"
	"fmt"
	"github.com/fxamacker/cbor/v2"
	"log"
	"math"
	"math/big"
	"net/http"
	"os"
	"reflect"
	"runtime"
	"runtime/debug"
	"strconv"
	"strings"
)

type item = map[string]interface{}

func typed(v interface{}) item {
	if v == nil {
		return item{"type": "simple", "value": 22}
	}
	switch x := v.(type) {
	case cbor.Tag:
		return item{"type": "tag", "tag": strconv.FormatUint(x.Number, 10), "value": typed(x.Content)}
	case cbor.SimpleValue:
		return item{"type": "simple", "value": uint8(x)}
	case cbor.ByteString:
		return item{"type": "bytes", "value": hex.EncodeToString([]byte(x))}
	case big.Int:
		return item{"type": "integer", "value": x.String()}
	case *big.Int:
		return item{"type": "integer", "value": x.String()}
	case bool:
		if x {
			return item{"type": "simple", "value": 21}
		}
		return item{"type": "simple", "value": 20}
	case string:
		return item{"type": "text", "value": x}
	case []byte:
		return item{"type": "bytes", "value": hex.EncodeToString(x)}
	case float64:
		s := strconv.FormatFloat(x, 'g', -1, 64)
		if math.IsNaN(x) {
			bits := math.Float64bits(x)
			payload := new(big.Int).SetUint64(bits & ((1 << 52) - 1))
			payload.Lsh(payload, 12)
			s = fmt.Sprintf("nan:%d:%s", bits>>63, payload.String())
		} else if math.IsInf(x, 1) {
			s = "Infinity"
		} else if math.IsInf(x, -1) {
			s = "-Infinity"
		}
		return item{"type": "float", "value": s}
	}
	r := reflect.ValueOf(v)
	switch r.Kind() {
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		return item{"type": "integer", "value": strconv.FormatInt(r.Int(), 10)}
	case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		return item{"type": "integer", "value": strconv.FormatUint(r.Uint(), 10)}
	case reflect.Slice, reflect.Array:
		a := make([]item, r.Len())
		for i := range a {
			a[i] = typed(r.Index(i).Interface())
		}
		return item{"type": "array", "value": a}
	case reflect.Map:
		a := make([][]item, 0, r.Len())
		for _, k := range r.MapKeys() {
			a = append(a, []item{typed(k.Interface()), typed(r.MapIndex(k).Interface())})
		}
		return item{"type": "map", "value": a}
	}
	panic(fmt.Sprintf("adapter_limitation: native %T cannot retain its original CBOR type", v))
}
func native(v interface{}) (interface{}, error) {
	x, ok := v.(map[string]interface{})
	if !ok {
		return nil, fmt.Errorf("expected typed value")
	}
	s, _ := x["value"].(string)
	switch x["type"] {
	case "integer":
		n, ok := new(big.Int).SetString(s, 10)
		if !ok {
			return nil, fmt.Errorf("invalid integer")
		}
		if n.IsInt64() {
			return n.Int64(), nil
		}
		if n.IsUint64() {
			return n.Uint64(), nil
		}
		return *n, nil
	case "float":
		if strings.HasPrefix(s, "nan:") {
			p := strings.Split(s, ":")
			sign, _ := strconv.ParseUint(p[1], 10, 64)
			payload, ok := new(big.Int).SetString(p[2], 10)
			if !ok {
				return nil, fmt.Errorf("invalid NaN")
			}
			return math.Float64frombits((sign << 63) | (2047 << 52) | payload.Rsh(payload, 12).Uint64()), nil
		}
		return strconv.ParseFloat(s, 64)
	case "bytes":
		return hex.DecodeString(s)
	case "text":
		return s, nil
	case "simple":
		return cbor.SimpleValue(uint8(x["value"].(float64))), nil
	case "tag":
		n, e := strconv.ParseUint(x["tag"].(string), 10, 64)
		if e != nil {
			return nil, e
		}
		v, e := native(x["value"])
		return cbor.Tag{Number: n, Content: v}, e
	case "array":
		a := x["value"].([]interface{})
		r := make([]interface{}, len(a))
		for i, v := range a {
			var e error
			r[i], e = native(v)
			if e != nil {
				return nil, e
			}
		}
		return r, nil
	case "map":
		r := map[interface{}]interface{}{}
		for _, p := range x["value"].([]interface{}) {
			pair := p.([]interface{})
			k, e := native(pair[0])
			if e != nil {
				return nil, e
			}
			if b, ok := k.([]byte); ok {
				k = cbor.ByteString(b)
			}
			if k != nil && !reflect.TypeOf(k).Comparable() {
				return nil, fmt.Errorf("adapter_limitation: non-comparable native map key")
			}
			v, e := native(pair[1])
			if e != nil {
				return nil, e
			}
			r[k] = v
		}
		return r, nil
	}
	return nil, fmt.Errorf("unsupported protocol type")
}
func main() {
	version := "unknown"
	if info, ok := debug.ReadBuildInfo(); ok {
		for _, d := range info.Deps {
			if d.Path == "github.com/fxamacker/cbor/v2" {
				version = d.Version
			}
		}
	}
	dec, err := (cbor.DecOptions{MaxNestedLevels: 100, MapKeyByteString: cbor.MapKeyByteStringAllowed}).DecMode()
	if err != nil {
		log.Fatal(err)
	}
	http.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		send := func(v interface{}) { json.NewEncoder(w).Encode(v) }
		fail := func(code string, e interface{}) {
			send(item{"success": false, "error": item{"code": code, "message": fmt.Sprint(e)}})
		}
		defer func() {
			if e := recover(); e != nil {
				code := "codec_error"
				if strings.Contains(fmt.Sprint(e), "adapter_limitation") {
					code = "adapter_limitation"
				}
				fail(code, e)
			}
		}()
		if r.URL.Path == "/health" {
			send(item{"status": "ok", "protocolVersion": 3, "library": "fxamacker-cbor", "version": version, "runtime": runtime.Version(), "profiles": []string{"permissive"}, "operations": []string{"decode", "encode", "roundtrip", "byte-roundtrip", "deterministic"}, "fidelity": "Native Go values; automatic known tags, nil undefined and native map equality may lose distinctions"})
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, 10*1024*1024)
		var data item
		if e := json.NewDecoder(r.Body).Decode(&data); e != nil {
			fail("bridge_error", e)
			return
		}
		if p, _ := data["profile"].(string); p != "" && p != "permissive" {
			fail("unsupported", "unsupported profile")
			return
		}
		if r.URL.Path == "/decode" {
			b, e := hex.DecodeString(data["hex"].(string))
			if e != nil {
				fail("malformed", e)
				return
			}
			var v interface{}
			if e = dec.Unmarshal(b, &v); e != nil {
				fail("invalid", e)
				return
			}
			send(item{"success": true, "result": typed(v)})
			return
		}
		if r.URL.Path == "/encode" {
			v, e := native(data["value"])
			if e != nil {
				fail("adapter_limitation", e)
				return
			}
			enc, _ := cbor.EncOptions{}.EncMode()
			if opt, ok := data["options"].(map[string]interface{}); ok && opt["canonical"] == true {
				enc, _ = cbor.CoreDetEncOptions().EncMode()
			}
			b, e := enc.Marshal(v)
			if e != nil {
				fail("invalid", e)
				return
			}
			send(item{"success": true, "hex": hex.EncodeToString(b)})
			return
		}
		fail("unsupported", "unknown operation")
	})
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	log.Fatal(http.ListenAndServe(":"+port, nil))
}
