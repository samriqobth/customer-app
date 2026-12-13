import useFleetbase from './use-fleetbase';
import { useSdkData } from './use-sdk-data';

const useFleetbaseData = (sdkMethod, onDataLoaded, options = {}) => {
    const { fleetbase } = useFleetbase();
    return useSdkData(fleetbase, sdkMethod, onDataLoaded, options);
};

export default useFleetbaseData;
