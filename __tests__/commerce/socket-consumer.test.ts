import { consumeAsyncIterator } from '../../src/utils/consume-async-iterator';

test('two real demux consumers are independent; cancel removes only its own consumer', async () => {
    const StreamDemux = require('stream-demux');
    const demux = new StreamDemux();
    const stream = demux.stream('order.fixture');
    const received: number[] = [];
    const second: number[] = [];
    const consumer = stream.createConsumer();
    const spy = jest.spyOn(consumer, 'kill');
    const stopA = consumeAsyncIterator<number>(consumer, value => received.push(value));
    const stopB = consumeAsyncIterator<number>(stream, value => second.push(value));
    const tick = () => new Promise<void>(resolve => setImmediate(resolve));
    demux.write('order.fixture',1);
    await tick();
    expect(received).toEqual([1]);
    expect(second).toEqual([1]);
    stopA();stopA();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(demux.getConsumerStatsList('order.fixture')).toHaveLength(1);
    demux.write('order.fixture',2);
    await tick();
    expect(received).toEqual([1]);
    expect(second).toEqual([1,2]);
    stopB();
    expect(demux.getConsumerStatsList('order.fixture')).toHaveLength(0);
});

test('a failed callback does not stop the stream or produce an unhandled rejection',async()=>{
    const report=jest.fn();
    const values:number[]=[];
    async function* source(){yield 1;yield 2;}
    consumeAsyncIterator(source(),async value=>{
        if(value===1)throw new Error('fixture');
        values.push(value);
    },report);
    await new Promise<void>(resolve=>setImmediate(resolve));
    expect(report).toHaveBeenCalledTimes(1);
    expect(values).toEqual([2]);
});
