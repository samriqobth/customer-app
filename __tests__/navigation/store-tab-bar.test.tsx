import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { StoreTabBar } from '../../src/navigation/StoreTabBar';
import { TabBar } from '../../src/ui';

let mockLocale = 'en';
jest.mock('../../src/contexts/LanguageContext', () => ({ useLanguage: () => ({ locale: mockLocale, t: (key: string) => mockLocale + ':' + key }) }));
jest.mock('../../src/utils', () => ({ config: (key: string, fallback: string) => key === 'STORE_CART_TAB_LABEL_AR' ? 'custom-cart-ar' : fallback }));
jest.mock('../../src/utils/format', () => ({ uppercase: (value: string) => value.toUpperCase() }));
jest.mock('../../src/ui', () => ({ TabBar: () => null }));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

test('localized labels follow locale, food-truck mode, brand overrides and custom tabs', async () => {
    const names = ['StoreHomeTab','StoreCartTab','StoreProfileTab','CustomTab'];
    const customLabel = () => null;
    const descriptors = Object.fromEntries(names.map(name => [name, {options:{tabBarLabel: name === 'CustomTab' ? customLabel : 'original'}}]));
    const props = {state:{routes:names.map(name=>({key:name,name}))}, descriptors, navigation:{}} as unknown as React.ComponentProps<typeof StoreTabBar>;
    let tree: TestRenderer.ReactTestRenderer;
    const render = (foodTrucksHome: boolean) => <StoreTabBar {...props} foodTrucksHome={foodTrucksHome} overrides={{StoreProfileTab:{label:'brand.profile'}}} />;
    await act(async () => { tree = TestRenderer.create(render(false)); });
    try {
        let labels = tree!.root.findByType(TabBar).props.descriptors;
        expect(labels.StoreHomeTab.options.tabBarLabel).toBe('en:tabs.Home');
        expect(labels.StoreProfileTab.options.tabBarLabel).toBe('en:brand.profile');
        expect(labels.CustomTab.options.tabBarLabel).toBe(customLabel);
        mockLocale = 'ar';
        await act(async () => tree!.update(render(true)));
        labels = tree!.root.findByType(TabBar).props.descriptors;
        expect(labels.StoreHomeTab.options.tabBarLabel).toBe('ar:tabs.Trucks');
        expect(labels.StoreCartTab.options.tabBarLabel).toBe('custom-cart-ar');
        expect(labels.StoreProfileTab.options.tabBarLabel).toBe('ar:brand.profile');
        expect(descriptors.StoreHomeTab.options.tabBarLabel).toBe('original');
    } finally {
        await act(async () => tree!.unmount());
    }
});
