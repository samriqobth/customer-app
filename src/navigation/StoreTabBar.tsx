import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useLanguage } from '../contexts/LanguageContext';
import { config } from '../utils';
import { uppercase } from '../utils/format';
import { TabBar } from '../ui';

type TabOverrides = Record<string, { label?: string }>;
const LABELS = {
    StoreHomeTab: ['HOME', 'Home'],
    StoreSearchTab: ['SEARCH', 'Search'],
    StoreMapTab: ['MAP', 'Map'],
    StoreCartTab: ['CART', 'Cart'],
    StoreProfileTab: ['PROFILE', 'Profile'],
    StoreFoodTruckTab: ['FOOD_TRUCK', 'Trucks'],
} as const;

/** Resolve localized labels at render time, not in navigator option callbacks. */
export function StoreTabBar({ foodTrucksHome, overrides, ...props }: BottomTabBarProps & { foodTrucksHome: boolean; overrides: TabOverrides }) {
    const { t, locale } = useLanguage();
    const descriptors = { ...props.descriptors };
    for (const route of props.state.routes) {
        const descriptor = descriptors[route.key];
        const override = overrides[route.name]?.label;
        const standard = foodTrucksHome && route.name === 'StoreHomeTab' ? LABELS.StoreFoodTruckTab : LABELS[route.name as keyof typeof LABELS];
        const label = override
            ? t(override, { defaultValue: override })
            : standard
              ? config(`STORE_${standard[0]}_TAB_LABEL_${uppercase(locale)}`, t(`tabs.${standard[1]}`))
              : undefined;
        if (label !== undefined) descriptors[route.key] = { ...descriptor, options: { ...descriptor.options, tabBarLabel: label } };
    }
    return <TabBar {...props} descriptors={descriptors} />;
}
