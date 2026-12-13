type StreamSource<T> = AsyncIterable<T> | AsyncIterator<T>;
type CancellableIterator<T> = AsyncIterator<T> & { kill?: () => void };

/** Own exactly one consumer; cancel even while next() is pending. */
export function consumeAsyncIterator<T>(source: StreamSource<T>, onData?: (value: T) => unknown, onError?: (error: unknown) => void) {
    const iterator: CancellableIterator<T> = Symbol.asyncIterator in source ? source[Symbol.asyncIterator]() : source;
    let canceled = false;
    const report = (error: unknown) => {
        if (onError) {
            try { onError(error); } catch (failure) { console.warn('Socket error handler failed:', failure); }
        } else console.warn('Socket stream failed:', error);
    };
    const cancel = () => {
        if (canceled) return;
        canceled = true;
        try {
            // SocketCluster Consumer.return() removes registration but leaves a pending next() asleep.
            // kill() wakes that consumer without affecting the other consumers of the channel.
            if (iterator.kill) iterator.kill();
            else if (iterator.return) Promise.resolve(iterator.return()).catch(report);
        } catch (error) { report(error); }
    };
    const consume = async () => {
        try {
            while (!canceled) {
                const { value, done } = await iterator.next();
                if (canceled || done) break;
                try { await onData?.(value); } catch (error) { if (!canceled) report(error); }
            }
        } catch (error) {
            if (!canceled) report(error);
        } finally { cancel(); }
    };
    void consume();
    return cancel;
}
