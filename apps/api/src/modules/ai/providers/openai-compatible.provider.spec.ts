import { vi } from 'vitest';
import { AiProviderError } from '../ai.errors';
import { OpenAiCompatibleProvider } from './openai-compatible.provider';

describe('OpenAiCompatibleProvider', () => {
  const credentials = {
    apiKey: 'secret-key',
    baseUrl: 'https://provider.test/chat',
    model: 'test-model',
  };

  afterEach(() => vi.restoreAllMocks());

  it('sends an OpenAI-compatible request and normalizes the response', async () => {
    const fetchMock = vi.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          model: 'test-model',
          choices: [{ message: { content: 'hello' }, finish_reason: 'stop' }],
        }),
        { status: 200 },
      ),
    );
    const result = await new OpenAiCompatibleProvider().invoke(
      { model: 'test-model', messages: [{ role: 'user', content: 'hi' }] },
      credentials,
    );
    expect(fetchMock).toHaveBeenCalledWith(
      credentials.baseUrl,
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer secret-key' }),
      }),
    );
    expect(result).toMatchObject({ provider: 'openai', content: 'hello' });
  });

  it('completes an OpenAI base URL with the chat completions path', async () => {
    const fetchMock = vi.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          model: 'test-model',
          choices: [{ message: { content: 'hello' }, finish_reason: 'stop' }],
        }),
        { status: 200 },
      ),
    );
    await new OpenAiCompatibleProvider().invoke(
      { model: 'test-model', messages: [{ role: 'user', content: 'hi' }] },
      { ...credentials, baseUrl: 'https://provider.test/v1' },
    );
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://provider.test/v1/chat/completions');
  });

  it('uses the Responses API for the BoxAI gateway', async () => {
    const fetchMock = vi
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ output_text: 'hello' }), { status: 200 }));
    await new OpenAiCompatibleProvider().invoke(
      { model: 'gpt-5.6-luna', messages: [{ role: 'user', content: 'hi' }] },
      { ...credentials, baseUrl: 'https://you-box.com/v1' },
    );
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://you-box.com/v1/responses');
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body.input).toEqual([{ role: 'user', content: [{ type: 'input_text', text: 'hi' }] }]);
  });

  it('reads text and usage from a Responses API message payload', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          model: 'gpt-5.6-luna',
          output: [
            { type: 'message', content: [{ type: 'output_text', text: 'hello from responses' }] },
          ],
          usage: { input_tokens: 12, output_tokens: 5, total_tokens: 17 },
          status: 'completed',
        }),
        { status: 200 },
      ),
    );

    await expect(
      new OpenAiCompatibleProvider().invoke(
        { model: 'test-model', messages: [{ role: 'user', content: 'hi' }] },
        credentials,
      ),
    ).resolves.toMatchObject({
      content: 'hello from responses',
      finishReason: 'stop',
      usage: { inputTokens: 12, outputTokens: 5, totalTokens: 17 },
    });
  });

  it('normalizes Responses API function calls without requiring text content', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          response: {
            model: 'gpt-5.6-luna',
            output: [
              {
                type: 'function_call',
                call_id: 'call-1',
                name: 'search_products',
                arguments: '{"query":"cat"}',
              },
            ],
          },
        }),
        { status: 200 },
      ),
    );

    await expect(
      new OpenAiCompatibleProvider().invoke(
        { model: 'test-model', messages: [{ role: 'user', content: 'hi' }] },
        credentials,
      ),
    ).resolves.toMatchObject({
      finishReason: 'tool_call',
      toolCalls: [{ callId: 'call-1', toolName: 'search_products', arguments: { query: 'cat' } }],
    });
  });

  it('supports array content from Chat Completions responses', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: [
                  { type: 'text', text: 'hello ' },
                  { type: 'text', text: 'world' },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    await expect(
      new OpenAiCompatibleProvider().invoke(
        { model: 'test-model', messages: [{ role: 'user', content: 'hi' }] },
        credentials,
      ),
    ).resolves.toMatchObject({ content: 'hello world' });
  });

  it('translates internal tools to the Responses API schema', async () => {
    const fetchMock = vi
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ output_text: 'hello' }), { status: 200 }));
    await new OpenAiCompatibleProvider().invoke(
      {
        model: 'test-model',
        messages: [{ role: 'user', content: 'hi' }],
        tools: [
          {
            name: 'search_products',
            description: 'Search products',
            permission: 'inventory.read',
            riskLevel: 'low',
            inputSchema: { type: 'object', properties: {} },
          },
        ],
      },
      { ...credentials, baseUrl: 'https://provider.test/text-chat' },
    );
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body.tools).toEqual([
      {
        type: 'function',
        name: 'search_products',
        description: 'Search products',
        parameters: { type: 'object', properties: {} },
      },
    ]);
  });

  it('maps upstream authentication and rate-limit errors', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(new Response('{}', { status: 401 }));
    await expect(
      new OpenAiCompatibleProvider().validateConnection(credentials),
    ).rejects.toMatchObject({ code: 'AUTHENTICATION' });
  });

  it('does not expose the API key in transport errors', async () => {
    vi.spyOn(global, 'fetch').mockRejectedValue(new Error('secret-key leaked by upstream'));
    await expect(
      new OpenAiCompatibleProvider().validateConnection(credentials),
    ).rejects.toMatchObject({ message: 'AI provider request failed' });
  });

  it('rejects insecure and private provider endpoints before making a request', async () => {
    const fetchMock = vi.spyOn(global, 'fetch');
    await expect(
      new OpenAiCompatibleProvider().validateConnection({
        ...credentials,
        baseUrl: 'http://127.0.0.1:8080/v1',
      }),
    ).rejects.toMatchObject({
      code: 'PROVIDER_ERROR',
      message: 'AI provider endpoint must use HTTPS',
    });
    await expect(
      new OpenAiCompatibleProvider().validateConnection({
        ...credentials,
        baseUrl: 'https://169.254.169.254/v1',
      }),
    ).rejects.toMatchObject({
      code: 'PROVIDER_ERROR',
      message: 'AI provider endpoint resolves to a private network',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
