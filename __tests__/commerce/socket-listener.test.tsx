import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import useSocketClusterClient from '../../src/hooks/use-socket-cluster-client';

const StreamDemux = require('stream-demux');
const demux = new StreamDemux();
const channel = 'order.fixture';
const mockSocket = { unsubscribe: jest.fn() };
const mockSubscribe = jest.fn(async () => demux.stream(channel));
const mockClose = jest.fn(async () => { demux.close(channel); });
const mockKill = jest.fn(async () => { demux.kill(channel); });
jest.mock('../../src/contexts/SocketClusterContext', () => ({
    useSocketCluster: () => ({ socket: mockSocket, subscribeChannel: mockSubscribe, closeChannel: mockClose, killChannel: mockKill })
}), { virtual: true });
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

test('two consumers share subscription ownership and release independently', async () => {
    let a!: ReturnType<typeof useSocketClusterClient>;
    let b!: ReturnType<typeof useSocketClusterClient>;
    function First() { a = useSocketClusterClient(); return null; }
    function Second() { b = useSocketClusterClient(); return null; }
    let root!: TestRenderer.ReactTestRenderer;
    await act(async () => { root = TestRenderer.create(<><First/><Second/></>); });
    const first = jest.fn();
    const second = jest.fn();
    const one = await a.listen(channel, first);
    const two = await b.listen(channel, second);
    expect(one).not.toBeNull();
    expect(two).not.toBeNull();
    demux.write(channel, { data: 1 });
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    await one!.stop();
    await one!.stop();
    expect(mockSocket.unsubscribe).not.toHaveBeenCalled();
    expect(mockClose).not.toHaveBeenCalled();
    demux.write(channel, { data: 2 });
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(2);
    await two!.stop();
    expect(mockSocket.unsubscribe).toHaveBeenCalledTimes(1);
    expect(mockClose).toHaveBeenCalledTimes(1);
    expect(demux.getConsumerStatsList(channel)).toHaveLength(0);
    await act(async () => root.unmount());
});
