import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Picks a WCAG AA-compliant foreground color (#141413 or #FFFFFF) for a given hex background.
 */
export function getContrastTextColor(bgHex: string): "#FFFFFF" | "#141413" {
  const clean = bgHex.replace("#", "").trim()
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return "#FFFFFF"
  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  const r = toLinear(parseInt(clean.slice(0, 2), 16) / 255)
  const g = toLinear(parseInt(clean.slice(2, 4), 16) / 255)
  const b = toLinear(parseInt(clean.slice(4, 6), 16) / 255)
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  const contrastWhite = 1.05 / (luminance + 0.05)
  const contrastInk = (luminance + 0.05) / (0.007 + 0.05)
  return contrastInk >= contrastWhite ? "#141413" : "#FFFFFF"
}
