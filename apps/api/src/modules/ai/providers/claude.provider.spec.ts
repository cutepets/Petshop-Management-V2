import { vi } from 'vitest';
import { ClaudeProvider } from './claude.provider';

describe('ClaudeProvider', () => {
  afterEach(() => vi.restoreAllMocks());

  it('maps Claude text and usage into the internal response contract', async () => {
    const fetchMock = vi.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          model: 'claude-3-5-sonnet-latest',
          content: [{ type: 'text', text: 'hello' }],
          stop_reason: 'end_turn',
          usage: { input_tokens: 5, output_tokens: 3 },
        }),
        { status: 200 },
      ),
    );

    const result = await new ClaudeProvider().invoke(
      { model: 'claude-3-5-sonnet-latest', messages: [{ role: 'user', content: 'hi' }] },
      { apiKey: 'claude-secret', model: 'claude-3-5-sonnet-latest' },
    );

    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.anthropic.com/v1/messages');
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual(
      expect.objectContaining({ 'x-api-key': 'claude-secret', 'anthropic-version': '2023-06-01' }),
    );
    expect(result).toMatchObject({
      provider: 'claude',
      content: 'hello',
      usage: { inputTokens: 5, outputTokens: 3, totalTokens: 8 },
    });
  });

  it('maps Claude tool use blocks', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          content: [
            { type: 'tool_use', id: 'tool-1', name: 'search_products', input: { query: 'cat' } },
          ],
          stop_reason: 'tool_use',
        }),
        { status: 200 },
      ),
    );

    await expect(
      new ClaudeProvider().invoke(
        { model: 'claude-model', messages: [{ role: 'user', content: 'find cat' }] },
        { apiKey: 'secret' },
      ),
    ).resolves.toMatchObject({
      toolCalls: [{ callId: 'tool-1', toolName: 'search_products', arguments: { query: 'cat' } }],
      finishReason: 'tool_call',
    });
  });
});
