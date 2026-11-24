import { describe, expect, it } from 'vitest';
import { createSseParser, interpretExplainEvent } from '../sse';

describe('createSseParser', () => {
  it('parses complete events with default and named types', () => {
    const p = createSseParser();
    const events = p.push('data: hello\n\nevent: done\ndata: {"text":"Hi","source":"llm"}\n\n');
    expect(events).toEqual([
      { event: 'message', data: 'hello' },
      { event: 'done', data: '{"text":"Hi","source":"llm"}' },
    ]);
  });

  it('handles events split across chunks, including mid-line and mid-CRLF', () => {
    const p = createSseParser();
    expect(p.push('da')).toEqual([]);
    expect(p.push('ta: one\r')).toEqual([]);
    expect(p.push('\n\r\ndata: tw')).toEqual([{ event: 'message', data: 'one' }]);
    expect(p.push('o\n\n')).toEqual([{ event: 'message', data: 'two' }]);
  });

  it('joins multi-line data, ignores comments and unknown fields, keeps ids', () => {
    const p = createSseParser();
    const events = p.push(': keep-alive\nid: 7\nretry: 100\ndata: a\ndata:b\nfoo: bar\n\n');
    expect(events).toEqual([{ event: 'message', data: 'a\nb', id: '7' }]);
  });

  it('does not dispatch an event with no data lines', () => {
    const p = createSseParser();
    expect(p.push('event: ping\n\n')).toEqual([]);
  });

  it('flush() emits a trailing event without the final blank line', () => {
    const p = createSseParser();
    expect(p.push('data: last')).toEqual([]);
    expect(p.flush()).toEqual([{ event: 'message', data: 'last' }]);
    expect(p.flush()).toEqual([]);
  });

  it('handles lone CR line endings', () => {
    const p = createSseParser();
    // The final '\r' could be half of a '\r\n', so it is held until more data or flush().
    expect(p.push('data: x\r\rdata: y\r\r')).toEqual([{ event: 'message', data: 'x' }]);
    expect(p.flush()).toEqual([{ event: 'message', data: 'y' }]);
  });
});

describe('interpretExplainEvent', () => {
  const ev = (data: string, event = 'message') => ({ event, data });

  it('reads JSON and plain-text tokens', () => {
    expect(interpretExplainEvent(ev('{"text":"Moved "}'))).toEqual({ kind: 'token', text: 'Moved ' });
    expect(interpretExplainEvent(ev('{"token":"two"}'))).toEqual({ kind: 'token', text: 'two' });
    expect(interpretExplainEvent(ev('{"delta":"x"}'))).toEqual({ kind: 'token', text: 'x' });
    expect(interpretExplainEvent(ev('plain words'))).toEqual({ kind: 'token', text: 'plain words' });
  });

  it('recognises the final JSON by source or by event name', () => {
    expect(interpretExplainEvent(ev('{"text":" Done. ","source":"llm"}'))).toEqual({
      kind: 'final',
      response: { text: 'Done.', source: 'llm' },
    });
    expect(interpretExplainEvent(ev('{"text":"T","source":"template"}'))).toEqual({
      kind: 'final',
      response: { text: 'T', source: 'template' },
    });
    expect(interpretExplainEvent(ev('{"text":"Final"}', 'done'))).toEqual({
      kind: 'final',
      response: { text: 'Final', source: 'llm' },
    });
  });

  it('reports errors and ignores [DONE] and empty data', () => {
    expect(interpretExplainEvent(ev('boom', 'error'))).toEqual({ kind: 'error', message: 'boom' });
    expect(interpretExplainEvent(ev('{"error":"bad"}'))).toEqual({ kind: 'error', message: 'bad' });
    expect(interpretExplainEvent(ev('[DONE]'))).toEqual({ kind: 'ignore' });
    expect(interpretExplainEvent(ev(''))).toEqual({ kind: 'ignore' });
  });

  it('carries the wellbeing flag only when it is true', () => {
    expect(interpretExplainEvent(ev('{"text":"Done.","source":"llm","wellbeing":true}'))).toEqual({
      kind: 'final',
      response: { text: 'Done.', source: 'llm' },
      wellbeing: true,
    });
    expect(interpretExplainEvent(ev('{"wellbeing":true}', 'done'))).toEqual({ kind: 'ignore', wellbeing: true });
    expect(interpretExplainEvent(ev('{"text":"Done.","source":"llm","wellbeing":"yes"}'))).not.toHaveProperty('wellbeing');
  });
});
