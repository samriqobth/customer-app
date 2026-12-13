import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import useEventBuffer from '../../src/hooks/use-event-buffer';

(globalThis).IS_REACT_ACT_ENVIRONMENT = true;
let api;
function Probe({handler}) {
    api = useEventBuffer(handler);
    return null;
}
let tree;
beforeEach(() => { jest.useFakeTimers(); });
afterEach(async () => {
    if (tree) await act(async () => tree.unmount());
    tree = null;
    jest.useRealTimers();
    jest.restoreAllMocks();
});

test('invalid events are ignored, errors do not stall the queue, and callbacks update', async () => {
    const first = jest.fn(() => { throw new Error('fixture'); });
    const next = jest.fn();
    jest.spyOn(console,'warn').mockImplementation(() => {});
    await act(async () => { tree = TestRenderer.create(<Probe handler={first}/>); });
    api.addEvent(null); api.addEvent({});
    api.addEvent({data:{heading:10}});
    expect(first).toHaveBeenCalledTimes(1);
    await act(async () => tree.update(<Probe handler={next}/>));
    api.addEvent({data:{heading:20}});
    expect(next).toHaveBeenCalledWith({heading:20});
});
test('clear removes reentrant queued events and unmount prevents further work', async () => {
    const handler = jest.fn(data => {
        if (data===1) { api.addEvent({data:2}); api.clearEvents(); }
    });
    await act(async () => { tree = TestRenderer.create(<Probe handler={handler}/>); });
    api.addEvent({data:1});
    expect(handler.mock.calls).toEqual([[1]]);
    await act(async () => tree.unmount()); tree = null;
    api.addEvent({data:3});
    expect(handler).toHaveBeenCalledTimes(1);
});
