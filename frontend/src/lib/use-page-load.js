import { useEffect } from 'react';

// Cancel in-flight work when the page or the signed-in account changes.
export function usePageLoad(load) {
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);
}
