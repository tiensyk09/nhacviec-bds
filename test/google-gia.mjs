// Google giả: lưu trạng thái, bắt chước 404/409
import http from 'http';
const st={sheets:{},cals:{},calls:[],mode:'ok',n:0,scope:null};
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
http.createServer(async(q,r)=>{let b='';for await(const c of q)b+=c;const u=q.url;
 const out=(c,o)=>{r.writeHead(c,{'content-type':'application/json'});r.end(o===undefined?'':JSON.stringify(o))};
 if(u=='/_st')return out(200,st); if(u.startsWith('/_mode/')){st.mode=u.slice(7);return out(200,{})}
 if(u=='/_drop'){st.sheets={};st.cals={};return out(200,{})} if(u=='/_clr'){st.calls=[];return out(200,{})}
 st.calls.push(q.method+' '+u);
 if(u.includes('/token')){const p=new URLSearchParams(b);
  if(st.mode=='revoked'&&p.get('grant_type')=='refresh_token')return out(400,{error:'invalid_grant'});
  if(p.get('grant_type')=='authorization_code'&&!p.get('code_verifier'))return out(400,{error:'nopkce'});
  const who=p.get('code')||'x';return out(200,{access_token:'at',refresh_token:'rt-'+who,scope:'openid email https://www.googleapis.com/auth/drive.file'+(st.mode=='nocal'?'':' https://www.googleapis.com/auth/calendar.app.created'),id_token:'h.'+b64({aud:'gid',sub:who,email:who+'@gmail.com',name:'Môi giới '+who})+'.s'})}
 if(u.includes('/revoke'))return out(200,{});
 const J=b?JSON.parse(b):null;let m;
 if(u.includes('sheets.googleapis.com')){ if(m=u.match(/spreadsheets\/(\w+):batchUpdate/)){const s=st.sheets[m[1]];if(!s)return out(404,{error:{message:'nf'}});s.last=J;return out(200,{})}
  const id='sh'+(++st.n);st.sheets[id]={create:J};return out(200,{spreadsheetId:id})}
 if(m=u.match(/calendars\/([^/]+)\/events(?:\/(\w+))?/)){const c=st.cals[m[1]];if(!c)return out(404,{error:{message:'nocal'}});const id=m[2]||J.id;
  if(!/^[a-v0-9]{5,}$/.test(id))return out(400,{error:{message:'bad id '+id}});
  if(q.method=='POST'){if(c[id])return out(409,{error:{message:'dup'}});c[id]=J;return out(200,J)}
  if(!c[id])return out(404,{error:{message:'nf'}});
  if(q.method=='PUT'){c[id]={...J};return out(200,J)} if(c[id].status=='cancelled')return out(410,{error:{message:'gone'}});c[id].status='cancelled';r.writeHead(204);return r.end()}
 if(u.endsWith('/calendars')){const id='cal'+(++st.n);st.cals[id]={};return out(200,{id})}
 out(500,{error:{message:'?'+u}})}).listen(9911);
