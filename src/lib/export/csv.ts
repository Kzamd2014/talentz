/**
 * A quoted CSV cell. A value starting with = + - @, a tab or a return gets a
 * leading ' so spreadsheets never read the cell as a formula (CSV injection).
 */
export const csvCell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;
