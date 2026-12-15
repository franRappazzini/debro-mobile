import test from 'node:test'
import assert from 'node:assert/strict'
import { assets, portfolio, walletKey, scaleFor, toAmount, toAtoms } from '../lib/chain.mjs'
import { history, normalizeMarkets } from '../lib/markets.mjs'
import { limit, readJson } from '../lib/http.mjs'
import handler from '../api/history.mjs'

const asset = assets[0]
const mint = {
  owner: asset.program, executable: false,
  data: {parsed: {type:'mint', info: {isInitialized:true, decimals:8, extensions:[
    {extension:'scaledUiAmountConfig', state: {multiplier:'1.25',newMultiplier:'1.5',newMultiplierEffectiveTimestamp:200}},
    {extension:'pausableConfig', state:{paused:false}}
  ]}}}
}

test('catalog is unique, valid and fixed to supported mainnet programs', () => {
  assert.equal(assets.length, 16)
  for (const field of ['id','mint','symbol']) assert.equal(new Set(assets.map(a => a[field])).size, assets.length)
  for (const a of assets) {
    assert.equal(walletKey(a.mint).toBase58(), a.mint)
    assert.equal(a.decimals, a.symbol === 'USDC' ? 6 : 8)
    assert.ok(a.program.startsWith(a.symbol === 'USDC' ? 'Tokenkeg' : 'TokenzQd'))
  }
  for (const bad of ['', null, '0'.repeat(32), '1'.repeat(45), []]) assert.throws(() => walletKey(bad))
})

test('scaled display and spend floor, quantities greater than 2^53, u64 bounds', () => {
  assert.equal(toAmount('0', 8, '1'), '0')
  assert.equal(toAmount('120000000', 8, '1.25'), '1.5')
  assert.equal(toAtoms('1', 8, '1.5'), '66666666')
  assert.equal(toAmount('66666666', 8, '1.5'), '0.99999999')
  assert.equal(toAtoms('18446744073709.551615', 6, '1'), '18446744073709551615')
  assert.equal(toAmount('18446744073709551615', 6, '1'), '18446744073709.551615')
  assert.equal(toAmount('9007199254740993', 8, '1.0000000000000002'), '90071992.54740995')
  assert.throws(() => toAmount('18446744073709551616', 6, '1'))
  for (const value of ['0', '1.', '', ' 1', '-1', '00', '0.0000001', '1e0', '18446744073709.551616', 1])
    assert.throws(() => toAtoms(value, 6, '1'))
  for (const scale of ['0', 'NaN', '-1', 'Infinity', null, undefined, 1])
    assert.throws(() => toAtoms('1', 8, scale))
})

test('chain clock gates scale changes, activation limits expiry, missing evidence fails closed', () => {
  assert.deepEqual(scaleFor(mint,asset,199,205000), {multiplier:'1.25',expires:200000})
  assert.deepEqual(scaleFor(mint,asset,200,205000), {multiplier:'1.5',expires:205000})
  for (const edit of [
    m => m.owner = assets.at(-1).program,
    m => m.data.parsed.info.decimals = 6,
    m => m.data.parsed.info.extensions.shift(),
    m => m.data.parsed.info.extensions[1].state.paused = true,
    m => m.data.parsed.info.extensions.push({extension:'unknown'})
  ]) {
    const copy = structuredClone(mint)
    edit(copy)
    assert.throws(() => scaleFor(copy,asset,200,205000))
  }
})

test('fresh confirmed ATA is spendable, frozen is held, stale clock and missing scales fail closed', async t => {
  const wallet = assets[1].mint
  const slot = 42
  const sys = {executable:false,owner:'Sysvar1111111111111111111111111111111111111',
    data:{parsed:{type:'clock', info:{slot, unixTimestamp:Math.floor(Date.now()/1000)}}}}
  const token = {executable:false,owner:asset.program,data:{parsed:{type:'account',info:{
    owner:wallet,mint:asset.mint,state:'initialized',tokenAmount:{amount:'200000000',decimals:8}
  }}}}
  const value = [sys,null,mint,...Array(assets.length - 1).fill(null),token,...Array(assets.length - 1).fill(null)]
  t.mock.method(globalThis,'fetch',async () => Response.json({id:1,jsonrpc:'2.0',result:{context:{slot},value}}))
  const current = await portfolio(wallet)
  assert.equal(current.balances[0].spendableAtoms, '200000000')
  assert.equal(current.balances[0].amount, '3')
  assert.equal(current.balances[1].amount, null)
  token.data.parsed.info.state = 'frozen'
  assert.equal((await portfolio(wallet)).balances[0].spendableAtoms, '0')
  token.data.parsed.info.owner = assets[2].mint
  assert.equal((await portfolio(wallet)).balances[0].amount, null)
  sys.data.parsed.info.unixTimestamp -= 90
  await assert.rejects(portfolio(wallet))
})

test('keep provider time, nulls and zero change distinct, reject duplicate identities', () => {
  const row = {id:asset.id, symbol:'aaplx', last_updated:new Date(100000).toISOString(),
    price_change_percentage_24h:0, current_price:2, image:'https://untrusted.example/logo'}
  const result = normalizeMarkets([row], 1000000)
  assert.equal(result.assets[0].updatedAt,100000)
  assert.equal(result.assets[0].change,0)
  assert.equal(result.assets[0].image,null)
  assert.equal(result.assets[1].price,null)
  assert.throws(() => normalizeMarkets([row,row]))
  assert.throws(() => normalizeMarkets([{...row,current_price:-1}]))
  assert.throws(() => normalizeMarkets([{...row,symbol:'other'}]))
})

test('history is bounded, coalesced, rejects invalid prices and duplicate parameters', async t => {
  const params = {symbol:'AAPLx',days:'7'}
  const fetch = t.mock.method(globalThis,'fetch',async () => Response.json({prices:[[1,1],[2,2]]}))
  await Promise.all([history(params), history(params)])
  assert.equal(fetch.mock.callCount(),1)
  fetch.mock.mockImplementation(async () => Response.json({prices:[[2,1],[1,-1]]}))
  await assert.rejects(history({...params,days:'30'}))
  assert.throws(() => history({...params,symbol:'SOL'}))
  assert.throws(() => history({...params,days:'365'}))
  const res = {setHeader(){},status(code){this.code=code;return this},json(message){this.data=message}}
  await handler({method:'GET',url:'/api/history?symbol=TSLAx&days=1&days=7',headers:{}},res)
  assert.equal(res.code,400)
})

test('IP limits, oversized response, provider errors and sensitive body redaction', async t => {
  const request = {headers:{'x-real-ip':'192.0.2.1'}}
  limit(request,'demo',1)
  assert.throws(() => limit(request,'demo',1), {status:429})
  const fetch = t.mock.method(globalThis,'fetch',async () => new Response('12345'))
  await assert.rejects(readJson('https://example.com',{},4),{status:502})
  fetch.mock.mockImplementation(async () => new Response('sensitive provider details',{status:429}))
  await assert.rejects(history({symbol:'SPYx',days:'1'}),{status:429,message:'Upstream unavailable'})
  await assert.rejects(history({symbol:'SPYx',days:'7'}),{status:429})
  assert.equal(fetch.mock.callCount(),2)
})
