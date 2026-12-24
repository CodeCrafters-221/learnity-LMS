import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Picks a readable foreground color (#141413 or #FFFFFF) for a given hex background.
 * Uses perceptual brightness (YIQ) so vibrant brand colors (e.g. #FF5218, #1D9A56, #D97706)
 * receive crisp white text while genuinely light backgrounds receive dark ink.
 */
export function getContrastTextColor(bgHex: string): "#FFFFFF" | "#141413" {
  const clean = bgHex.replace("#", "").trim()
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return "#FFFFFF"
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  const yiq = (r * 299 + g * 587 + b * 114) / 1000
  return yiq >= 165 ? "#141413" : "#FFFFFF"
}
