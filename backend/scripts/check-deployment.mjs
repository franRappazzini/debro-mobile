import {Keypair} from '@solana/web3.js'
import assert from 'node:assert/strict'
const wallet = Keypair.generate().publicKey.toBase58()
const origin = 'https://debro-mobile-api.vercel.app/api/'
for(const [path, test] of [
  ['health', d=>d.ok && d.network==='mainnet-beta'],
  ['markets', d=>d.assets.length===5 && d.assets.every(a=>a.price>0 && a.updatedAt)],
  ['history?symbol=AAPLx&days=7', d=>d.prices.length>1],
  ['portfolio?wallet='+wallet, d=>d.balances.length===7 && d.balances.every(b=>b.amount==='0' && b.multiplier)],
]){
 const res=await fetch(origin+path)
 console.log(path.split('?')[0],res.status)
 assert.equal(res.status,200)
 assert.ok(test(await res.json()))
}
async function post(path, body, status){
 const res=await fetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 console.log(path,body.side,res.status)
 assert.equal(res.status,status)
 return await res.json()
}
for(const side of ['buy','sell']){
 const input={wallet,symbol:'AAPLx',side,amount:side==='buy'?'10':'0.1'}
 const data=await post('estimate',input,200)
 assert.ok(data.outputAmount && data.minOutputAmount && data.expiresAt>Date.now() && !data.transaction && !data.ticket)
 await new Promise(resolve=>setTimeout(resolve,1200))
 const denied=await post('order',input,400)
 assert.equal(denied.submitted,false)
 assert.match(denied.error,/Insufficient/)
}
