import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.117.1';
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
Deno.serve(async(req)=>{
const origin='https://mrmahmd.github.io';
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'content-type, apikey','Cache-Control':'no-store','Vary':'Origin'};
const json=(status:number,body:object={})=>Response.json(body,{status,headers});
if(req.headers.get('origin') && req.headers.get('origin')!==origin) return json(403);
if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
if(req.method!=='POST')return json(405);
let iqama:unknown;try{({iqama}=await req.json());}catch{return json(400);}
if(typeof iqama!=='string'||!/^[0-9]{10}$/.test(iqama))return json(400);
const client=req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()||'unknown';
const {data,error}=await db.rpc('parent_report_lookup',{p_iqama:iqama,p_client:client});
if(error||!data)return json(503);
if([400,404,429,503].includes(data.status))return json(data.status);
if(data.status!==200)return json(503);
// The halaqa teacher (name, class, WhatsApp) comes only with a valid, linked iqama number.
const t=data.teacher;
const teacher=t&&typeof t.name==='string'&&/^9665[0-9]{8}$/.test(t.whatsapp)?{name:t.name,class:t.class??null,whatsapp:t.whatsapp}:null;
return json(200,{name:data.name,months:data.months,teacher});});
