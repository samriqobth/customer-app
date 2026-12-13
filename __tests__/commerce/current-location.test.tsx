import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Place } from '@fleetbase/sdk';
import useCurrentLocation from '../../src/hooks/use-current-location';

const home = {id:'place_home',location:{type:'Point',coordinates:[44.2,15.25]}};
const work = {id:'place_work',location:{type:'Point',coordinates:[44.3,15.3]}};
const mockStorage: Record<string,unknown> = {};
const mockSave = jest.fn();
const mockFetch = jest.fn();
const mockLive = jest.fn();
const mockDefaultAddress = jest.fn();
const mockAuth = {isAuthenticated:true,customer:{id:'customer_fixture'},getDefaultAddress:mockDefaultAddress,updateCustomerLocation:mockSave};
jest.mock('../../src/contexts/AuthContext',()=>({useAuth:()=>mockAuth}),{virtual:true});
jest.mock('../../src/hooks/use-storage',()=>{
    const React = require('react');
    return {__esModule:true, default:function useMockStorage(key:string,initial:unknown){
        const [value,setValue]=React.useState(mockStorage[key]??initial);
        const write=React.useCallback((next:unknown)=>{mockStorage[key]=next;setValue(next);},[key]);
        return [value,write];
    },storage:{getMap:(key:string)=>mockStorage[key]}};
},{virtual:true});
jest.mock('../../src/utils/location',()=>{
    const { Place: ActualPlace } = jest.requireActual('@fleetbase/sdk');
    return {
    getCurrentLocation:()=>mockFetch(),
    getLiveLocation:()=>mockLive(),
    getLastKnownPosition:()=>[0,0],
    restoreFleetbasePlace:(value:unknown)=>value instanceof ActualPlace?value:value&&typeof value==='object'?new ActualPlace(value):null,
    };
});
jest.mock('react-native-event-listeners',()=>({EventRegister:{emit:jest.fn()}}));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
let result:ReturnType<typeof useCurrentLocation>;
function Probe(){result=useCurrentLocation();return null;}
let tree:TestRenderer.ReactTestRenderer;
beforeEach(()=>{
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockStorage._current_location=home;
    mockStorage._live_location=null;
    mockAuth.isAuthenticated=true;
    mockFetch.mockResolvedValue(null);
    mockLive.mockResolvedValue(null);
    mockDefaultAddress.mockReturnValue(null);
    mockSave.mockResolvedValue(undefined);
});
afterEach(async()=>{if(tree)await act(async()=>tree.unmount());jest.useRealTimers();});
async function mount(){await act(async()=>{tree=TestRenderer.create(<Probe/>);});}

test('an authenticated selection is not persisted until the server accepts it',async()=>{
    await mount();
    let resolve!:()=>void;
    mockSave.mockReturnValueOnce(new Promise<void>(r=>{resolve=r;}));
    let pending:Promise<Place>;
    await act(async()=>{pending=result.updateDefaultLocationPromise(work);});
    expect(mockStorage._current_location).toEqual(home);
    expect(mockSave).toHaveBeenCalledTimes(1);
    await act(async()=>{resolve();await pending;});
    expect(result.currentLocation.id).toBe('place_work');
    expect(result.getCurrentLocationCoordinates()).toEqual([15.3,44.3]);
});
test('server refusal rejects and preserves the previous delivery address',async()=>{
    await mount();
    mockSave.mockRejectedValueOnce(new Error('refused'));
    await act(async()=>{await expect(result.updateDefaultLocationPromise(work)).rejects.toThrow('refused');});
    expect(result.currentLocation.id).toBe('place_home');
    expect(mockStorage._current_location).toEqual(home);
});
test('invalid coordinates are not persisted or sent to the server',async()=>{
    await mount();
    await act(async()=>{await expect(result.updateDefaultLocation({id:'invalid',location:{type:'Point',coordinates:[200,100]}})).rejects.toThrow('valid place');});
    expect(mockSave).not.toHaveBeenCalled();
    expect(mockStorage._current_location).toEqual(home);
});
test('late GPS result cannot replace an explicitly chosen delivery address',async()=>{
    mockStorage._current_location=null;
    mockAuth.isAuthenticated=false;
    let complete!:(place:Place)=>void;
    mockFetch.mockReturnValueOnce(new Promise<Place>(r=>{complete=r;}));
    await mount();
    await act(async()=>{await result.updateCurrentLocation(work);});
    await act(async()=>{complete(new Place(home));});
    expect(result.currentLocation.id).toBe('place_work');
    expect(mockSave).not.toHaveBeenCalled();
});
