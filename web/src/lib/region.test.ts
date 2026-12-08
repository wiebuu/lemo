import { describe, expect, it } from 'vitest'
import { homeLanguage, shelfLanguages } from './region'

describe('visitor region', () => {
  it('finds the country from the time zone', () => {
    expect(homeLanguage('Asia/Tokyo', ['en-US'])).toBe('ja')
    expect(homeLanguage('Asia/Jakarta', ['en'])).toBe('id')
    expect(homeLanguage('Asia/Makassar', [])).toBe('id')
    expect(homeLanguage('Europe/Berlin', ['en-GB'])).toBe('de')
    expect(homeLanguage('Asia/Kolkata', ['en-IN'])).toBe('india')
    expect(homeLanguage('Asia/Karachi', ['en'])).toBe('ur')
    expect(homeLanguage('Asia/Dhaka', ['en'])).toBe('bn')
    expect(homeLanguage('Asia/Manila', ['en-PH'])).toBe('tl')
    expect(homeLanguage('Asia/Ho_Chi_Minh', ['vi'])).toBe('vi')
    expect(homeLanguage('Asia/Bangkok', ['th'])).toBe('th')
    expect(homeLanguage('Asia/Kuala_Lumpur', ['en'])).toBe('ms')
    expect(homeLanguage('America/Monterrey', ['es-MX'])).toBe('es')
    expect(homeLanguage('America/Fortaleza', ['pt-BR'])).toBe('pt')
    expect(homeLanguage('Asia/Seoul', ['en'])).toBe('ko')
    expect(homeLanguage('Europe/Rome', ['en'])).toBe('it')
  })
  it('falls back to the browser language, English means none', () => {
    expect(homeLanguage('America/New_York', ['en-US'])).toBeNull()
    expect(homeLanguage('Europe/London', ['en-GB'])).toBeNull()
    expect(homeLanguage('America/Toronto', ['fr-CA'])).toBe('fr')
    expect(homeLanguage('Asia/Dubai', ['hi-IN'])).toBe('india')
    expect(homeLanguage('Asia/Dubai', ['ur-PK'])).toBe('ur')
    expect(homeLanguage('Asia/Dubai', ['xx'])).toBeNull()
    expect(homeLanguage(undefined, [])).toBeNull()
  })
  it('only the country’s own languages and english; India: hindi, punjabi, english', () => {
    const all = () => true
    expect(shelfLanguages('id', all)).toEqual(['id', 'en', 'ms'])
    expect(shelfLanguages('ja', all)).toEqual(['ja', 'en', 'ko'])
    expect(shelfLanguages('fr', all)).toEqual(['fr', 'en'])
    expect(shelfLanguages('es', all)).toEqual(['es', 'en', 'pt'])
    expect(shelfLanguages(null, all)).toEqual(['en'])
    expect(shelfLanguages('india', all)).toEqual(['hi', 'pa', 'en'])
    // a language Lemody has (almost) no songs in is skipped
    expect(shelfLanguages('ru', (c) => c !== 'ru')).toEqual(['en'])
    expect(shelfLanguages('ur', (c) => c !== 'pa')).toEqual(['ur', 'en'])
    // never garhwali, anywhere; hindi only in India
    expect(shelfLanguages('india', all)).not.toContain('gw')
    for (const home of [null, 'id', 'ja', 'fr', 'de', 'tl', 'es', 'pt', 'ru', 'bn', 'ur']) {
      expect(shelfLanguages(home, all)).not.toContain('hi')
      expect(shelfLanguages(home, all)).not.toContain('gw')
      expect(shelfLanguages(home, all).length).toBeLessThanOrEqual(3)
    }
  })
})
