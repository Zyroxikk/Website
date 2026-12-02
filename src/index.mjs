const rnd=(n=32)=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,'0')).join('');
const hash=async(s)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
const now=()=>Math.floor(Date.now()/1000);
const uuid=s=>String(s||'').replaceAll('-','').toLowerCase();
const validId=s=>/^[a-f0-9]{32}$/.test(s);
const validName=s=>typeof s==='string'&&/^[A-Za-z0-9_]{3,16}$/.test(s);
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const json=(o,status=200)=>Response.json(o,{status,headers});
class Err extends Error{constructor(status,message){super(message);this.status=status;}}
const fail=(s,m)=>{throw new Err(s,m)};
async function body(r){if(Number(r.headers.get('Content-Length'))>400000)fail(413,'Za duży plik');const raw=await r.text();if(raw.length>400000)fail(413,'Za duży plik');try{const b=JSON.parse(raw);if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'Nieprawidłowy JSON');return b}catch{fail(400,'Nieprawidłowy JSON')}}
async function session(db,id){const token=rnd();await db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await hash(token),id,now()+86400).run();return token;}
async function auth(r,db){const token=(r.headers.get('Authorization')||'').match(/^Bearer ([a-f0-9]{64})$/)?.[1];if(!token)fail(401,'Zaloguj się');const u=await db.prepare('SELECT users.id,users.name FROM sessions JOIN users ON users.id=sessions.user_id WHERE hash=? AND expires>?').bind(await hash(token),now()).first();if(!u)fail(401,'Sesja wygasła');return u;}
const own=(u,env)=>validId(uuid(env.OWNER_UUID))&&u.id===uuid(env.OWNER_UUID);
const pair=(a,b)=>[a,b].sort();
const cosmeticJson = ({id, name, type}) => ({id, name, type, textureUrl: `/api/textures/${id}`});
const profilePrivacy = async (db, id) => {
 const row = await db.prepare('SELECT share_online, show_badge FROM client_presence WHERE user_id=?').bind(id).first();
 return { shareOnline: row?.share_online === true, showBadge: row?.show_badge !== false };
};
const priceOk=v=>Number.isInteger(v)&&v>=0&&v<=1000000;
const ownerOnly=(u,env)=>{if(!own(u,env))fail(403,'Tylko właściciel')};
const listCosmetics=rows=>rows.map(c=>({...c,textureUrl:`/api/textures/${c.id}`}));
async function clean(db){await db.batch(['sessions','challenges','pairs'].map(t=>db.prepare(`DELETE FROM ${t} WHERE expires<=?`).bind(now())));}
export default {async fetch(r,env){const url=new URL(r.url),p=url.pathname,m=r.method,db=env.DB;try{
if(!p.startsWith('/api/'))return json({error:'Nie znaleziono endpointu'},404);
if(m==='GET'&&p==='/api/health')return json({ok:true,service:'AmyClient Hub',version:2,databaseReady:false},503);
if(m==='POST'&&p==='/api/auth/challenge'){const b=await body(r);if(!validName(b.name))fail(400,'Nieprawidłowy nick');await clean(db);const id=rnd(20);await db.prepare('INSERT INTO challenges VALUES(?,?,?)').bind(id,b.name,now()+120).run();return json({serverId:id,expiresIn:120});}
if(m==='POST'&&p==='/api/auth/verify'){const b=await body(r);if(!/^[a-f0-9]{40}$/.test(b.serverId||''))fail(400,'Nieprawidłowy kod');const c=await db.prepare('SELECT * FROM challenges WHERE id=? AND expires>?').bind(b.serverId,now()).first();if(!c)fail(401,'Kod wygasł');const q=new URL('https://sessionserver.mojang.com/session/minecraft/hasJoined');q.searchParams.set('username',c.name);q.searchParams.set('serverId',c.id);const res=await fetch(q,{redirect:'error',signal:AbortSignal.timeout(6500)});if(!res.ok||res.status!==200)fail(401,'Nie potwierdzono sesji Minecraft');const profile=await res.json();const id=uuid(profile.id);if(!validId(id)||!validName(profile.name)||profile.name.toLowerCase()!==c.name.toLowerCase())fail(401,'Nieprawidłowy profil');const used=await db.prepare('DELETE FROM challenges WHERE id=? AND expires>?').bind(c.id,now()).run();if(used.meta.changes!==1)fail(401,'Kod został wykorzystany');await db.batch([db.prepare("UPDATE users SET name='~'||id WHERE lower(name)=lower(?) AND id<>?").bind(profile.name,id),db.prepare('INSERT INTO users VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name').bind(id,profile.name,now())]);return json({token:await session(db,id),profile:{id,name:profile.name}});}
if(m==='POST'&&p==='/api/auth/redeem'){const b=await body(r);if(!/^[a-f0-9]{32}$/.test(b.code||''))fail(400,'Nieprawidłowy kod');const h=await hash(b.code);const row=await db.prepare('DELETE FROM pairs WHERE hash=? AND expires>? RETURNING user_id').bind(h,now()).first();if(!row)fail(401,'Kod wygasł lub został wykorzystany');return json({token:await session(db,row.user_id)});}
if(m==='GET'&&p==='/api/cosmetics'){const rows=await db.prepare('SELECT id,name,type,price FROM cosmetics ORDER BY created DESC LIMIT 200').all();return json({cosmetics:rows.results.map(c=>({...c,textureUrl:`/api/textures/${c.id}`}))});}
if(m==='GET'&&p.startsWith('/api/textures/')){const c=await db.prepare('SELECT texture FROM cosmetics WHERE id=?').bind(p.split('/').pop()).first();if(!c)fail(404,'Brak tekstury');return new Response(Uint8Array.from(atob(c.texture),x=>x.charCodeAt(0)),{headers:{...headers,'Content-Type':'image/png','Cache-Control':'public,max-age=300'}});}
if(m==='GET'&&p.startsWith('/api/players/')&&p.endsWith('/cosmetics')){const id=uuid(p.split('/')[3]);if(!validId(id))fail(400,'Nieprawidłowy UUID');const a=await db.prepare('SELECT c.id,c.name,c.type FROM equipped e JOIN cosmetics c ON c.id=e.cosmetic_id WHERE e.user_id=?').bind(id).all();return json({cosmetics:a.results.map(c=>({...c,textureUrl:`/api/textures/${c.id}`}))});}
if (m === 'POST' && p === '/api/client/players') {
 const input = (await body(r)).uuids;
 if (!Array.isArray(input) || input.length < 1 || input.length > 48 || !input.every(id => typeof id === 'string' && validId(id))) {
  fail(400, 'Podaj od 1 do 48 identyfikatorów UUID.');
 }
 const rows = await db.prepare(`
  SELECT u.id AS player, COALESCE(p.show_badge, TRUE) AS badge, c.id, c.name, c.type
  FROM users u LEFT JOIN client_presence p ON p.user_id=u.id
  LEFT JOIN equipped e ON e.user_id=u.id LEFT JOIN cosmetics c ON c.id=e.cosmetic_id
  WHERE u.id = ANY(?::text[])
 `).bind([...new Set(input)]).all();
 const players = {};
 for (const row of rows.results) {
  const player = players[row.player] ??= { badge: row.badge, owner: row.badge && own({id: row.player}, env), cosmetics: [] };
  if (row.id) player.cosmetics.push(cosmeticJson(row));
 }
 return json({ players });
}
const u=await auth(r,db);
if(m==='GET'&&p==='/api/me')return json({...u,owner:own(u,env),privacy:await profilePrivacy(db,u.id)});
if (m === 'GET' && p === '/api/wallet') {
 const w = await db.prepare('SELECT balance FROM wallets WHERE user_id=?').bind(u.id).first();
 const h = await db.prepare('SELECT delta,reason,created FROM coin_history WHERE user_id=? ORDER BY id DESC LIMIT 30').bind(u.id).all();
 const day = Math.floor(now()/86400);
 const reward = await db.prepare('SELECT day FROM daily_rewards WHERE user_id=?').bind(u.id).first();
 return json({ balance:Number(w?.balance ?? 0),
  history:h.results.map(row => ({...row, delta:Number(row.delta), created:Number(row.created)})),
  canClaim: Number(reward?.day ?? -1) < day,
  nextClaimUtc: new Date((day+1)*86400000).toISOString() });
}
if (m === 'POST' && p === '/api/wallet/daily') {
 const row = await db.prepare('SELECT amy_claim_daily(?,?) AS result').bind(u.id,now()).first();
 if (row.result !== 'ok') fail(409, row.result === 'limit' ? 'Limit portfela' : 'Nagroda została już odebrana.');
 return json({ok:true});
}
if(m==='GET'&&p==='/api/inventory'){const a=await db.prepare('SELECT c.id,c.name,c.type,c.price FROM inventory i JOIN cosmetics c ON i.cosmetic_id=c.id WHERE i.user_id=? ORDER BY i.acquired DESC').bind(u.id).all();return json({cosmetics:listCosmetics(a.results)});}
if(m==='POST'&&p==='/api/shop/buy'){const b=await body(r);if(!validId(b.id)||!priceOk(b.price))fail(400,'Nieprawidłowy kosmetyk lub cena');const x=await db.prepare('SELECT amy_buy(?,?,?,?) AS result').bind(u.id,b.id,now(),b.price).first();if(x.result==='price_changed')fail(409,'Cena się zmieniła. Odśwież sklep.');if(x.result==='missing')fail(404,'Nie znaleziono kosmetyku');if(x.result==='funds')fail(409,'Za mało AmyCoins');if(!['ok','owned'].includes(x.result))fail(409,'Nie udało się dokonać zakupu');return json({ok:true,alreadyOwned:x.result==='owned'});}
if(m==='POST'&&p==='/api/gifts/redeem'){const b=await body(r);const code=String(b.code||'').trim().toLowerCase();if(!/^[a-f0-9]{32}$/.test(code))fail(400,'Nieprawidłowy kod');const x=await db.prepare('SELECT amy_redeem(?,?,?) AS result').bind(u.id,await hash(code),now()).first();if(x.result!=='ok')fail(409,x.result==='limit'?'Limit portfela':'Kod nie istnieje, wygasł lub został użyty');return json({ok:true});}
if(m==='POST'&&p==='/api/admin/coins'){ownerOnly(u,env);const b=await body(r);if(!validName(b.name)||!priceOk(b.coins)||b.coins===0)fail(400,'Podaj nick i liczbę monet od 1 do 1000000');const t=await db.prepare('SELECT id FROM users WHERE lower(name)=lower(?)').bind(b.name).first();if(!t)fail(404,'Nie znaleziono gracza');const x=await db.prepare('SELECT amy_grant(?,?,?) AS result').bind(t.id,b.coins,now()).first();if(x.result!=='ok')fail(409,'Limit portfela');return json({ok:true});}
if(m==='POST'&&p==='/api/admin/gifts'){ownerOnly(u,env);const b=await body(r);const item=b.cosmeticId||null;if(!priceOk(b.coins)||(!b.coins&&!item)||!Number.isInteger(b.days)||b.days<1||b.days>30)fail(400,'Wybierz nagrodę i ważność od 1 do 30 dni');if(item&&(!validId(item)||!await db.prepare('SELECT id FROM cosmetics WHERE id=?').bind(item).first()))fail(404,'Nie znaleziono kosmetyku');const code=rnd(16);await db.prepare('INSERT INTO gift_codes(hash,coins,cosmetic_id,expires) VALUES(?,?,?,?)').bind(await hash(code),b.coins,item,now()+b.days*86400).run();return json({code},201);}
if(m==='PATCH'&&p.startsWith('/api/cosmetics/')){ownerOnly(u,env);const b=await body(r);if(!priceOk(b.price))fail(400,'Nieprawidłowa cena');const x=await db.prepare('UPDATE cosmetics SET price=? WHERE id=?').bind(b.price,p.split('/').pop()).run();if(!x.meta.changes)fail(404,'Nie znaleziono kosmetyku');return json({ok:true});}
if(m==='GET'&&p==='/api/admin/stats'){ownerOnly(u,env);const x=await db.prepare('SELECT (SELECT count(*) FROM users) AS players,(SELECT count(*) FROM cosmetics) AS cosmetics,(SELECT count(*) FROM inventory) AS claims').first();return json(x);}
if (m === 'GET' && p === '/api/client/world-invites') {
 const rows = await db.prepare(`
  SELECT w.sender AS id,u.name,w.address FROM world_invites w JOIN users u ON w.sender=u.id
  JOIN friends f ON f.a=LEAST(w.sender,w.recipient) AND f.b=GREATEST(w.sender,w.recipient)
  WHERE w.recipient=? AND w.expires>? AND f.status='accepted'
   AND NOT EXISTS (SELECT 1 FROM blocks b WHERE
    (b.user_id=w.sender AND b.blocked_id=w.recipient) OR (b.user_id=w.recipient AND b.blocked_id=w.sender))
  LIMIT 100
 `).bind(u.id,now()).all();
 return json({ invites:rows.results });
}
if (m === 'POST' && p === '/api/client/world-invites') {
 const { id,address } = await body(r);
 if (!validId(id) || id === u.id || typeof address !== 'string' || address.length > 259) fail(400,'Nieprawidłowe zaproszenie.');
 const match = address.toLowerCase().match(/^((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})(?::([0-9]{1,5}))?$/);
 if (!match || /\.(localhost|local|internal|test|invalid|example|onion|lan|home|corp)$/.test(match[1])
    || (match[2] && (Number(match[2]) < 1 || Number(match[2]) > 65535))) {
  fail(400,'Podaj publiczną nazwę domenową serwera Minecraft i opcjonalny port.');
 }
 const [a,z] = pair(u.id,id);
 const result = await db.prepare(`
  INSERT INTO world_invites(sender,recipient,address,expires) SELECT ?,?,?,?
  WHERE EXISTS (SELECT 1 FROM friends WHERE a=? AND b=? AND status='accepted')
    AND NOT EXISTS (SELECT 1 FROM blocks WHERE
      (user_id=? AND blocked_id=?) OR (user_id=? AND blocked_id=?))
  ON CONFLICT(sender,recipient) DO UPDATE SET address=excluded.address,expires=excluded.expires
 `).bind(u.id,id,address,now()+900,a,z,u.id,id,id,u.id).run();
 if (!result.meta.changes) fail(403,'Zaproszenia do gry działają między znajomymi.');
 return json({ok:true});
}
if (m === 'DELETE' && p.startsWith('/api/client/world-invites/')) {
 const id = p.split('/').pop();
 if (!validId(id)) fail(400,'Nieprawidłowy UUID.');
 await db.prepare('DELETE FROM world_invites WHERE recipient=? AND sender=?').bind(u.id,id).run();
 return json({ok:true});
}
if (m === 'POST' && p === '/api/client/heartbeat') {
 await db.prepare(`
  UPDATE client_presence SET last_seen=? WHERE user_id=? AND share_online=TRUE AND last_seen<?
 `).bind(now(), u.id, now()-30).run();
 return json({ ok: true });
}
if (m === 'PUT' && p === '/api/client/privacy') {
 const { shareOnline, showBadge } = await body(r);
 if (typeof shareOnline !== 'boolean' || typeof showBadge !== 'boolean') fail(400, 'Nieprawidłowe ustawienia prywatności.');
 await db.prepare(`
  INSERT INTO client_presence(user_id, share_online, show_badge, last_seen) VALUES(?,?,?,?)
  ON CONFLICT(user_id) DO UPDATE SET share_online=excluded.share_online,
    show_badge=excluded.show_badge, last_seen=excluded.last_seen
 `).bind(u.id, shareOnline, showBadge, shareOnline ? now() : 0).run();
 return json({ shareOnline, showBadge });
}
if (m === 'GET' && p === '/api/friends') {
 const rows = await db.prepare(`
  SELECT target.id, target.name, f.status, f.sender,
    COALESCE(p.last_seen>?, FALSE) AND COALESCE(p.share_online,FALSE) AND f.status='accepted' AS online
  FROM friends f JOIN users target ON target.id=CASE WHEN f.a=? THEN f.b ELSE f.a END
  LEFT JOIN client_presence p ON p.user_id=target.id
  WHERE (f.a=? OR f.b=?)
    AND NOT EXISTS (SELECT 1 FROM blocks b
       WHERE (b.user_id=? AND b.blocked_id=target.id) OR (b.blocked_id=? AND b.user_id=target.id))
  LIMIT 200
 `).bind(now()-120, u.id, u.id, u.id, u.id, u.id).all();
 return json({ friends: rows.results.map(x => ({
  id:x.id, name:x.name, status:x.status, direction:x.sender===u.id?'outgoing':'incoming', online:x.online
 })) });
}
if (m === 'GET' && p === '/api/blocks') {
 const rows = await db.prepare(`
  SELECT u.id,u.name FROM blocks b JOIN users u ON u.id=b.blocked_id WHERE b.user_id=? LIMIT 200
 `).bind(u.id).all();
 return json({ blocks: rows.results });
}
if (m === 'POST' && p === '/api/blocks') {
 const { id } = await body(r);
 if (!validId(id) || id === u.id) fail(400, 'Nieprawidłowy UUID.');
 const [a,z] = pair(u.id,id);
 const result = await db.prepare(`
  WITH blocked AS (
    INSERT INTO blocks(user_id,blocked_id)
    SELECT ?,id FROM users WHERE id=?
      AND (SELECT COUNT(*) FROM blocks WHERE user_id=?) < 200
    ON CONFLICT DO NOTHING RETURNING blocked_id
  ), confirmed AS (
    SELECT blocked_id FROM blocked
    UNION SELECT blocked_id FROM blocks WHERE user_id=? AND blocked_id=?
  ), removed AS (
    DELETE FROM friends WHERE a=? AND b=? AND EXISTS (SELECT 1 FROM confirmed)
  ), cancelled AS (
    DELETE FROM world_invites WHERE ((sender=? AND recipient=?) OR (sender=? AND recipient=?))
      AND EXISTS (SELECT 1 FROM confirmed)
  )
  SELECT EXISTS (SELECT 1 FROM confirmed) AS ok
 `).bind(u.id,id,u.id,u.id,id,a,z,u.id,id,id,u.id).first();
 if (!result?.ok) fail(409,'Nie można zablokować tego gracza.');
 return json({ ok:true });
}
if (m === 'DELETE' && p.startsWith('/api/blocks/')) {
 const id = p.split('/').pop();
 if (!validId(id)) fail(400,'Nieprawidłowy UUID.');
 await db.prepare('DELETE FROM blocks WHERE user_id=? AND blocked_id=?').bind(u.id,id).run();
 return json({ok:true});
}
if (m === 'POST' && p === '/api/friends/request') {
 const { name } = await body(r);
 if (!validName(name)) fail(400,'Nieprawidłowy nick');
 const target = await db.prepare('SELECT id FROM users WHERE lower(name)=lower(?)').bind(name).first();
 if (!target || target.id===u.id) fail(404,'Nie znaleziono użytkownika.');
 const [a,z] = pair(u.id,target.id);
 const result = await db.prepare(`
  INSERT INTO friends(a,b,sender,status)
  SELECT ?,?,?,'pending'
  WHERE NOT EXISTS (SELECT 1 FROM blocks
    WHERE (user_id=? AND blocked_id=?) OR (user_id=? AND blocked_id=?))
    AND (SELECT COUNT(*) FROM friends WHERE a=? OR b=?) < 200
  ON CONFLICT DO NOTHING
 `).bind(a,z,u.id,u.id,target.id,target.id,u.id,u.id,u.id).run();
 if (!result.meta.changes) fail(409,'Nie można wysłać zaproszenia.');
 return json({ok:true});
}
if(m==='POST'&&p==='/api/auth/pair'){const code=rnd(16);await db.prepare('INSERT INTO pairs VALUES(?,?,?)').bind(await hash(code),u.id,now()+300).run();return json({code,expiresIn:300});}
if(m==='POST'&&p==='/api/auth/logout'){await db.prepare('DELETE FROM sessions WHERE hash=?').bind(await hash(r.headers.get('Authorization').slice(7))).run();return json({ok:true});}
if(m==='POST'&&p==='/api/cosmetics'){if(!own(u,env))fail(403,'Tylko właściciel');const b=await body(r);if(typeof b.name!=='string'||!b.name.trim()||b.name.length>60||!['cape','badge','icon','wing'].includes(b.type)||typeof b.texture!=='string'||b.texture.length>350000)fail(400,'Nieprawidłowy kosmetyk');let a;try{a=Uint8Array.from(atob(b.texture),x=>x.charCodeAt(0))}catch{fail(400,'Nieprawidłowy PNG')}if(a.length<33||a.slice(0,8).join(',')!=='137,80,78,71,13,10,26,10'||String.fromCharCode(...a.slice(12,16))!=='IHDR')fail(400,'Wybierz PNG');const v=new DataView(a.buffer);if(!v.getUint32(16)||!v.getUint32(20)||v.getUint32(16)>1024||v.getUint32(20)>1024)fail(400,'Maks. 1024 × 1024');const cost=b.price??0;if(!priceOk(cost))fail(400,'Nieprawidłowa cena');const id=rnd(16);await db.prepare('INSERT INTO cosmetics(id,name,type,texture,created,price) VALUES(?,?,?,?,?,?)').bind(id,b.name.trim(),b.type,b.texture,now(),cost).run();return json({id},201);}
if(m==='DELETE'&&p.startsWith('/api/cosmetics/')){if(!own(u,env))fail(403,'Tylko właściciel');const id=p.split('/').pop();await db.batch([db.prepare('DELETE FROM equipped WHERE cosmetic_id=?').bind(id),db.prepare('DELETE FROM cosmetics WHERE id=?').bind(id)]);return json({ok:true});}
if(m==='POST'&&p==='/api/equip'){const b=await body(r);const c=await db.prepare('SELECT id,type,price FROM cosmetics WHERE id=?').bind(b.id||'').first();if(!c)fail(404,'Nie znaleziono kosmetyku');if(c.price===0)await db.prepare('INSERT INTO inventory(user_id,cosmetic_id,acquired) SELECT ?,id,? FROM cosmetics WHERE id=? AND price=0 ON CONFLICT DO NOTHING').bind(u.id,now(),c.id).run();if(!await db.prepare('SELECT 1 FROM inventory WHERE user_id=? AND cosmetic_id=?').bind(u.id,c.id).first())fail(403,'Najpierw kup kosmetyk');await db.prepare('INSERT INTO equipped VALUES(?,?,?) ON CONFLICT(user_id,type) DO UPDATE SET cosmetic_id=excluded.cosmetic_id').bind(u.id,c.type,c.id).run();return json({ok:true});}
if(m==='DELETE'&&p.startsWith('/api/equip/')){await db.prepare('DELETE FROM equipped WHERE user_id=? AND type=?').bind(u.id,p.split('/').pop()).run();return json({ok:true});}
if(m==='POST'&&p==='/api/friends/accept'){const b=await body(r);if(!validId(b.id))fail(400,'Nieprawidłowy UUID');const [a,z]=pair(u.id,b.id);const result=await db.prepare("UPDATE friends SET status='accepted' WHERE a=? AND b=? AND sender<>? AND status='pending'").bind(a,z,u.id).run();if(!result.meta.changes)fail(404,'Brak zaproszenia');return json({ok:true});}
if(m==='DELETE'&&p.startsWith('/api/friends/')){const id=p.split('/').pop();if(!validId(id))fail(400,'Nieprawidłowy UUID');const [a,z]=pair(u.id,id);await db.prepare('DELETE FROM friends WHERE a=? AND b=?').bind(a,z).run();return json({ok:true});}
return json({error:'Nie znaleziono endpointu'},404);
} catch(error) {
 if (error instanceof Err) return json({error:error.message}, error.status);
 const code = /^[A-Z0-9]{5}$/.test(error?.code ?? '') ? error.code : 'unavailable';
 console.error('Hub operation failed:', code);
 return json({error:code === '42P01' ? 'Baza Hub wymaga migracji.' : 'Błąd serwera Hub.'}, 503);
}}};

