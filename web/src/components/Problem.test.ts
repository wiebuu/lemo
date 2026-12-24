import { describe, expect, it } from 'vitest'
import { plainProblem } from './Problem'

describe('plainProblem', () => {
  it('never shows a server’s page', () => {
    expect(plainProblem('Could not load audio (404): <html> <head><title>404 Not Found')).toBe('Something went wrong. Please try again.')
    expect(plainProblem('oops <!-- a padding to disable MSIE -->')).toBe('Something went wrong. Please try again.')
    expect(plainProblem('x'.repeat(300))).toBe('Something went wrong. Please try again.')
  })
  it('says a lost connection in words', () => {
    expect(plainProblem('Failed to fetch')).toMatch(/connection/)
    expect(plainProblem('Load failed')).toMatch(/connection/)
  })
  it('leaves a plain message alone', () => {
    expect(plainProblem('The microphone is blocked.')).toBe('The microphone is blocked.')
  })
})
