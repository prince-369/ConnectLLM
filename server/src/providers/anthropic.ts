import type {
  ChatMessage,
  ChatCompletionResponse,
  ChatCompletionChunk,
  ChatToolCall,
  ChatToolDefinition,
  ChatToolChoice,
  TokenUsage,
  ContentPart,
} from '@ConnectLLM/shared/types.js';
import { BaseProvider, type CompletionOptions } from './base.js';

const API_BASE = 'https://api.anthropic.com/v1';
const ANTHROPIC_VERSION = '2023-06-01';

// ── Anthropic request types ──────────────────────────────────────────────────

interface AnthropicTextBlock {
  type: 'text';
  text: string;
}

interface AnthropicImageBlock {
  type: 'image';
  source: { type: 'base64'; media_type: string; data: string };
}

interface AnthropicToolUseBlock {
  type: 'tool_use';
  id: string;
  name: string;
  input: unknown;
}

interface AnthropicToolResultBlock {
  type: 'tool_result';
  tool_use_id: string;
  content: string | AnthropicTextBlock[];
}

type AnthropicContentBlock =
  | AnthropicTextBlock
  | AnthropicImageBlock
  | AnthropicToolUseBlock
  | AnthropicToolResultBlock;

interface AnthropicMessage {
  role: 'user' | 'assistant';
  content: string | AnthropicContentBlock[];
}

interface AnthropicTool {
  name: string;
  description?: string;
  input_schema: Record<string, unknown>;
}

// ── Anthropic response types ─────────────────────────────────────────────────

interface AnthropicResponse {
  id: string;
  type: 'message';
  role: 'assistant';
  content: AnthropicContentBlock[];
  model: string;
  stop_reason: 'end_turn' | 'max_tokens' | 'stop_sequence' | 'tool_use' | null;
  usage: { input_tokens: number; output_tokens: number };
}

// ── Streaming event types ────────────────────────────────────────────────────

interface StreamEventMessageStart {
  type: 'message_start';
  message: { id: string; model: string; usage: { input_tokens: number; output_tokens: number } };
}
interface StreamEventBlockStart {
  type: 'content_block_start';
  index: number;
  content_block: { type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string };
}
interface StreamEventBlockDelta {
  type: 'content_block_delta';
  index: number;
  delta: { type: 'text_delta'; text: string } | { type: 'input_json_delta'; partial_json: string };
}
interface StreamEventMessageDelta {
  type: 'message_delta';
  delta: { stop_reason: string };
  usage: { output_tokens: number };
}
interface StreamEventMessageStop {
  type: 'message_stop';
}

type StreamEvent =
  | StreamEventMessageStart
  | StreamEventBlockStart
  | StreamEventBlockDelta
  | StreamEventMessageDelta
  | StreamEventMessageStop
  | { type: string };

// ── Conversion helpers ───────────────────────────────────────────────────────

function dataUrlToBase64(url: string): { mimeType: string; data: string } | null {
  if (!url.startsWith('data:')) return null;
  const commaIdx = url.indexOf(',');
  if (commaIdx === -1) return null;
  const meta = url.slice(5, commaIdx);
  const mimeType = meta.split(';')[0];
  const data = url.slice(commaIdx + 1);
  return { mimeType, data };
}

function toAnthropicMessages(messages: ChatMessage[]): {
  system?: string;
  messages: AnthropicMessage[];
} {
  const systemParts: string[] = [];
  const out: AnthropicMessage[] = [];

  for (const m of messages) {
    if (m.role === 'system') {
      if (typeof m.content === 'string' && m.content.length > 0) {
        systemParts.push(m.content);
      }
      continue;
    }

    if (m.role === 'assistant') {
      const blocks: AnthropicContentBlock[] = [];
      if (typeof m.content === 'string' && m.content.length > 0) {
        blocks.push({ type: 'text', text: m.content });
      }
      for (const tc of m.tool_calls ?? []) {
        let input: unknown = {};
        try { input = JSON.parse(tc.function.arguments); } catch { input = tc.function.arguments; }
        blocks.push({ type: 'tool_use', id: tc.id, name: tc.function.name, input });
      }
      if (blocks.length > 0) out.push({ role: 'assistant', content: blocks });
      continue;
    }

    if (m.role === 'tool') {
      const toolUseId = m.tool_call_id ?? '';
      const text = typeof m.content === 'string' ? m.content : '';
      // Tool results must be in a user message
      out.push({
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: toolUseId, content: text }],
      });
      continue;
    }

    // user role
    if (Array.isArray(m.content)) {
      const blocks: AnthropicContentBlock[] = [];
      for (const part of m.content as ContentPart[]) {
        if (part.type === 'text') {
          blocks.push({ type: 'text', text: part.text });
        } else if (part.type === 'image_url') {
          const parsed = dataUrlToBase64(part.image_url.url);
          if (parsed) {
            blocks.push({ type: 'image', source: { type: 'base64', media_type: parsed.mimeType, data: parsed.data } });
          }
        }
      }
      if (blocks.length > 0) out.push({ role: 'user', content: blocks });
    } else {
      const text = typeof m.content === 'string' ? m.content : '';
      if (text.length > 0) out.push({ role: 'user', content: text });
    }
  }

  // Anthropic requires alternating user/assistant turns — merge consecutive
  // same-role messages (can happen when tool results are inserted)
  const merged: AnthropicMessage[] = [];
  for (const msg of out) {
    const last = merged[merged.length - 1];
    if (last && last.role === msg.role) {
      // Append content blocks
      const lastContent: AnthropicContentBlock[] =
        typeof last.content === 'string'
          ? [{ type: 'text', text: last.content }]
          : (last.content as AnthropicContentBlock[]);
      const newContent: AnthropicContentBlock[] =
        typeof msg.content === 'string'
          ? [{ type: 'text', text: msg.content }]
          : (msg.content as AnthropicContentBlock[]);
      last.content = [...lastContent, ...newContent];
    } else {
      merged.push({ ...msg });
    }
  }

  return {
    system: systemParts.length > 0 ? systemParts.join('\n\n') : undefined,
    messages: merged,
  };
}

function toAnthropicTools(tools?: ChatToolDefinition[]): AnthropicTool[] | undefined {
  if (!tools || tools.length === 0) return undefined;
  return tools.map(t => ({
    name: t.function.name,
    description: t.function.description,
    input_schema: (t.function.parameters ?? { type: 'object', properties: {} }) as Record<string, unknown>,
  }));
}

function toAnthropicToolChoice(toolChoice?: ChatToolChoice): Record<string, unknown> | undefined {
  if (!toolChoice) return undefined;
  if (toolChoice === 'none') return { type: 'none' };
  if (toolChoice === 'auto') return { type: 'auto' };
  if (toolChoice === 'required') return { type: 'any' };
  return { type: 'tool', name: toolChoice.function.name };
}

function extractToolCalls(content: AnthropicContentBlock[]): ChatToolCall[] {
  return content
    .filter((b): b is AnthropicToolUseBlock => b.type === 'tool_use')
    .map(b => ({
      id: b.id,
      type: 'function' as const,
      function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) },
    }));
}

function extractText(content: AnthropicContentBlock[]): string | null {
  const text = content
    .filter((b): b is AnthropicTextBlock => b.type === 'text')
    .map(b => b.text)
    .join('');
  return text.length > 0 ? text : null;
}

function toFinishReason(stopReason: AnthropicResponse['stop_reason']): string {
  if (stopReason === 'tool_use') return 'tool_calls';
  if (stopReason === 'max_tokens') return 'length';
  return 'stop';
}

// ── Provider ─────────────────────────────────────────────────────────────────

export class AnthropicProvider extends BaseProvider {
  readonly platform = 'anthropic' as const;
  readonly name = 'Anthropic';

  private headers(apiKey: string): Record<string, string> {
    return {
      'x-api-key': apiKey,
      'anthropic-version': ANTHROPIC_VERSION,
      'content-type': 'application/json',
    };
  }

  async chatCompletion(
    apiKey: string,
    messages: ChatMessage[],
    modelId: string,
    options?: CompletionOptions,
  ): Promise<ChatCompletionResponse> {
    const { system, messages: anthropicMessages } = toAnthropicMessages(messages);

    const body: Record<string, unknown> = {
      model: modelId,
      messages: anthropicMessages,
      max_tokens: options?.max_tokens ?? 8192,
      ...(options?.temperature !== undefined ? { temperature: options.temperature } : {}),
      ...(options?.top_p !== undefined ? { top_p: options.top_p } : {}),
      ...(system ? { system } : {}),
    };
    const tools = toAnthropicTools(options?.tools);
    if (tools) body.tools = tools;
    const toolChoice = toAnthropicToolChoice(options?.tool_choice);
    if (toolChoice) body.tool_choice = toolChoice;

    const res = await this.fetchWithTimeout(`${API_BASE}/messages`, {
      method: 'POST',
      headers: this.headers(apiKey),
      body: JSON.stringify(body),
    }, 60000);

    if (!res.ok) {
      const err = await res.json().catch(() => ({})) as any;
      throw new Error(`Anthropic API error ${res.status}: ${err?.error?.message ?? res.statusText}`);
    }

    const data = await res.json() as AnthropicResponse;
    const toolCalls = extractToolCalls(data.content);
    const text = extractText(data.content);

    const usage: TokenUsage = {
      prompt_tokens: data.usage.input_tokens,
      completion_tokens: data.usage.output_tokens,
      total_tokens: data.usage.input_tokens + data.usage.output_tokens,
    };

    return {
      id: data.id,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model: modelId,
      choices: [{
        index: 0,
        message: {
          role: 'assistant',
          content: text,
          ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
        },
        finish_reason: toFinishReason(data.stop_reason),
      }],
      usage,
      _routed_via: { platform: 'anthropic', model: modelId },
    };
  }

  async *streamChatCompletion(
    apiKey: string,
    messages: ChatMessage[],
    modelId: string,
    options?: CompletionOptions,
  ): AsyncGenerator<ChatCompletionChunk> {
    const { system, messages: anthropicMessages } = toAnthropicMessages(messages);

    const body: Record<string, unknown> = {
      model: modelId,
      messages: anthropicMessages,
      max_tokens: options?.max_tokens ?? 8192,
      stream: true,
      ...(options?.temperature !== undefined ? { temperature: options.temperature } : {}),
      ...(options?.top_p !== undefined ? { top_p: options.top_p } : {}),
      ...(system ? { system } : {}),
    };
    const tools = toAnthropicTools(options?.tools);
    if (tools) body.tools = tools;
    const toolChoice = toAnthropicToolChoice(options?.tool_choice);
    if (toolChoice) body.tool_choice = toolChoice;

    const res = await this.fetchWithTimeout(`${API_BASE}/messages`, {
      method: 'POST',
      headers: this.headers(apiKey),
      body: JSON.stringify(body),
    }, 60000);

    if (!res.ok) {
      const err = await res.json().catch(() => ({})) as any;
      throw new Error(`Anthropic API error ${res.status}: ${err?.error?.message ?? res.statusText}`);
    }

    const reader = res.body?.getReader();
    if (!reader) throw new Error('No response body');

    const decoder = new TextDecoder();
    const id = this.makeId();
    let buffer = '';
    let emittedFinish = false;
    let sawToolCalls = false;

    // Track tool call assembly across deltas
    const toolBlocks: Map<number, { id: string; name: string; argsJson: string }> = new Map();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) continue;
        const raw = trimmed.slice(6);
        if (raw === '[DONE]') continue;

        let event: StreamEvent;
        try { event = JSON.parse(raw) as StreamEvent; } catch { continue; }

        if (event.type === 'content_block_start') {
          const e = event as StreamEventBlockStart;
          if (e.content_block.type === 'tool_use') {
            toolBlocks.set(e.index, { id: e.content_block.id, name: e.content_block.name, argsJson: '' });
            sawToolCalls = true;
          }
        }

        if (event.type === 'content_block_delta') {
          const e = event as StreamEventBlockDelta;
          if (e.delta.type === 'text_delta') {
            yield {
              id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: modelId,
              choices: [{ index: 0, delta: { content: e.delta.text }, finish_reason: null }],
            };
          } else if (e.delta.type === 'input_json_delta') {
            const block = toolBlocks.get(e.index);
            if (block) block.argsJson += e.delta.partial_json;
          }
        }

        if (event.type === 'message_delta') {
          const e = event as StreamEventMessageDelta;
          // Flush any accumulated tool calls
          if (toolBlocks.size > 0) {
            const calls: ChatToolCall[] = [];
            for (const [, block] of toolBlocks) {
              calls.push({ id: block.id, type: 'function', function: { name: block.name, arguments: block.argsJson } });
            }
            toolBlocks.clear();
            yield {
              id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: modelId,
              choices: [{ index: 0, delta: { tool_calls: calls }, finish_reason: null }],
            };
          }
          if (!emittedFinish) {
            emittedFinish = true;
            const stopReason = e.delta.stop_reason;
            const finishReason = stopReason === 'tool_use' ? 'tool_calls' : stopReason === 'max_tokens' ? 'length' : 'stop';
            yield {
              id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: modelId,
              choices: [{ index: 0, delta: {}, finish_reason: finishReason }],
            };
          }
        }
      }
    }

    if (!emittedFinish) {
      yield {
        id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: modelId,
        choices: [{ index: 0, delta: {}, finish_reason: sawToolCalls ? 'tool_calls' : 'stop' }],
      };
    }
  }

  async validateKey(apiKey: string): Promise<boolean> {
    const res = await this.fetchWithTimeout(
      `${API_BASE}/models`,
      { method: 'GET', headers: this.headers(apiKey) },
      10000,
    );
    return res.status !== 401 && res.status !== 403;
  }
}
