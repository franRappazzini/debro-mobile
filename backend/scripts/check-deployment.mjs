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
