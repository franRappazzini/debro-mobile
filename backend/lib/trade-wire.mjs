import { createHash, verify } from 'node:crypto'
import { VersionedTransaction } from '@solana/web3.js'
import bs58 from 'bs58'

const JUP = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'
const ATA = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'
const COMPUTE = 'ComputeBudget111111111111111111111111111111'
const SYSTEM = '11111111111111111111111111111111'

export class TradeError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}

export function check(pass, message = 'Unable to verify route. Request a new quote.', status) {
  if (!pass) throw new TradeError(message, status)
}

export function atoms(value) {
  check(typeof value === 'string' && /^(0|[1-9][0-9]{0,19})$/.test(value))
  const amount = BigInt(value)
  check(amount <= 0xffffffffffffffffn)
  return amount
}

export function packet(encoded, wallet, digest) {
  check(typeof encoded === 'string' && encoded.length <= 1644)
  const bytes = Buffer.from(encoded, 'base64')
  check(bytes.length <= 1232 && bytes.toString('base64') === encoded && bytes[0] === 1)
  const tx = VersionedTransaction.deserialize(bytes)
  const msg = tx.message
  check(msg.version === 0 && msg.staticAccountKeys[0].toBase58() === wallet &&
    msg.header.numRequiredSignatures === 1 && msg.header.numReadonlySignedAccounts === 0 &&
    bytes.equals(Buffer.from(tx.serialize())))
  const wire = bytes.subarray(65)
  const hash = createHash('sha256').update(wire).digest('hex')
  const signature = bytes.subarray(1, 65)
  if (digest !== undefined) {
    const key = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), msg.staticAccountKeys[0].toBuffer()])
    check(hash === digest && verify(null, wire, { key, format: 'der', type: 'spki' }, signature),
      'Signed transaction does not match the review.')
  } else check(signature.equals(Buffer.alloc(64)))
  return { hash, msg, signature: bs58.encode(signature) }
}

// Only the two ExactIn V2 layouts verified in DeBro's managed-swap reference.
// Fail closed on an unknown route ABI, fee mechanism or account layout.
function swapFloor(d, keys, order, input, output) {
  const selector = d.subarray(0, 8).toString('hex')
  const shared = selector === 'd19853937cfed8e9'
  check(shared || selector === 'bb64facc31c4af14')
  const start = shared ? 9 : 8
  const count = d.readUInt32LE(start + 22)
  check(count > 0 && d.length >= start + 26 + count * 5)
  const fixed = shared
    ? [null, order.taker, input.ata, null, null, output.ata, input.mint, output.mint, input.program, output.program, null, JUP]
    : [order.taker, input.ata, output.ata, input.mint, output.mint, input.program, output.program, null,
      'D8cy77BBepLMngZx6ZukaTff5hCt1HrWyKk3Hnd9oitf', JUP]
  check(fixed.every((key, i) => key === null ? keys[i] && ![input.ata, output.ata, order.taker].includes(keys[i]) : keys[i] === key))
  const gross = d.readBigUInt64LE(start + 8)
  const net = atoms(order.outAmount)
  const outputRate = order.feeMint === output.mint ? BigInt(order.feeBps) : 0n
  check(d.readBigUInt64LE(start) === atoms(order.inAmount) &&
    gross >= net && gross - net <= gross * outputRate / 10000n &&
    d.readUInt16LE(start + 16) === order.slippageBps &&
    d.readUInt16LE(start + 18) === order.feeBps && d.readUInt16LE(start + 20) === 0)
  const minimum = gross * BigInt(10000 - order.slippageBps) / 10000n
  return minimum - minimum * outputRate / 10000n
}

function tokenBalance(rows, addresses, leg, wallet, missing = false) {
  const matches = rows.filter(row => addresses[row.accountIndex] === leg.ata)
  if (missing && !matches.length) return 0n
  const [row] = matches
  check(matches.length === 1 && row.owner === wallet && row.mint === leg.mint &&
    row.programId === leg.program && row.uiTokenAmount.decimals === leg.decimals)
  return atoms(row.uiTokenAmount.amount)
}

export function inspect(msg, sim, order, input, output) {
  check(sim.err === null && !sim.replacementBlockhash, 'Swap simulation failed. Refresh balances and quote again.')
  const loaded = sim.loadedAddresses ?? { writable: [], readonly: [] }
  for (const k of ['writable', 'readonly']) {
    check(loaded[k].length === msg.addressTableLookups.reduce((n, l) => n + l[k + 'Indexes'].length, 0))
  }
  const addresses = [...msg.staticAccountKeys.map(k => k.toBase58()), ...loaded.writable, ...loaded.readonly]
  check(new Set(addresses).size === addresses.length)
  let floor, swapIndex, setupIndex
  for (const [index, ix] of msg.compiledInstructions.entries()) {
    const program = addresses[ix.programIdIndex]
    const keys = ix.accountKeyIndexes.map(i => addresses[i])
    const data = Buffer.from(ix.data)
    if (program === COMPUTE) {
      check((data[0] === 2 && data.length === 5) || (data[0] === 3 && data.length === 9))
    } else if (program === ATA) {
      check(setupIndex === undefined && swapIndex === undefined && data.length === 1 && data[0] === 1 && keys.length === 6 &&
        [order.taker, output.ata, order.taker, output.mint, SYSTEM, output.program].every((key, i) => key === keys[i]))
      setupIndex = index
    } else {
      check(program === JUP && floor === undefined)
      swapIndex = index
      floor = swapFloor(data, keys, order, input, output)
    }
  }
  const minimum = atoms(order.otherAmountThreshold)
  check(floor > 0n && floor >= minimum - 1n)
  const fee = order.signatureFeeLamports + order.prioritizationFeeLamports
  const cost = fee + order.rentFeeLamports
  check(sim.fee === fee && Number.isSafeInteger(sim.preBalances[0]) &&
    Number.isSafeInteger(sim.postBalances[0]) && sim.preBalances[0] - sim.postBalances[0] === cost)
  const wallet = order.taker
  for (const rows of [sim.preTokenBalances, sim.postTokenBalances]) {
    check(rows.every(row => row.owner !== wallet || [input.ata, output.ata].includes(addresses[row.accountIndex])))
  }
  const debit = tokenBalance(sim.preTokenBalances, addresses, input, wallet) -
    tokenBalance(sim.postTokenBalances, addresses, input, wallet)
  const credit = tokenBalance(sim.postTokenBalances, addresses, output, wallet) -
    tokenBalance(sim.preTokenBalances, addresses, output, wallet, setupIndex !== undefined)
  check(debit === atoms(order.inAmount) && credit >= minimum && credit >= floor)
  // Verify the actual CPI transfers too. Net balances alone can hide extra
  // debits, authority changes or an output fee exceeding the disclosed rate.
  const groups = sim.innerInstructions
  const rent = order.rentFeeLamports
  check(Array.isArray(groups) && groups.length === (rent ? 2 : 1))
  if (rent) {
    const setup = groups[0]
    check(setupIndex !== undefined && setup.index === setupIndex && setup.instructions.length === 4)
    const [size, create, immutable, init] = setup.instructions
    const allocation = create.parsed.info
    const state = init.parsed.info
    check(size.programId === output.program && size.parsed.type === 'getAccountDataSize' &&
      size.parsed.info.mint === output.mint &&
      create.programId === SYSTEM && create.parsed.type === 'createAccount' &&
      allocation.source === wallet && allocation.newAccount === output.ata &&
      allocation.owner === output.program && allocation.lamports === rent &&
      immutable.programId === output.program && immutable.parsed.type === 'initializeImmutableOwner' &&
      immutable.parsed.info.account === output.ata &&
      init.programId === output.program && init.parsed.type === 'initializeAccount3' &&
      state.account === output.ata && state.owner === wallet && state.mint === output.mint)
  }
  const route = groups.at(-1)
  check(route.index === swapIndex && route.instructions.length <= 512)
  const protectedKeys = new Set([wallet, input.ata, output.ata])
  let spent = 0n, received = 0n, swept = 0n, feeRecipient
  for (const ix of route.instructions) {
    check(typeof ix.programId === 'string')
    if (![input.program, output.program, SYSTEM].includes(ix.programId)) continue
    if (!ix.parsed) {
      check(Array.isArray(ix.accounts) && ix.accounts.every(k => typeof k === 'string' && !protectedKeys.has(k)))
      continue
    }
    const { type, info } = ix.parsed
    if (!Object.values(info).flat().some(k => protectedKeys.has(k))) continue
    const outgoing = info.source === input.ata && info.authority === wallet && !protectedKeys.has(info.destination)
    const incoming = info.destination === output.ata && !protectedKeys.has(info.source)
    const feeTransfer = info.source === output.ata && info.authority === wallet &&
      !protectedKeys.has(info.destination) && order.feeMint === output.mint && order.feeBps > 0
    check(typeof info.source === 'string' && typeof info.destination === 'string' &&
      (outgoing || incoming || feeTransfer))
    const leg = outgoing ? input : output
    const checked = type === 'transferChecked'
    check(ix.programId === leg.program && (checked
      ? info.mint === leg.mint && info.tokenAmount.decimals === leg.decimals
      : type === 'transfer' && leg.symbol === 'USDC'))
    const value = atoms(checked ? info.tokenAmount.amount : info.amount)
    if (outgoing) spent += value
    else if (incoming) received += value
    else {
      feeRecipient ??= info.destination
      check(feeRecipient === info.destination)
      swept += value
    }
  }
  check(spent === debit && received - swept === credit && swept <= received * BigInt(order.feeBps) / 10000n)
  return String(floor < minimum ? floor : minimum)
}
