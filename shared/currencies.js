/** Currencies a company can choose. Work orders use this when none is stored. */
export const DEFAULT_CURRENCY_CODE = 'INR'

/** The old work-order column default. It was written even when nobody chose it. */
export const LEGACY_VENDOR_CURRENCY = 'USD'

export const CURRENCIES = [
  { code: 'INR', name: 'Indian Rupee', symbol: '₹' },
  { code: 'ARS', name: 'Argentine Peso', symbol: '$' },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$' },
  { code: 'BHD', name: 'Bahraini Dinar', symbol: 'BD' },
  { code: 'BDT', name: 'Bangladeshi Taka', symbol: '৳' },
  { code: 'BRL', name: 'Brazilian Real', symbol: 'R$' },
  { code: 'GBP', name: 'British Pound', symbol: '£' },
  { code: 'BGN', name: 'Bulgarian Lev', symbol: 'лв' },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'C$' },
  { code: 'XAF', name: 'Central African CFA Franc', symbol: 'FCFA' },
  { code: 'CLP', name: 'Chilean Peso', symbol: '$' },
  { code: 'CNY', name: 'Chinese Yuan', symbol: '¥' },
  { code: 'COP', name: 'Colombian Peso', symbol: '$' },
  { code: 'CZK', name: 'Czech Koruna', symbol: 'Kč' },
  { code: 'DKK', name: 'Danish Krone', symbol: 'kr' },
  { code: 'EGP', name: 'Egyptian Pound', symbol: 'E£' },
  { code: 'EUR', name: 'Euro', symbol: '€' },
  { code: 'GHS', name: 'Ghanaian Cedi', symbol: '₵' },
  { code: 'HKD', name: 'Hong Kong Dollar', symbol: 'HK$' },
  { code: 'HUF', name: 'Hungarian Forint', symbol: 'Ft' },
  { code: 'IDR', name: 'Indonesian Rupiah', symbol: 'Rp' },
  { code: 'ILS', name: 'Israeli Shekel', symbol: '₪' },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥' },
  { code: 'JOD', name: 'Jordanian Dinar', symbol: 'JD' },
  { code: 'KZT', name: 'Kazakhstani Tenge', symbol: '₸' },
  { code: 'KES', name: 'Kenyan Shilling', symbol: 'KSh' },
  { code: 'KWD', name: 'Kuwaiti Dinar', symbol: 'KD' },
  { code: 'MYR', name: 'Malaysian Ringgit', symbol: 'RM' },
  { code: 'MXN', name: 'Mexican Peso', symbol: 'MX$' },
  { code: 'MAD', name: 'Moroccan Dirham', symbol: 'DH' },
  { code: 'NPR', name: 'Nepalese Rupee', symbol: 'रू' },
  { code: 'TWD', name: 'New Taiwan Dollar', symbol: 'NT$' },
  { code: 'NZD', name: 'New Zealand Dollar', symbol: 'NZ$' },
  { code: 'NGN', name: 'Nigerian Naira', symbol: '₦' },
  { code: 'NOK', name: 'Norwegian Krone', symbol: 'kr' },
  { code: 'OMR', name: 'Omani Rial', symbol: 'ر.ع.' },
  { code: 'PKR', name: 'Pakistani Rupee', symbol: 'Rs' },
  { code: 'PEN', name: 'Peruvian Sol', symbol: 'S/' },
  { code: 'PHP', name: 'Philippine Peso', symbol: '₱' },
  { code: 'PLN', name: 'Polish Zloty', symbol: 'zł' },
  { code: 'QAR', name: 'Qatari Riyal', symbol: 'ر.ق' },
  { code: 'RON', name: 'Romanian Leu', symbol: 'lei' },
  { code: 'RUB', name: 'Russian Ruble', symbol: '₽' },
  { code: 'SAR', name: 'Saudi Riyal', symbol: '﷼' },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$' },
  { code: 'ZAR', name: 'South African Rand', symbol: 'R' },
  { code: 'KRW', name: 'South Korean Won', symbol: '₩' },
  { code: 'LKR', name: 'Sri Lankan Rupee', symbol: 'Rs' },
  { code: 'SEK', name: 'Swedish Krona', symbol: 'kr' },
  { code: 'CHF', name: 'Swiss Franc', symbol: 'Fr' },
  { code: 'THB', name: 'Thai Baht', symbol: '฿' },
  { code: 'TRY', name: 'Turkish Lira', symbol: '₺' },
  { code: 'AED', name: 'UAE Dirham', symbol: 'د.إ' },
  { code: 'UAH', name: 'Ukrainian Hryvnia', symbol: '₴' },
  { code: 'USD', name: 'US Dollar', symbol: '$' },
  { code: 'VND', name: 'Vietnamese Dong', symbol: '₫' },
  { code: 'XOF', name: 'West African CFA Franc', symbol: 'CFA' },
]

export function currencyByCode(value) {
  const code = String(value || '').trim().toUpperCase()
  return CURRENCIES.find((row) => row.code === code) || null
}

/** A known code, or INR when the value is blank or not in the list. */
export function normalizeCurrencyCode(value) {
  return currencyByCode(value)?.code || DEFAULT_CURRENCY_CODE
}

/** "Indian Rupee (₹)". Used in the company currency picker. */
export function formatCurrencyLabel(value) {
  const row = currencyByCode(normalizeCurrencyCode(value))
  return `${row.name} (${row.symbol})`
}

/** "Indian Rupee". Report fonts cannot draw every currency symbol. */
export function currencyName(value) {
  return currencyByCode(normalizeCurrencyCode(value)).name
}

/** "200 Indian Rupee". A blank amount stays blank. */
export function formatCurrencyAmount(amount, currency) {
  if (amount == null || String(amount).trim() === '') return ''
  return `${amount} ${currencyName(currency)}`
}

/**
 * Currency to show and save on a work order.
 * A blank value, or the old automatic USD, follows the company currency.
 */
export function resolveVendorCurrency(stored, companyCurrency) {
  const company = normalizeCurrencyCode(companyCurrency)
  const raw = String(stored || '').trim().toUpperCase()
  if (!raw || (raw === LEGACY_VENDOR_CURRENCY && company !== LEGACY_VENDOR_CURRENCY)) {
    return company
  }
  return currencyByCode(raw)?.code || company
}
