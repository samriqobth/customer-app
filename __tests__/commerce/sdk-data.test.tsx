import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { useSdkData } from '../../src/hooks/use-sdk-data';

const mockWrites = jest.fn();
const mockCache: Record<string, unknown> = { first: ['cached-a'], second: ['cached-b'] };
jest.mock('../../src/hooks/use-storage', () => {
    const React = require('react');
    return {
        __esModule: true,
        default: function useMockStorage(key: string, fallback: unknown) {
            const [value,setValue] = React.useState(mockCache[key] ?? fallback);
            const fallbackRef = React.useRef(fallback);
            fallbackRef.current = fallback;
            React.useEffect(()=>{setValue(mockCache[key] ?? fallbackRef.current);},[key]);
            return [value,(next: unknown)=>{mockWrites(key,next);mockCache[key]=next;setValue(next);}];
        },
    };
},{virtual:true});
jest.mock('../../src/utils',()=>({restoreSdkInstance:(data:unknown)=>data}));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;

const client = { id:'client' };
let result: ReturnType<typeof useSdkData<typeof client,string[]>>;
function Probe({cacheKey,load,dep=0}:{cacheKey:string|null;load:()=>Promise<string[]>;dep?:number}) {
    result=useSdkData(client,load,{persistKey:cacheKey,dependencies:[dep],defaultValue:[]});
    return null;
}
beforeEach(()=>{mockWrites.mockClear();mockCache.first=['cached-a'];mockCache.second=['cached-b'];});

test('a late response cannot overwrite the current store or its cache',async()=>{
    let first!:(value:string[])=>void;
    let second!:(value:string[])=>void;
    const a=()=>new Promise<string[]>(r=>{first=r;});
    const b=()=>new Promise<string[]>(r=>{second=r;});
    let tree:TestRenderer.ReactTestRenderer;
    await act(async()=>{tree=TestRenderer.create(<Probe cacheKey="first" load={a}/>);});
    expect(result.data).toEqual(['cached-a']);
    await act(async()=>tree!.update(<Probe cacheKey="second" load={b}/>));
    expect(result.data).toEqual(['cached-b']);
    await act(async()=>first(['stale-a']));
    expect(mockWrites).not.toHaveBeenCalled();
    expect(result.data).toEqual(['cached-b']);
    await act(async()=>second(['fresh-b']));
    expect(mockWrites).toHaveBeenCalledWith('second',['fresh-b']);
    expect(result.data).toEqual(['fresh-b']);
    await act(async()=>tree!.unmount());
});

test('memory-only and persisted modes can change without conditional hooks or dummy writes',async()=>{
    let tree:TestRenderer.ReactTestRenderer;
    const load=jest.fn(async()=>['memory']);
    await act(async()=>{tree=TestRenderer.create(<Probe cacheKey={null} load={load}/>);});
    expect(result.data).toEqual(['memory']);
    expect(mockWrites).not.toHaveBeenCalled();
    await act(async()=>tree!.update(<Probe cacheKey="first" load={async()=>['persisted']}/>));
    expect(result.data).toEqual(['persisted']);
    expect(mockWrites.mock.calls).toEqual([['first',['persisted']]]);
    await act(async()=>tree!.unmount());
});

test('unmount prevents late writes',async()=>{
    let finish!:(value:string[])=>void;
    let tree:TestRenderer.ReactTestRenderer;
    await act(async()=>{tree=TestRenderer.create(<Probe cacheKey="first" load={()=>new Promise(r=>{finish=r;})}/>);});
    await act(async()=>tree!.unmount());
    await act(async()=>finish(['late']));
    expect(mockWrites).not.toHaveBeenCalled();
});
