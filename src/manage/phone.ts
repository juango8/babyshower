/** Solo dígitos. A un celular peruano sin código de país (9 dígitos que empiezan en 9) le agrega el 51. */
export function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '')
  if (!digits) return null
  return /^9\d{8}$/.test(digits) ? '51' + digits : digits
}
