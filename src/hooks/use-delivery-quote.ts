import { useEffect, useState } from 'react';
import type { Place } from '@fleetbase/sdk';
import { DeliveryServiceQuote } from '@fleetbase/storefront';
import { getServiceQuote } from '../utils/checkout';
import { readPlaceCoordinates } from '../network/map';
import { unavailableItemsFromError, type UnavailableItem } from '../commerce/checkout-capture';

type QuoteInputs = {
    cartId: string | null;
    cartContents: string;
    customerId: string | null;
    origin: string | string[] | null;
    location: Place | null;
    pickup: boolean;
    setUnavailableItems: (items: UnavailableItem[] | null) => void;
};

type QuoteResult = { key: string; quote: DeliveryServiceQuote | null; amount: number | null; unavailable: boolean };

/** Every gateway uses the same quote identity. A previous address/cart quote is never payable. */
export default function useDeliveryQuote({ cartId, cartContents, customerId, origin, location, pickup, setUnavailableItems }: QuoteInputs) {
    const coordinates = readPlaceCoordinates(location)?.join(',') ?? null;
    const destination = location?.isSaved && location.id ? location.id : coordinates;
    const key = !pickup && cartId && destination ? JSON.stringify([cartId, cartContents, customerId, origin, destination, coordinates]) : null;
    const [result, setResult] = useState<QuoteResult | null>(null);

    useEffect(() => {
        setResult(null);
        setUnavailableItems(null);
        if (!key || !destination || !cartId) return;

        let active = true;
        const load = async () => {
            try {
                const quote = await getServiceQuote(origin, destination, cartId);
                if (!(quote instanceof DeliveryServiceQuote) || !quote.id) throw new Error('Invalid delivery quote response');
                const rawAmount = quote.getAttribute('amount');
                const amount = typeof rawAmount === 'number' || (typeof rawAmount === 'string' && /^\d+$/.test(rawAmount)) ? Number(rawAmount) : NaN;
                if (!Number.isSafeInteger(amount) || amount < 0) throw new Error('Invalid delivery quote amount');
                if (active) setResult({ key, quote, amount, unavailable: false });
            } catch (error) {
                if (active) {
                    setResult({ key, quote: null, amount: null, unavailable: true });
                    setUnavailableItems(unavailableItemsFromError(error));
                }
            }
        };
        load();
        return () => { active = false; };
    }, [key, destination, cartId, origin, setUnavailableItems]);

    return {
        serviceQuote: key && result?.key === key ? result.quote : null,
        serviceQuoteAmount: key && result?.key === key ? result.amount : null,
        isServiceQuoteUnavailable: (!pickup && !!location && !destination) || (key !== null && result?.key === key && result.unavailable),
    };
}
