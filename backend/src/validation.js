export function normalizeDigits(value = '') {
  return String(value).replace(/\D/g, '')
}

export function isValidCpf(cpf) {
  const digits = normalizeDigits(cpf)
  if (!/^\d{11}$/.test(digits) || /^(\d)\1+$/.test(digits)) return false

  for (const length of [9, 10]) {
    let sum = 0
    for (let index = 0; index < length; index += 1) {
      sum += Number(digits[index]) * (length + 1 - index)
    }
    const remainder = (sum * 10) % 11
    const checkDigit = remainder === 10 ? 0 : remainder
    if (checkDigit !== Number(digits[length])) return false
  }

  return true
}

export function isValidCnpj(cnpj) {
  const digits = normalizeDigits(cnpj)
  if (!/^\d{14}$/.test(digits) || /^(\d)\1+$/.test(digits)) return false

  const weights = [
    [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
    [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
  ]

  for (const weightSet of weights) {
    const start = weightSet.length
    const total = digits
      .slice(0, start)
      .split('')
      .reduce((sum, digit, index) => sum + Number(digit) * weightSet[index], 0)
    const remainder = total % 11
    const checkDigit = remainder < 2 ? 0 : 11 - remainder
    if (checkDigit !== Number(digits[start])) return false
  }

  return true
}

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim())
}
