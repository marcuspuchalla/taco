#!/usr/bin/env perl
# CBOR Test Container - Perl with CBOR::XS

use strict;
use warnings;
no warnings 'numeric';  # Suppress numeric warnings for binary data
use IO::Socket::INET;
use JSON::XS;
use CBOR::XS;
use Time::HiRes qw(gettimeofday tv_interval);
use POSIX qw(INFINITY);
use Encode qw(decode_utf8);
use B ();
use Scalar::Util qw(refaddr);
use Math::BigInt;
use Types::Serialiser;

my $PORT = 8080;
my $LIBRARY_NAME = 'CBOR::XS';
my $LIBRARY_VERSION = '1.87';
my $MAX_BODY_SIZE = 10 * 1024 * 1024;  # 10MB limit

sub typed { return {type=>$_[0],value=>$_[1]}; }
sub to_json_safe {
    my ($value)=@_;
    return typed('simple',22) unless defined $value;
    my $ref=ref($value);
    return typed('simple',23) if $ref && refaddr($value)==refaddr(Types::Serialiser::error);
    if ($ref eq 'JSON::XS::Boolean' || $ref eq 'Types::Serialiser::Boolean') { return typed('simple',$value?21:20); }
    if (!$ref) {
        my $flags=B::svref_2object(\$value)->FLAGS;
        if ($flags & B::SVf_IOK()) { return typed('integer',"$value"); }
        if ($flags & B::SVf_NOK()) {
            my $text="$value";
            if ($value != $value) { my $bits=Math::BigInt->from_hex('0x'.unpack('H*',pack('d>',$value)));my $sign=$bits->copy->brsft(63);my $payload=$bits->copy->band(Math::BigInt->new(2)->bpow(52)->bdec)->blsft(12);$text="nan:$sign:$payload"; }
            elsif ($value == POSIX::INFINITY) {$text='Infinity';}
            elsif ($value == -POSIX::INFINITY) {$text='-Infinity';}
            elsif ($value == 0 && (unpack('H*',pack('d>',$value)) =~ /^8/)) {$text='-0';}
            return typed('float',$text);
        }
        return utf8::is_utf8($value) ? typed('text',$value) : typed('bytes',unpack('H*',$value));
    }
    if ($ref eq 'ARRAY') {return typed('array',[map {to_json_safe($_)} @$value]);}
    if ($ref eq 'HASH') {
        # CBOR::XS stringifies map keys; report this model limitation explicitly.
        die "adapter_limitation: CBOR::XS native hash has lost original map key types";
    }
    if ($ref eq 'CBOR::XS::Tagged') { return {type=>'tag',tag=>"$value->[0]",value=>to_json_safe($value->[1])}; }
    die "adapter_limitation: unsupported native value $ref";
}
sub from_json_safe {
    my ($item)=@_;my $type=$item->{type};my $value=$item->{value};
    return CBOR::XS::as_int(0+$value) if $type eq 'integer';
    return CBOR::XS::as_text($value) if $type eq 'text';
    return CBOR::XS::as_bytes(pack('H*',$value)) if $type eq 'bytes';
    if($type eq 'float') {
        my $number;
        if($value =~ /^nan:([01]):(\d+)$/) {my $bits=Math::BigInt->new($1)->blsft(63)->bior(Math::BigInt->new(2047)->blsft(52))->bior(Math::BigInt->new($2)->brsft(12));my $hex=$bits->as_hex;$hex=~s/^0x//;$number=unpack('d>',pack('H*',('0'x(16-length($hex))).$hex));}
        elsif($value eq 'NaN') {$number=POSIX::nan('');}
        elsif($value eq 'Infinity') {$number=POSIX::INFINITY;}
        elsif($value eq '-Infinity') {$number=-POSIX::INFINITY;}
        else {$number=0.0+$value;}
        return CBOR::XS::as_float64($number);
    }
    return [map {from_json_safe($_)} @$value] if $type eq 'array';
    if($type eq 'map') {my @pairs;for my $pair(@$value){push @pairs,from_json_safe($pair->[0]),from_json_safe($pair->[1]);}return CBOR::XS::as_map(\@pairs);}
    return CBOR::XS::tag(0+$item->{tag},from_json_safe($value)) if $type eq 'tag';
    if($type eq 'simple') {return Types::Serialiser::false if $value==20;return Types::Serialiser::true if $value==21;return undef if $value==22;return Types::Serialiser::error if $value==23;}
    die "unsupported: protocol type/simple value";
}

sub handle_health {
    return {
        status => 'ok',
        library => $LIBRARY_NAME,
        version => $CBOR::XS::VERSION,
        protocolVersion => 3, runtime => "$^V", profiles => ['permissive'], operations => ['decode','encode','roundtrip','byte-roundtrip'], fidelity => 'Native scalar flags; map decoding cannot preserve key types',
        language => 'perl'
    };
}

sub handle_decode {
    my ($body) = @_;

    unless (exists $body->{hex}) {
        return { success => JSON::XS::false, error => 'Missing "hex" field' };
    }

    my $hex = $body->{hex};
    my $start = [gettimeofday];
    my $result;
    my $origin = "codec";

    eval {
        my $bytes = pack('H*', $hex);
        my $cbor = CBOR::XS->new->filter(sub {})->forbid_objects->max_depth(100)->max_size(10*1024*1024);
        my $decoded = $cbor->decode($bytes);
        my $duration = tv_interval($start) * 1000;

        $origin = "conversion";
        $result = {
            success => JSON::XS::true,
            result => to_json_safe($decoded),
            duration_ms => $duration
        };
    };
    if ($@) {
        my $error = $@;
        $error =~ s/\s+at\s+\S+\s+line\s+\d+.*//s;
        return { success => JSON::XS::false, error => {code => ($origin eq 'conversion' || $error =~ /adapter_limitation/ ? 'adapter_limitation' : $error =~ /Can't locate|Undefined subroutine|Can't use/i ? 'codec_error' : $error =~ /unsupported/i ? 'unsupported' : $error =~ /depth|size|memory/i ? 'resource_limit' : 'invalid'), message => "$error"} };
    }
    return $result;
}

sub handle_encode {
    my ($body) = @_;

    unless (exists $body->{value}) {
        return { success => JSON::XS::false, error => 'Missing "value" field' };
    }

    my $start = [gettimeofday];
    my $result;
    my $origin = "conversion";

    eval {
        my $value = from_json_safe($body->{value});
        my $cbor = CBOR::XS->new->filter(sub {})->forbid_objects->max_depth(100)->max_size(10*1024*1024);
        $origin = "codec";
        my $encoded = $cbor->encode($value);
        my $duration = tv_interval($start) * 1000;

        $result = {
            success => JSON::XS::true,
            hex => unpack('H*', $encoded),
            duration_ms => $duration
        };
    };
    if ($@) {
        my $error = $@;
        $error =~ s/\s+at\s+\S+\s+line\s+\d+.*//s;
        return { success => JSON::XS::false, error => {code => ($origin eq 'conversion' ? 'adapter_limitation' : $error =~ /depth|size|memory/i ? 'resource_limit' : 'codec_error'), message => "$error"} };
    }
    return $result;
}

sub parse_request {
    my ($client) = @_;

    my $request_line = <$client>;
    return undef unless $request_line;

    my ($method, $path) = split(' ', $request_line);

    my %headers;
    while (my $line = <$client>) {
        last if $line eq "\r\n";
        if ($line =~ /^([^:]+):\s*(.+)\r\n/) {
            $headers{lc($1)} = $2;
        }
    }

    my $body = '';
    if (my $len = $headers{'content-length'}) {
        if ($len > $MAX_BODY_SIZE) {
            return { method => $method, path => $path, body => '', error => 'Request body too large (max 10MB)' };
        }
        while(length($body)<$len) { my $part='';my $count=read($client,$part,$len-length($body));last unless $count;$body.=$part; }
    }

    return { method => $method, path => $path, body => $body };
}

sub send_response {
    my ($client, $status, $data) = @_;

    my $json;
    eval {
        $json = encode_json($data);
    };
    if ($@) {
        $json = '{"success":false,"error":"JSON encoding error"}';
    }

    my $response = "HTTP/1.1 $status OK\r\n";
    $response .= "Content-Type: application/json\r\n";
    $response .= "Content-Length: " . length($json) . "\r\n";
    $response .= "Connection: close\r\n";
    $response .= "\r\n";
    $response .= $json;

    print $client $response;
}

# Main server loop
my $server = IO::Socket::INET->new(
    LocalAddr => '0.0.0.0',
    LocalPort => $PORT,
    Listen => 10,
    Reuse => 1,
    Proto => 'tcp'
) or die "Cannot create socket: $!\n";

print "CBOR test container ($LIBRARY_NAME $LIBRARY_VERSION) listening on port $PORT\n";

while (my $client = $server->accept()) {
    my $request = parse_request($client);
    next unless $request;

    my $result;
    my $status = 200;

    if ($request->{error}) {
        $result = { success => JSON::XS::false, error => $request->{error} };
        $status = 413;
        send_response($client, $status, $result);
        close($client);
        next;
    }

    if ($request->{method} eq 'GET' && $request->{path} eq '/health') {
        $result = handle_health();
    }
    elsif ($request->{method} eq 'POST' && $request->{path} eq '/decode') {
        my $body = eval { decode_json($request->{body}) } || {};
        $result = handle_decode($body);
        $status = 400 if !$result->{success} && !exists $body->{hex};
    }
    elsif ($request->{method} eq 'POST' && $request->{path} eq '/encode') {
        my $body = eval { decode_json($request->{body}) } || {};
        $result = handle_encode($body);
        $status = 400 if !$result->{success} && !exists $body->{value};
    }
    else {
        $result = { error => 'Not found' };
        $status = 404;
    }

    send_response($client, $status, $result);
    close($client);
}
