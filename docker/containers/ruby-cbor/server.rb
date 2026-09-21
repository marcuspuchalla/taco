#!/usr/bin/env ruby
# CBOR Test Container - Ruby with cbor gem

require 'socket'
require 'json'
require 'cbor'

PORT = 8080
LIBRARY_NAME = 'cbor-ruby'
LIBRARY_VERSION = Gem.loaded_specs.fetch('cbor').version.to_s
MAX_BODY_SIZE = 10 * 1024 * 1024 # 10MB limit
class NativeOutputError < StandardError; end

def typed(type,value)
  {'type'=>type,'value'=>value}
end

def to_json_safe(value)
  case value
  when nil then typed('simple',22)
  when true then typed('simple',21)
  when false then typed('simple',20)
  when Integer then typed('integer',value.to_s)
  when Float
    text = value.to_s
    if value.nan?
      bits=[value].pack('G').unpack1('Q>');text="nan:#{bits >> 63}:#{(bits & ((1 << 52)-1)) << 12}"
    elsif value.infinite? then text=value > 0 ? 'Infinity' : '-Infinity'
    elsif value.zero? && 1.0/value < 0 then text='-0'
    end
    typed('float',text)
  when String
    value.encoding == Encoding::BINARY ? typed('bytes',value.unpack1('H*')) : typed('text',value)
  when Array then typed('array',value.map{|v|to_json_safe(v)})
  when Hash then typed('map',value.map{|k,v|[to_json_safe(k),to_json_safe(v)]})
  when CBOR::Tagged then {'type'=>'tag','tag'=>value.tag.to_s,'value'=>to_json_safe(value.value)}
  when CBOR::Simple
    raise NativeOutputError, 'Native decoder accepted a reserved CBOR simple value' if (24..31).include?(value.value)
    typed('simple',value.value)
  else raise ArgumentError,"Unsupported native value #{value.class}"
  end
end

def from_json_safe(item)
  value=item.fetch('value')
  case item.fetch('type')
  when 'integer' then Integer(value,10)
  when 'float'
    if value.start_with?('nan:')
      _,sign,payload=value.split(':');[(sign.to_i << 63)|(2047 << 52)|(payload.to_i >> 12)].pack('Q>').unpack1('G')
    elsif value=='NaN' then Float::NAN
    elsif value=='Infinity' then Float::INFINITY
    elsif value=='-Infinity' then -Float::INFINITY
    else Float(value)
    end
  when 'bytes' then [value].pack('H*').force_encoding(Encoding::BINARY)
  when 'text' then value.encode(Encoding::UTF_8)
  when 'array' then value.map{|v|from_json_safe(v)}
  when 'map' then value.to_h{|k,v|[from_json_safe(k),from_json_safe(v)]}
  when 'tag' then CBOR::Tagged.new(Integer(item.fetch('tag'),10),from_json_safe(value))
  when 'simple'
    case value
    when 20 then false
    when 21 then true
    when 22 then nil
    else CBOR::Simple.new(value)
    end
  else raise ArgumentError,'Unsupported protocol type'
  end
end

def handle_health
  {
    status: 'ok',
    library: LIBRARY_NAME,
    version: Gem.loaded_specs.fetch('cbor').version.to_s,
    protocolVersion: 3, runtime: RUBY_VERSION, profiles: ['permissive'], operations: ['decode','encode','roundtrip','byte-roundtrip'], fidelity: 'Native Ruby strings, numbers, tags and hash keys; native duplicate policy',
    language: 'ruby'
  }
end

def handle_decode(body)
  unless body['hex']
    return { success: false, error: 'Missing "hex" field' }
  end

  hex = body['hex']
  start_time = Process.clock_gettime(Process::CLOCK_MONOTONIC)

  begin
    origin = 'codec'
    bytes = [hex].pack('H*')
    decoded = CBOR.decode(bytes)
    duration = (Process.clock_gettime(Process::CLOCK_MONOTONIC) - start_time) * 1000
    origin = 'conversion'

    {
      success: true,
      result: to_json_safe(decoded),
      duration_ms: duration
    }
  rescue => e
    code = e.is_a?(NativeOutputError) ? 'codec_error' : origin == 'conversion' ? 'adapter_limitation' : e.is_a?(CBOR::StackError) ? 'resource_limit' : (e.is_a?(CBOR::MalformedFormatError) || e.is_a?(EOFError)) ? 'malformed' : e.is_a?(CBOR::TypeError) ? 'invalid' : 'codec_error'
    { success: false, error: { code: code, native_exception: e.class.to_s, message: e.message } }
  end
end

def handle_encode(body)
  unless body.key?('value')
    return { success: false, error: 'Missing "value" field' }
  end

  start_time = Process.clock_gettime(Process::CLOCK_MONOTONIC)

  begin
    origin = 'conversion'
    value = from_json_safe(body['value'])
    origin = 'codec'
    encoded = CBOR.encode(value)
    duration = (Process.clock_gettime(Process::CLOCK_MONOTONIC) - start_time) * 1000

    {
      success: true,
      hex: encoded.unpack1('H*'),
      duration_ms: duration
    }
  rescue => e
    { success: false, error: { code: origin == 'conversion' ? 'adapter_limitation' : 'codec_error', message: "#{e.class}: #{e.message}" } }
  end
end

def parse_http_request(client)
  request_line = client.gets
  return nil unless request_line

  method, path, _ = request_line.split(' ')

  headers = {}
  while (line = client.gets) && line != "\r\n"
    key, value = line.split(': ', 2)
    headers[key.downcase] = value.strip if key
  end

  body = ''
  if headers['content-length']
    content_length = headers['content-length'].to_i
    if content_length > MAX_BODY_SIZE
      return { method: method, path: path, headers: headers, body: nil, error: 'Request body too large (max 10MB)' }
    end
    body = client.read(content_length)
  end

  { method: method, path: path, headers: headers, body: body }
end

def send_response(client, status, body)
  begin
    json = JSON.generate(body, max_nesting: 2048)
  rescue JSON::GeneratorError => error
    status = 200
    json = JSON.generate({ success: false, error: { code: 'codec_error', origin: 'native-output', message: error.message } })
  end
  response = "HTTP/1.1 #{status} OK\r\n"
  response += "Content-Type: application/json\r\n"
  response += "Content-Length: #{json.bytesize}\r\n"
  response += "Connection: close\r\n"
  response += "\r\n"
  response += json
  client.print response
end

server = TCPServer.new('0.0.0.0', PORT)
puts "CBOR test container (#{LIBRARY_NAME} #{LIBRARY_VERSION}) listening on port #{PORT}"

loop do
  client = server.accept
  begin
    request = parse_http_request(client)
    next unless request

    if request[:error]
      send_response(client, 413, { success: false, error: request[:error] })
      next
    end

    case [request[:method], request[:path]]
    when ['GET', '/health']
      send_response(client, 200, handle_health)
    when ['POST', '/decode']
      body = JSON.parse(request[:body], max_nesting: 2048) rescue {}
      result = handle_decode(body)
      status = result[:success] == false && !body.key?('hex') ? 400 : 200
      send_response(client, status, result)
    when ['POST', '/encode']
      body = JSON.parse(request[:body], max_nesting: 2048) rescue {}
      result = handle_encode(body)
      status = result[:success] == false && !body.key?('value') ? 400 : 200
      send_response(client, status, result)
    else
      send_response(client, 404, { error: 'Not found' })
    end
  rescue => e
    send_response(client, 500, { success: false, error: e.message })
  ensure
    client.close
  end
end
