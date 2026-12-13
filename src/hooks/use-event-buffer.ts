import { useRef, useCallback, useEffect } from 'react';

type BufferedEvent = { created_at?: string; data?: unknown };

/** Drain events immediately, including events added by a running handler. */
const useEventBuffer = (eventHandler: (data: unknown) => void) => {
    const queue = useRef<BufferedEvent[]>([]);
    const processing = useRef(false);
    const active = useRef(false);
    const handler = useRef(eventHandler);
    useEffect(() => { handler.current = eventHandler; }, [eventHandler]);

    const clearEvents = useCallback(() => { queue.current = []; }, []);

    const addEvent = useCallback((event: BufferedEvent) => {
        if (!active.current || !event || event.data == null) return;
        queue.current.push(event);
        if (processing.current) return;
        processing.current = true;
        try {
            while (active.current && queue.current.length) {
                queue.current.sort((a, b) => (Date.parse(a.created_at ?? '') || 0) - (Date.parse(b.created_at ?? '') || 0));
                const next = queue.current.shift();
                try {
                    handler.current(next.data);
                } catch (error) {
                    console.warn('Tracking event handler failed:', error);
                }
            }
        } finally {
            processing.current = false;
        }
    }, []);

    useEffect(() => {
        active.current = true;
        return () => { active.current = false; clearEvents(); };
    }, [clearEvents]);

    return { addEvent, clearEvents };
};

export default useEventBuffer;
