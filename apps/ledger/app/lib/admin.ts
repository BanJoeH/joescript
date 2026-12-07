export const LEDGER_ADMIN_EMAIL = "jch.harrison@gmail.com";

export function isLedgerAdmin(email: string) {
  return email.trim().toLowerCase() === LEDGER_ADMIN_EMAIL;
}
