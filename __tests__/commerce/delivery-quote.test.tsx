import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Place } from '@fleetbase/sdk';
import { DeliveryServiceQuote } from '@fleetbase/storefront';
import useDeliveryQuote from '../../src/hooks/use-delivery-quote';

const mockQuote = jest.fn();
jest.mock('../../src/utils/checkout',()=>({getServiceQuote:(...args:unknown[])=>mockQuote(...args)}));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
const setUnavailableItems=jest.fn();
const home=new Place({id:'place_home',created_at:'2026-01-01',location:{type:'Point',coordinates:[44.2,15.25]}});
const moved=new Place({id:'place_home',created_at:'2026-01-01',location:{type:'Point',coordinates:[44.3,15.3]}});
const work=new Place({id:'place_work',created_at:'2026-01-01',location:{type:'Point',coordinates:[44.4,15.4]}});
const quote=(id:string)=>new DeliveryServiceQuote({id,amount:1000});
let result:ReturnType<typeof useDeliveryQuote>;
function Probe({location=home,pickup=false,cartContents='[]',customerId='fixture'}:{location?:Place|null;pickup?:boolean;cartContents?:string;customerId?:string}){
    result=useDeliveryQuote({cartId:'cart_fixture',cartContents,customerId,origin:'store_location_fixture',location,pickup,setUnavailableItems});
    return null;
}
let tree:TestRenderer.ReactTestRenderer;
beforeEach(()=>{jest.clearAllMocks();});
afterEach(async()=>{if(tree)await act(async()=>tree.unmount());});
test('an edited address with the same id immediately invalidates its previous quote',async()=>{
    mockQuote.mockResolvedValueOnce(quote('quote_a'));
    await act(async()=>{tree=TestRenderer.create(<Probe/>);});
    expect(result.serviceQuote?.id).toBe('quote_a');
    let finish!:(value:DeliveryServiceQuote)=>void;
    mockQuote.mockReturnValueOnce(new Promise(r=>{finish=r;}));
    await act(async()=>tree.update(<Probe location={moved}/>));
    expect(result.serviceQuote).toBeNull();
    expect(mockQuote).toHaveBeenCalledTimes(2);
    await act(async()=>{finish(quote('quote_b'));});
    expect(result.serviceQuote?.id).toBe('quote_b');
});
test('late responses for another location cannot replace the current quote',async()=>{
    let finish!:(value:DeliveryServiceQuote)=>void;
    mockQuote.mockReturnValueOnce(new Promise(r=>{finish=r;}));
    await act(async()=>{tree=TestRenderer.create(<Probe/>);});
    mockQuote.mockResolvedValueOnce(quote('quote_work'));
    await act(async()=>tree.update(<Probe location={work}/>));
    await act(async()=>{finish(quote('quote_old'));});
    expect(result.serviceQuote?.id).toBe('quote_work');
    await act(async()=>tree.update(<Probe location={work} pickup/>));
    expect(result.serviceQuote).toBeNull();
});
test('unknown location is not replaced by a configured map centre',async()=>{
    await act(async()=>{tree=TestRenderer.create(<Probe location={new Place({})}/>);});
    expect(mockQuote).not.toHaveBeenCalled();
    expect(result.isServiceQuoteUnavailable).toBe(true);
    expect(result.serviceQuote).toBeNull();
});
test('a real unsaved location uses the API latitude,longitude contract',async()=>{
    mockQuote.mockResolvedValueOnce(quote('quote_pin'));
    await act(async()=>{tree=TestRenderer.create(<Probe location={new Place({location:{type:'Point',coordinates:[44.2,15.25]}})}/>);});
    expect(mockQuote).toHaveBeenCalledWith('store_location_fixture','15.25,44.2','cart_fixture');
    expect(result.serviceQuote?.id).toBe('quote_pin');
});

test('rejects malformed quote amounts rather than charging a fabricated total',async()=>{
    mockQuote.mockResolvedValueOnce(new DeliveryServiceQuote({id:'quote_bad',amount:'invalid'}));
    await act(async()=>{tree=TestRenderer.create(<Probe/>);});
    expect(result.serviceQuote).toBeNull();
    expect(result.serviceQuoteAmount).toBeNull();
    expect(result.isServiceQuoteUnavailable).toBe(true);
});
