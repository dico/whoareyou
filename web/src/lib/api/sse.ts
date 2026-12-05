// A small Server-Sent Events parser for fetch streams. EventSource cannot
// send the Authorization header, so realtime.ts reads the stream itself.
// Handles what /api/events sends: `data:` lines, `: comments`, `retry:`;
// messages end with a blank line, and chunks may split anywhere.

/** Returns push(chunk); calls onData with each complete message's data. */
export function createSseParser(onData: (data: string) => void): (chunk: string) => void {
  let buffer = '';
  return (chunk) => {
    buffer += chunk.replace(/\r\n?/g, '\n');
    let end: number;
    while ((end = buffer.indexOf('\n\n')) >= 0) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const data = block
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(line.startsWith('data: ') ? 6 : 5));
      if (data.length) onData(data.join('\n'));
    }
  };
}
