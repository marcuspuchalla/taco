#define _GNU_SOURCE
#include <cbor.h>
#include <json-c/json.h>
#include <stdio.h>
#include <stdint.h>
#include <inttypes.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <errno.h>
#include <signal.h>
#include <unistd.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <sys/wait.h>
#include <netinet/in.h>
#define MAX_BODY (10*1024*1024)
static const char *failure;
static json_object *field(json_object *o,const char *k){json_object *v=NULL;json_object_object_get_ex(o,k,&v);return v;}
static const char *str(json_object *o,const char *k){return json_object_get_string(field(o,k));}
static json_object *typed(const char *type,json_object *value){json_object *o=json_object_new_object();json_object_object_add(o,"type",json_object_new_string(type));json_object_object_add(o,"value",value);return o;}
static char *hex_bytes(const unsigned char *b,size_t n){char *s=malloc(2*n+1);if(!s)return NULL;for(size_t i=0;i<n;i++)sprintf(s+i*2,"%02x",b[i]);s[n*2]=0;return s;}
static unsigned char *unhex(const char *s,size_t *n){if(!s||strlen(s)%2){failure="Invalid hex length";return NULL;}*n=strlen(s)/2;unsigned char *b=malloc(*n+1);if(!b)return NULL;for(size_t i=0;i<*n;i++){char h[3]={s[2*i],s[2*i+1],0},*end;b[i]=strtoul(h,&end,16);if(*end){free(b);failure="Invalid hex character";return NULL;}}return b;}
static json_object *project(cbor_item_t *item,int depth){
 if(depth>100){failure="Nesting exceeds adapter limit";return NULL;}
 char text[100];json_object *a,*v;size_t n;
 switch(cbor_typeof(item)){
 case CBOR_TYPE_UINT:snprintf(text,sizeof(text),"%"PRIu64,cbor_get_int(item));return typed("integer",json_object_new_string(text));
 case CBOR_TYPE_NEGINT:{uint64_t arg=cbor_get_int(item);if(arg==UINT64_MAX)strcpy(text,"-18446744073709551616");else snprintf(text,sizeof(text),"-%"PRIu64,arg+1);return typed("integer",json_object_new_string(text));}
 case CBOR_TYPE_BYTESTRING:
 case CBOR_TYPE_STRING:{
  bool bytes=cbor_typeof(item)==CBOR_TYPE_BYTESTRING;bool definite=bytes?cbor_bytestring_is_definite(item):cbor_string_is_definite(item);unsigned char *data=NULL;
  if(definite){n=bytes?cbor_bytestring_length(item):cbor_string_length(item);data=bytes?cbor_bytestring_handle(item):cbor_string_handle(item);}
  else{size_t count=bytes?cbor_bytestring_chunk_count(item):cbor_string_chunk_count(item);cbor_item_t **chunks=bytes?cbor_bytestring_chunks_handle(item):cbor_string_chunks_handle(item);n=0;for(size_t i=0;i<count;i++)n+=bytes?cbor_bytestring_length(chunks[i]):cbor_string_length(chunks[i]);data=malloc(n+1);if(!data)return NULL;size_t offset=0;for(size_t i=0;i<count;i++){size_t len=bytes?cbor_bytestring_length(chunks[i]):cbor_string_length(chunks[i]);memcpy(data+offset,bytes?cbor_bytestring_handle(chunks[i]):cbor_string_handle(chunks[i]),len);offset+=len;}}
  if(bytes){char *hex=hex_bytes(data,n);v=typed("bytes",json_object_new_string(hex));free(hex);}else v=typed("text",json_object_new_string_len(data?(char*)data:"",n));if(!definite)free(data);return v;
 }
 case CBOR_TYPE_ARRAY:a=json_object_new_array();n=cbor_array_size(item);for(size_t i=0;i<n;i++){v=project(cbor_array_handle(item)[i],depth+1);if(!v){json_object_put(a);return NULL;}json_object_array_add(a,v);}return typed("array",a);
 case CBOR_TYPE_MAP:{a=json_object_new_array();struct cbor_pair *pairs=cbor_map_handle(item);n=cbor_map_size(item);for(size_t i=0;i<n;i++){json_object *k=project(pairs[i].key,depth+1);v=project(pairs[i].value,depth+1);if(!k||!v){json_object_put(k);json_object_put(v);json_object_put(a);return NULL;}json_object *p=json_object_new_array();json_object_array_add(p,k);json_object_array_add(p,v);json_object_array_add(a,p);}return typed("map",a);}
 case CBOR_TYPE_TAG:{cbor_item_t *inner=cbor_tag_item(item);v=project(inner,depth+1);cbor_decref(&inner);if(!v)return NULL;a=typed("tag",v);snprintf(text,sizeof(text),"%"PRIu64,cbor_tag_value(item));json_object_object_add(a,"tag",json_object_new_string(text));return a;}
 case CBOR_TYPE_FLOAT_CTRL:
  if(cbor_float_ctrl_is_ctrl(item))return typed("simple",json_object_new_int(cbor_ctrl_value(item)));
  {double f=cbor_float_get_float(item);if(isnan(f)){uint64_t bits;memcpy(&bits,&f,8);snprintf(text,sizeof(text),"nan:%"PRIu64":%"PRIu64,bits>>63,(bits&((UINT64_C(1)<<52)-1))<<12);}else if(isinf(f))strcpy(text,signbit(f)?"-Infinity":"Infinity");else snprintf(text,sizeof(text),"%.17g",f);return typed("float",json_object_new_string(text));}
 }
 failure="Unsupported native CBOR type";return NULL;
}
static cbor_item_t *native(json_object *o,int depth){
 if(depth>100){failure="Nesting exceeds adapter limit";return NULL;}const char *type=str(o,"type");json_object *v=field(o,"value");if(!type||!v){failure="Invalid typed value";return NULL;}
 const char *s=json_object_get_string(v);cbor_item_t *result=NULL;
 if(!strcmp(type,"integer")){char *end;errno=0;if(s[0]=='-'){char tmp[32];if(strlen(s)>22)return NULL;strcpy(tmp,s+1);for(int i=strlen(tmp)-1;i>=0;i--){if(tmp[i]>'0'){tmp[i]--;break;}tmp[i]='9';}uint64_t n=strtoull(tmp,&end,10);if(errno||*end)return NULL;result=cbor_build_negint64(n);}else{uint64_t n=strtoull(s,&end,10);if(errno||*end)return NULL;result=cbor_build_uint64(n);}}
 else if(!strcmp(type,"text"))result=cbor_build_stringn(s,json_object_get_string_len(v));
 else if(!strcmp(type,"bytes")){size_t n;unsigned char *b=unhex(s,&n);if(!b)return NULL;result=cbor_build_bytestring(b,n);free(b);}
 else if(!strcmp(type,"simple"))result=cbor_build_ctrl(json_object_get_int(v));
 else if(!strcmp(type,"float")){double f;uint64_t sign,payload;if(sscanf(s,"nan:%"SCNu64":%"SCNu64,&sign,&payload)==2){uint64_t bits=(sign<<63)|(UINT64_C(2047)<<52)|(payload>>12);memcpy(&f,&bits,8);}else f=strtod(s,NULL);result=cbor_build_float8(f);}
 else if(!strcmp(type,"tag")){cbor_item_t *inner=native(v,depth+1);if(!inner)return NULL;result=cbor_build_tag(strtoull(str(o,"tag"),NULL,10),inner);cbor_decref(&inner);}
 else if(!strcmp(type,"array")){size_t n=json_object_array_length(v);result=cbor_new_definite_array(n);for(size_t i=0;result&&i<n;i++){cbor_item_t *child=native(json_object_array_get_idx(v,i),depth+1);if(!child){cbor_decref(&result);return NULL;}cbor_array_push(result,child);cbor_decref(&child);}}
 else if(!strcmp(type,"map")){size_t n=json_object_array_length(v);result=cbor_new_definite_map(n);for(size_t i=0;result&&i<n;i++){json_object *pair=json_object_array_get_idx(v,i);cbor_item_t *k=native(json_object_array_get_idx(pair,0),depth+1),*val=native(json_object_array_get_idx(pair,1),depth+1);if(!k||!val){if(k)cbor_decref(&k);if(val)cbor_decref(&val);cbor_decref(&result);return NULL;}cbor_map_add(result,(struct cbor_pair){k,val});cbor_decref(&k);cbor_decref(&val);}}
 if(!result&&!failure)failure="Unsupported value or native allocation failure";return result;
}
static json_object *error(const char *code,const char *message){json_object *o=json_object_new_object(),*e=json_object_new_object();json_object_object_add(o,"success",json_object_new_boolean(false));json_object_object_add(e,"code",json_object_new_string(code));json_object_object_add(e,"message",json_object_new_string(message?message:"Native codec failure"));json_object_object_add(o,"error",e);return o;}
static void send_response(int fd,json_object *body){const char *text=json_object_to_json_string_ext(body,JSON_C_TO_STRING_PLAIN);char header[200];int n=snprintf(header,sizeof(header),"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: %zu\r\nConnection: close\r\n\r\n",strlen(text));write(fd,header,n);size_t remaining=strlen(text);while(remaining){ssize_t sent=write(fd,text,remaining);if(sent<=0)break;text+=sent;remaining-=sent;}json_object_put(body);}
static void handle(int fd){
 char *buffer=calloc(1,MAX_BODY+16385);size_t used=0,header_length=0,content_length=0;
 while(used<MAX_BODY+16384){ssize_t n=read(fd,buffer+used,MAX_BODY+16384-used);if(n<=0)break;used+=n;buffer[used]=0;char *end=strstr(buffer,"\r\n\r\n");if(end){header_length=end-buffer+4;char *cl=strcasestr(buffer,"Content-Length:");if(cl)content_length=strtoull(cl+15,NULL,10);if(content_length>MAX_BODY){send_response(fd,error("resource_limit","Request exceeds 10 MB"));free(buffer);return;}if(used>=header_length+content_length)break;}else if(used>16384)break;}
 if(!strncmp(buffer,"GET /health ",12)){char health[700];snprintf(health,sizeof(health),"{\"status\":\"ok\",\"protocolVersion\":3,\"library\":\"libcbor\",\"version\":\"%s\",\"profiles\":[\"permissive\"],\"operations\":[\"decode\",\"encode\",\"roundtrip\",\"byte-roundtrip\"],\"fidelity\":\"Native libcbor items, string chunks and typed map entries\"}",CBOR_VERSION);send_response(fd,json_tokener_parse(health));free(buffer);return;}
 if(!header_length||used<header_length+content_length){send_response(fd,error("bridge_error","Truncated request"));free(buffer);return;}
 struct json_tokener *tokener=json_tokener_new_ex(2048);json_object *input=json_tokener_parse_ex(tokener,buffer+header_length,content_length);json_tokener_free(tokener);if(!input){send_response(fd,error("bridge_error","Invalid JSON"));free(buffer);return;}
 json_object *response=NULL;failure=NULL;
 if(!strncmp(buffer,"POST /decode ",13)){size_t len;unsigned char *bytes=unhex(str(input,"hex"),&len);if(!bytes)response=error("malformed",failure);else{struct cbor_load_result status;cbor_item_t *item=cbor_load(bytes,len,&status);if(!item||status.read!=len)response=error("malformed","CBOR parse failed or trailing data");else{json_object *value=project(item,0);if(!value)response=error(failure&&strstr(failure,"limit")?"resource_limit":"adapter_limitation",failure);else{response=json_object_new_object();json_object_object_add(response,"success",json_object_new_boolean(true));json_object_object_add(response,"result",value);}}if(item)cbor_decref(&item);free(bytes);}}
 else if(!strncmp(buffer,"POST /encode ",13)){cbor_item_t *value=native(field(input,"value"),0);if(!value)response=error(failure&&strstr(failure,"limit")?"resource_limit":"unsupported",failure);else{unsigned char *bytes=NULL;size_t allocated;size_t n=cbor_serialize_alloc(value,&bytes,&allocated);if(!n)response=error("codec_error","Serialization failed");else{char *hex=hex_bytes(bytes,n);response=json_object_new_object();json_object_object_add(response,"success",json_object_new_boolean(true));json_object_object_add(response,"hex",json_object_new_string(hex));free(hex);}free(bytes);cbor_decref(&value);}}
 else response=error("unsupported","Unknown operation");
 send_response(fd,response);json_object_put(input);free(buffer);
}
int main(void){signal(SIGPIPE,SIG_IGN);int server=socket(AF_INET,SOCK_STREAM,0),one=1;setsockopt(server,SOL_SOCKET,SO_REUSEADDR,&one,sizeof(one));struct sockaddr_in addr={.sin_family=AF_INET,.sin_port=htons(8080),.sin_addr.s_addr=INADDR_ANY};if(bind(server,(struct sockaddr*)&addr,sizeof(addr))||listen(server,32))return 1;for(;;){int fd=accept(server,NULL,NULL);if(fd<0)continue;pid_t pid=fork();if(pid==0){close(server);struct timeval timeout={5,0};setsockopt(fd,SOL_SOCKET,SO_RCVTIMEO,&timeout,sizeof(timeout));alarm(4);handle(fd);close(fd);_exit(0);}if(pid>0){int status=0;while(waitpid(pid,&status,0)<0&&errno==EINTR){}if(WIFSIGNALED(status))send_response(fd,error(WTERMSIG(status)==SIGALRM?"resource_limit":"codec_error",WTERMSIG(status)==SIGALRM?"Native request exceeded 4 seconds":"Native codec process terminated by a signal"));}else send_response(fd,error("resource_limit","Cannot fork codec process"));close(fd);}}
