import { neon } from '@neondatabase/serverless';
import worker from '../src/index.mjs';
function adapter(sql){
 function statement(query,args=[]){
  let i=0; const q=query.replace(/\?/g,()=>`$${++i}`);
  const exec=()=>sql.query(q,args,{fullResults:true});
  return {bind(...v){return statement(query,v)},exec,async first(){return (await exec()).rows[0]??null},async all(){return {results:(await exec()).rows}},async run(){return {meta:{changes:(await exec()).rowCount}}}};
 }
 return {prepare:statement,batch:statements=>sql.transaction(statements.map(s=>s.exec()))};
}
export default {async fetch(request){
 try{
  const url=new URL(request.url);
  const captured=url.searchParams.get('hubpath');
  if(captured!==null){url.pathname='/api/'+captured;url.searchParams.delete('hubpath');}
  const r=new Request(url,request);
  if(url.pathname==='/api/health')return Response.json({ok:true,service:'AmyClient Hub',version:1});
  if(!process.env.DATABASE_URL)return Response.json({error:'DATABASE_URL nie jest ustawione'},{status:503});
  return await worker.fetch(r,{DB:adapter(neon(process.env.DATABASE_URL)),OWNER_UUID:process.env.OWNER_UUID});
 }catch(e){console.error('Hub request failed:',e?.name);return Response.json({error:'Błąd serwera'},{status:500});}
}};
