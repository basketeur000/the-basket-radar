// Verificación exclusivamente en servidor. La fuente de verdad siguen siendo
// las reglas Firestore de apremiumUsers/admin_probe. Nunca cachear un éxito.
const FIREBASE_PROJECT_ID=process.env.FIREBASE_PROJECT_ID||'mercado-euroliga';
export function firestoreRetryAfter(headers){
  const raw=headers?.get?.('retry-after');
  const seconds=raw&&/^\d+$/.test(raw)?Number(raw):raw?(Date.parse(raw)-Date.now())/1000:NaN;
  return Number.isFinite(seconds)&&seconds>0?Math.min(86400,Math.max(60,Math.ceil(seconds))):300;
}
export function firestoreRateLimit(headers){
  return {ok:false,status:429,code:'firestore-rate-limit',retryAfter:firestoreRetryAfter(headers),
    error:'Firestore ha limitado las solicitudes (429). Operación pausada: revisa la cuota en Firebase antes de reintentar.'};
}
export function sendFirestoreFailure(res,auth){
  res.setHeader('Cache-Control','private, no-store');
  if(auth.status===429)res.setHeader('Retry-After',String(auth.retryAfter||300));
  return res.status(auth.status||502).json({error:auth.error,...(auth.code?{code:auth.code}:{}),...(auth.retryAfter?{retryAfter:auth.retryAfter}:{})});
}
export async function verifyAdmin(req){
  const h=req.headers?.authorization||req.headers?.Authorization||'';
  const idToken=String(h).replace(/^Bearer\s+/i,'').trim();
  if(!idToken)return {ok:false,status:401,error:'Falta iniciar sesión como admin'};
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),8000);
  try{
    const r=await fetch('https://firestore.googleapis.com/v1/projects/'+encodeURIComponent(FIREBASE_PROJECT_ID)+'/databases/(default)/documents/apremiumUsers/admin_probe',
      {headers:{Authorization:'Bearer '+idToken},signal:ctrl.signal});
    if(r.status===200||r.status===404)return {ok:true}; // documento de prueba ausente pero lectura autorizada
    if(r.status===401)return {ok:false,status:401,error:'Sesión no válida o caducada: vuelve a iniciar sesión'};
    if(r.status===403)return {ok:false,status:403,error:'Esta cuenta no es de administrador'};
    if(r.status===429)return firestoreRateLimit(r.headers);
    return {ok:false,status:502,error:'No se pudo comprobar la sesión (Firestore respondió '+r.status+')'};
  }catch(e){return {ok:false,status:502,error:'No se pudo comprobar la sesión: '+(e.name==='AbortError'?'tiempo agotado':'error de conexión')};}
  finally{clearTimeout(timer);}
}
