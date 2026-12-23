// Test-only substitute for the MongoDB collection interface; never used by production.
import {ObjectId} from 'mongodb';
const equal=(a,b)=>a instanceof ObjectId||b instanceof ObjectId?String(a)===String(b):a instanceof Date&&b instanceof Date?+a===+b:a===b;
const get=(o,k)=>k.split('.').reduce((v,p)=>v?.[p],o);
function matches(doc,q){
 return Object.entries(q).every(([k,v])=>{
  if(k==='$or')return v.some(x=>matches(doc,x));
  const a=get(doc,k);
  if(v&&typeof v==='object'&&!(v instanceof Date)&&!(v instanceof ObjectId)){
   return Object.entries(v).every(([op,b])=>op==='$in'?b.some(x=>x===null?a==null:equal(a,x)):op==='$ne'?!equal(a,b):op==='$gt'?a>b:op==='$gte'?a>=b:op==='$lt'?a<b:op==='$lte'?a<=b:op==='$exists'?(a!==undefined)===b:op==='$type'?typeof a===b:false);
  }
  return equal(a,v);
 });
}
function project(doc,p){
 if(!p)return {...doc};
 const keys=Object.keys(p),include=keys.some(k=>p[k]===1);
 return include?Object.fromEntries(Object.entries(doc).filter(([k])=>k==='_id'?p._id!==0:p[k]===1)):Object.fromEntries(Object.entries(doc).filter(([k])=>p[k]!==0));
}
export function testDB(){
 const store=new Map();
 return {collection(name){
  if(!store.has(name))store.set(name,[]);const docs=store.get(name);
  return {
   async createIndex(){},
   async distinct(k){return [...new Map(docs.map(d=>[String(d[k]),d[k]])).values()]},
   async insertOne(d){const row={...d,_id:d._id??new ObjectId()};if(docs.some(x=>equal(x._id,row._id)||(name==='users'&&x.email===row.email)))throw Object.assign(new Error('Duplicate'),{code:11000});docs.push(row);return {insertedId:row._id};},
   async findOne(q,o){const d=docs.find(x=>matches(x,q));return d?project(d,o?.projection):null;},
   find(q={},o){let rows=docs.filter(d=>matches(d,q));const cursor={sort(fields){rows.sort((a,b)=>{for(const [k,v] of Object.entries(fields)){if(a[k]<b[k])return -v;if(a[k]>b[k])return v;}return 0;});return cursor;},limit(n){rows=rows.slice(0,n);return cursor;},async toArray(){return rows.map(d=>project(d,o?.projection));}};return cursor;},
   async updateOne(q,u,o={}){let d=docs.find(x=>matches(x,q));if(!d&&!o.upsert)return {matchedCount:0};const found=!!d;if(!d){d={...q,_id:q._id??new ObjectId(),...u.$setOnInsert};docs.push(d);}Object.assign(d,u.$set);for(const k of Object.keys(u.$unset||{}))delete d[k];for(const [k,v] of Object.entries(u.$addToSet||{}))d[k]=[...new Set([...(d[k]||[]),v])];return {matchedCount:found?1:0,upsertedId:found?null:d._id};},
   async updateMany(q,u){for(const d of docs.filter(x=>matches(x,q))){Object.assign(d,u.$set);for(const k of Object.keys(u.$unset||{}))delete d[k];}},
   async deleteOne(q){const i=docs.findIndex(x=>matches(x,q));if(i<0)return {deletedCount:0};docs.splice(i,1);return {deletedCount:1};},
   async deleteMany(q){let n=0;for(let i=docs.length-1;i>=0;i--)if(matches(docs[i],q)){docs.splice(i,1);n++;}return {deletedCount:n};},
   async findOneAndDelete(q){const i=docs.findIndex(x=>matches(x,q));return i<0?null:docs.splice(i,1)[0];},
   async countDocuments(q){return docs.filter(d=>matches(d,q)).length;}
  };
 }};
}
