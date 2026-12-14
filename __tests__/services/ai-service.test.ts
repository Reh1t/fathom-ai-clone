/** @jest-environment node */
const generateContent = jest.fn()
jest.mock('@google/genai', () => ({ GoogleGenAI: jest.fn(() => ({ models: { generateContent: (...a: unknown[]) => generateContent(...a) } })) }))
const db = {
  transcriptLine: { findMany: jest.fn() },
  summary: { upsert: jest.fn() },
  actionItem: { findMany: jest.fn(), create: jest.fn() },
}
jest.mock('@/lib/db', () => ({ __esModule: true, get default() { return db } })) // jest.mock is hoisted: read db on use

import { aiService } from '@/services/ai.service'

beforeEach(() => {
  jest.clearAllMocks()
  process.env.GEMINI_API_KEY = 'test-key'
  db.transcriptLine.findMany.mockResolvedValue([{ startTime: 0, endTime: 4, speaker: 'Ana', text: 'Ship on Friday.' }])
})

it('a Gemini failure is an error, and nothing is saved', async () => {
  generateContent.mockRejectedValue(new Error('503 model overloaded'))
  await expect(aiService.generateSummary('m1', 'Standard')).rejects.toThrow(/503 model overloaded/)
  expect(db.summary.upsert).not.toHaveBeenCalled()
  expect(db.actionItem.create).not.toHaveBeenCalled()
})

it('without GEMINI_API_KEY nothing is sent and nothing is saved', async () => {
  delete process.env.GEMINI_API_KEY
  await expect(aiService.generateSummary('m1', 'Standard')).rejects.toThrow(/GEMINI_API_KEY/)
  expect(generateContent).not.toHaveBeenCalled()
  expect(db.summary.upsert).not.toHaveBeenCalled()
})

it("a model answer is saved as the model wrote it", async () => {
  generateContent.mockResolvedValue({ text: JSON.stringify({ executiveSummary: 'Ship Friday.', keyDecisions: ['Ship Friday'], actionItems: [] }) })
  db.summary.upsert.mockResolvedValue({ id: 's1' })
  db.actionItem.findMany.mockResolvedValue([])
  await aiService.generateSummary('m1', 'Standard')
  expect(db.summary.upsert.mock.calls[0][0].create.contentMarkdown).toContain('Ship Friday.')
})

it('a chat failure is an error, not a canned answer', async () => {
  const generateContentStream = jest.fn().mockRejectedValue(new Error('503 model overloaded'))
  const { GoogleGenAI } = jest.requireMock('@google/genai')
  GoogleGenAI.mockImplementationOnce(() => ({ models: { generateContentStream } }))
  await expect(aiService.chatWithMeeting('m1', 'When do we ship?')).rejects.toThrow(/503 model overloaded/)
})
