/**
 * The game code in a scanned QR code: an invite link or just the code.
 * Only the code is used, so a scanned address is never opened.
 */
export function inviteCode(text: string): string | null {
  const match = text.trim().match(/(?:^|\/join\/)([A-HJ-NP-Z2-9]{5})\/?$/i)
  return match ? match[1]!.toUpperCase() : null
}
