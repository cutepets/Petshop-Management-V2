import { vi } from 'vitest';
import { GeminiProvider } from './gemini.provider';

describe('GeminiProvider', () => {
  afterEach(() => vi.restoreAllMocks());

  it('maps Gemini text and usage into the internal response contract', async () => {
    const fetchMock = vi.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          modelVersion: 'gemini-2.5-flash',
          candidates: [{ content: { parts: [{ text: 'hello' }] }, finishReason: 'STOP' }],
          usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 2, totalTokenCount: 6 },
        }),
        { status: 200 },
      ),
    );

    const result = await new GeminiProvider().invoke(
      { model: 'gemini-2.5-flash', messages: [{ role: 'user', content: 'hi' }] },
      { apiKey: 'gemini-secret', model: 'gemini-2.5-flash' },
    );

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    );
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual(
      expect.objectContaining({ 'x-goog-api-key': 'gemini-secret' }),
    );
    expect(result).toMatchObject({
      provider: 'gemini',
      content: 'hello',
      usage: { inputTokens: 4, outputTokens: 2, totalTokens: 6 },
    });
  });

  it('maps Gemini function calls without requiring text content', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ functionCall: { name: 'search_products', args: { query: 'cat' } } }],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    await expect(
      new GeminiProvider().invoke(
        { model: 'gemini-2.5-flash', messages: [{ role: 'user', content: 'find cat' }] },
        { apiKey: 'secret' },
      ),
    ).resolves.toMatchObject({
      toolCalls: [{ toolName: 'search_products', arguments: { query: 'cat' } }],
      finishReason: 'tool_call',
    });
  });

  it('uses a Bearer token for OAuth credentials instead of the API-key header', async () => {
    const fetchMock = vi.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'oauth hello' }] } }],
        }),
        { status: 200 },
      ),
    );

    await new GeminiProvider().invoke(
      { model: 'gemini-2.5-flash', messages: [{ role: 'user', content: 'hi' }] },
      { apiKey: 'oauth-access-token', authType: 'OAUTH_ACCESS_TOKEN', model: 'gemini-2.5-flash' },
    );

    expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual(
      expect.objectContaining({ Authorization: 'Bearer oauth-access-token' }),
    );
    expect(fetchMock.mock.calls[0]?.[1]?.headers).not.toHaveProperty('x-goog-api-key');
  });
});
