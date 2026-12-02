import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.mjs';
const id='a'.repeat(32), item='b'.repeat(32), token='c'.repeat(64);
function mock({user=true,owned=false,buy='ok',price=500}={}){const queries=[];const db={prepare(q){let args=[];return {bind(...a){args=a;return this},async first(){queries.push([q,args]);if(q.includes('FROM sessions JOIN'))return user?{id,name:'TestUser'}:null;if(q.includes('amy_buy'))return {result:buy};if(q.includes('SELECT id,type,price'))return {id:item,type:'cape',price};if(q.includes('SELECT 1 FROM inventory'))return owned?{one:1}:null;throw Error(q)},async run(){queries.push([q,args]);return {meta:{changes:1}}}}}};return {db,queries};}
async function req(p,m,b,db,owner=false){return worker.fetch(new Request('https://example.test/api'+p,{method:m,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:b===undefined?undefined:JSON.stringify(b)}),{DB:db,OWNER_UUID:owner?id:''});}
test('purchase requires verified session',async()=>{const {db}=mock({user:false});assert.equal((await req('/shop/buy','POST',{id:item,price:500},db)).status,401)});
test('non-owner cannot grant coins',async()=>{const {db}=mock();assert.equal((await req('/admin/coins','POST',{name:'TestUser',coins:100},db)).status,403)});
test('negative price rejected',async()=>{const {db}=mock();assert.equal((await req('/shop/buy','POST',{id:item,price:-5},db)).status,400)});
test('insufficient funds rejected',async()=>{const {db}=mock({buy:'funds'});assert.equal((await req('/shop/buy','POST',{id:item,price:500},db)).status,409)});
test('price change rejected',async()=>{const {db}=mock({buy:'price_changed'});assert.equal((await req('/shop/buy','POST',{id:item,price:500},db)).status,409)});
test('duplicate purchase is idempotent at route',async()=>{const {db}=mock({buy:'owned'});assert.deepEqual(await (await req('/shop/buy','POST',{id:item,price:500},db)).json(),{ok:true,alreadyOwned:true})});
test('paid equip blocked without entitlement',async()=>{const {db,queries}=mock();assert.equal((await req('/equip','POST',{id:item},db)).status,403);assert.ok(!queries.some(([q])=>q.includes('INSERT INTO equipped')))});
test('owned paid cosmetic equip permitted',async()=>{const {db}=mock({owned:true});assert.equal((await req('/equip','POST',{id:item},db)).status,200)});
