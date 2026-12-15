function decimalAtoms(value: string, decimals: number) {
  if (typeof value !== 'string' || !/^(0|[1-9]\d{0,19})(\.\d+)?$/.test(value)) return null
  const [whole, fraction = ''] = value.split('.')
  if (fraction.length > decimals) return null
  return BigInt(whole + fraction.padEnd(decimals, '0'))
}

function atomsDecimal(atoms: bigint, decimals: number) {
  const digits = atoms.toString().padStart(decimals + 1, '0')
  if (!decimals) return digits
  const whole = digits.slice(0, -decimals)
  const fraction = digits.slice(-decimals).replace(/0+$/, '')
  return fraction ? whole + '.' + fraction : whole
}

function binaryRatio(value: number) {
  const view = new DataView(new ArrayBuffer(8))
  view.setFloat64(0, value)
  const bits = view.getBigUint64(0)
  const exponent = Number((bits >> BigInt(52)) & BigInt(2047))
  const significand = BigInt(1) << BigInt(52) | (bits & ((BigInt(1) << BigInt(52)) - BigInt(1)))
  const shift = exponent - 1075
  return shift >= 0
    ? { numerator: significand << BigInt(shift), denominator: BigInt(1) }
    : { numerator: significand, denominator: BigInt(1) << BigInt(-shift) }
}

const percents = new Set([25, 50, 75, 100])

export function percentOfAmount(amount: string, decimals: number, percent: number) {
  if (!percents.has(percent)) return ''
  const atoms = decimalAtoms(amount, decimals)
  if (atoms === null || atoms <= BigInt(0)) return ''
  const portion = (atoms * BigInt(percent)) / BigInt(100)
  return portion > BigInt(0) ? atomsDecimal(portion, decimals) : ''
}

export function percentOfScaledQuantity(
  rawAtoms: string,
  multiplier: number,
  decimals: number,
  percent: number,
) {
  if (!percents.has(percent) || !/^\d{1,20}$/.test(rawAtoms)) return ''
  if (!Number.isFinite(multiplier) || multiplier <= 0) return ''
  const portion = (BigInt(rawAtoms) * BigInt(percent)) / BigInt(100)
  if (portion <= BigInt(0)) return ''
  const ratio = binaryRatio(multiplier)
  const scaledAtoms = (portion * ratio.numerator) / ratio.denominator
  if (scaledAtoms <= BigInt(0)) return ''
  return atomsDecimal(scaledAtoms, decimals)
}
