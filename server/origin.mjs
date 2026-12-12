// Public origins come from server configuration, never from forwarded client headers.
function httpOrigin(value){
  if(typeof value!=='string'||!value.trim())return null;
  try{const url=new URL(value.trim());return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password?url.origin:null;}catch{return null;}
}
export function publicOrigin(){return httpOrigin(process.env.PUBLIC_URL);}
export function secureSession(req){return !!req.socket.encrypted||!!publicOrigin()?.startsWith('https://');}
export function sameOrigin(req){
  if(!req.headers.origin)return true;
  const origin=httpOrigin(req.headers.origin);if(!origin)return false;
  const allowed=publicOrigin();
  if(allowed)return allowed===origin;
  // Invalid deployment configuration must not fall back to trusting the Host header.
  if(process.env.PUBLIC_URL?.trim())return false;
  return origin===httpOrigin(`${req.socket.encrypted?'https:':'http:'}//${req.headers.host}`);
}
