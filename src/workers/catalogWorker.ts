export interface SearchIndexItem {
  id: string;
  title: string;
  filterKey: string;
  meta: string;
  keywords: string;
}

export interface ParsedM3uChannel {
  id: string;
  name: string;
  group: string;
  streamUrl: string;
}

type WorkerRequest =
  | {
      type: 'SEARCH';
      requestId: number;
      items: SearchIndexItem[];
      query: string;
      filter: string;
    }
  | {
      type: 'PARSE_M3U';
      requestId: number;
      content: string;
    };

function parseM3uPlaylist(content: string): ParsedM3uChannel[] {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const parsed: ParsedM3uChannel[] = [];
  let pendingName = '';
  let pendingGroup = 'Custom';

  for (const line of lines) {
    if (line.startsWith('#EXTINF:')) {
      const groupMatch = line.match(/group-title="([^"]+)"/i);
      pendingGroup = groupMatch ? groupMatch[1] : 'Custom';
      const commaIdx = line.lastIndexOf(',');
      pendingName = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : 'Live Stream';
    } else if (!line.startsWith('#') && /^https?:\/\//i.test(line)) {
      parsed.push({
        id: `custom-${parsed.length + 1}`,
        name: pendingName || `Stream ${parsed.length + 1}`,
        group: pendingGroup,
        streamUrl: line,
      });
      pendingName = '';
      pendingGroup = 'Custom';
    }
  }
  return parsed;
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  if (msg.type === 'SEARCH') {
    const q = msg.query.trim().toLowerCase();
    const filter = msg.filter;
    const matchedIds: string[] = [];

    for (const item of msg.items) {
      const filterOk = filter === 'All' || item.filterKey === filter;
      if (!filterOk) continue;

      if (!q) {
        matchedIds.push(item.id);
        continue;
      }

      if (
        item.title.toLowerCase().includes(q) ||
        item.meta.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q)
      ) {
        matchedIds.push(item.id);
      }
    }

    self.postMessage({
      type: 'SEARCH_RESULT',
      requestId: msg.requestId,
      matchedIds,
    });
    return;
  }

  if (msg.type === 'PARSE_M3U') {
    const channels = parseM3uPlaylist(msg.content);
    self.postMessage({
      type: 'M3U_RESULT',
      requestId: msg.requestId,
      channels,
    });
  }
};
