import useStorefront from './use-storefront';
import { useSdkData } from './use-sdk-data';

const useStorefrontData = (sdkMethod, onDataLoaded, options = {}) => {
    const { storefront } = useStorefront();
    return useSdkData(storefront, sdkMethod, onDataLoaded, options);
};

export default useStorefrontData;
