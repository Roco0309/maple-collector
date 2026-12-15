(function(root){
 'use strict';
 async function pack(pool){
  const json=JSON.stringify(pool);if(new TextEncoder().encode(json).length<2000000)return pool;
  const stream=new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
  const bytes=new Uint8Array(await new Response(stream).arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
  return {codec:'gzip-base64',version:1,data:btoa(binary)};
 }
 async function unpack(value){
  if(Array.isArray(value))return value;if(!value)return null;
  if(value.codec!=='gzip-base64'||value.version!==1)throw Error('저장된 수집 결과 형식을 확인하지 못했습니다.');
  const bytes=Uint8Array.from(atob(value.data),c=>c.charCodeAt(0));
  const json=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();const pool=JSON.parse(json);
  if(!Array.isArray(pool))throw Error('저장된 수집 결과가 올바르지 않습니다.');return pool;
 }
 root.MapleResultStorage={pack,unpack};if(typeof module!=='undefined')module.exports=root.MapleResultStorage;
})(globalThis);
