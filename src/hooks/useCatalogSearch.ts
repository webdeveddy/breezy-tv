import { useEffect, useRef, useState } from 'react';
import type { SearchIndexItem } from '../workers/catalogWorker';

export function useCatalogSearch(
  items: SearchIndexItem[],
  query: string,
  filter: string
): { matchedIds: string[]; isFiltering: boolean } {
  const [matchedIds, setMatchedIds] = useState<string[]>(() => items.map((i) => i.id));
  const [isFiltering, setIsFiltering] = useState(false);
  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    let worker: Worker | null = null;
    try {
      worker = new Worker(new URL('../workers/catalogWorker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (event: MessageEvent<{ type: string; requestId: number; matchedIds?: string[] }>) => {
        if (event.data.type === 'SEARCH_RESULT' && event.data.requestId === requestIdRef.current) {
          setMatchedIds(event.data.matchedIds ?? []);
          setIsFiltering(false);
        }
      };
      workerRef.current = worker;
    } catch {
      workerRef.current = null;
    }

    return () => {
      worker?.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const reqId = ++requestIdRef.current;
    setIsFiltering(true);

    const timer = window.setTimeout(() => {
      if (workerRef.current) {
        workerRef.current.postMessage({
          type: 'SEARCH',
          requestId: reqId,
          items,
          query,
          filter,
        });
      } else {
        const q = query.trim().toLowerCase();
        const next = items
          .filter((item) => {
            const filterOk = filter === 'All' || item.filterKey === filter;
            const queryOk =
              !q ||
              item.title.toLowerCase().includes(q) ||
              item.meta.toLowerCase().includes(q) ||
              item.keywords.toLowerCase().includes(q);
            return filterOk && queryOk;
          })
          .map((item) => item.id);
        setMatchedIds(next);
        setIsFiltering(false);
      }
    }, 65);

    return () => window.clearTimeout(timer);
  }, [items, query, filter]);

  return { matchedIds, isFiltering };
}
