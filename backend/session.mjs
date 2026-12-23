import {createHash,randomBytes} from 'node:crypto';
export const COOKIE_NAME='__Host-timestamp_session';
export const SESSION_MS=86400000;
export const digest=t=>createHash('sha256').update(t).digest('hex');
const options={httpOnly:true,secure:true,sameSite:'strict',path:'/'};
export const setSessionCookie=(res,token)=>res.cookie(COOKIE_NAME,token,{...options,maxAge:SESSION_MS});
export const clearSessionCookie=res=>res.clearCookie(COOKIE_NAME,options);
export const newSession=()=>randomBytes(32).toString('hex');
export function sessionCredential(req){
 const bearer=req.headers.authorization;
 if(bearer!==undefined)return {token:bearer.match(/^Bearer ([a-f0-9]{64})$/)?.[1],cookie:false};
 const cookie=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE_NAME+'='));
 const token=cookie?.slice(COOKIE_NAME.length+1);
 return {token:typeof token==='string'&&/^[a-f0-9]{64}$/.test(token)?token:null,cookie:true};
}
export function requireSession(db){
 return async(req,res,next)=>{
  const {token,cookie}=sessionCredential(req);
  if(!token)return res.status(401).json({error:'Sign in required'});
  // Browser cookie mutations must be JSON requests. This prevents cross-origin
  // form submissions; SameSite=Strict and browser fetch metadata add protection.
  if(cookie&&!['GET','HEAD','OPTIONS'].includes(req.method)){
   if(['cross-site','same-site'].includes(req.get('Sec-Fetch-Site'))||!/^application\/json(?:\s*;|\s*$)/i.test(req.get('Content-Type')||''))return res.status(403).json({error:'Invalid request origin or content type'});
  }
  const s=await db.collection('sessions').findOne({_id:digest(token),expires:{$gt:new Date()}});
  if(!s){if(cookie)clearSessionCookie(res);return res.status(401).json({error:'Session expired'});}
  req.uid=s.user;req.session=s._id;next();
 };
}

