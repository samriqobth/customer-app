import { useCallback } from 'react';
import { useSocketCluster } from '../contexts/SocketClusterContext';
import { consumeAsyncIterator } from '../utils/consume-async-iterator';

// Each hook owns its consumer, not every subscriber to the underlying channel.
const channelOwners = new WeakMap<object, Map<string, number>>();

/**
 * Custom hook to manage SocketCluster subscriptions and listeners.
 * Provides functionalities to subscribe, listen, and manage channels.
 */
const useSocketClusterClient = () => {
    const { socket, isConnected, error, subscribeChannel, closeChannel, killChannel, closeAllChannels, killAllChannels, authenticateWithCheckoutToken } = useSocketCluster();

    /**
     * Listens to a channel for all incoming events/data.
     * @param {string} channelName - The name of the channel to subscribe to.
     * @param {Function} callback - The callback to execute when the event is received.
     * @returns {Object|null} An object containing stop and kill functions or null if subscription fails.
     */
    const listen = useCallback(
        async (channelName, callback) => {
            if (!channelName || typeof callback !== 'function') {
                console.warn('Invalid parameters for subscribe.');
                return null;
            }

            if (!socket) return null;
            let owners = channelOwners.get(socket);
            if (!owners) {
                owners = new Map();
                channelOwners.set(socket, owners);
            }
            owners.set(channelName, (owners.get(channelName) ?? 0) + 1);
            let released = false;
            let cancel: (() => void) | undefined;
            const release = async (force = false) => {
                if (released) return;
                released = true;
                cancel?.();
                const remaining = (owners.get(channelName) ?? 1) - 1;
                if (remaining > 0) {
                    owners.set(channelName, remaining);
                    return;
                }
                owners.delete(channelName);
                // Closing a channel only closes streams in SocketCluster; unsubscribe explicitly.
                try {
                    socket.unsubscribe(channelName);
                } catch (error) {
                    console.warn('Unable to unsubscribe socket channel:', error);
                }
                await (force ? killChannel(channelName) : closeChannel(channelName));
            };
            try {
                const channel = await subscribeChannel(channelName);
                if (!channel) {
                    await release();
                    return null;
                }
                cancel = consumeAsyncIterator(channel, callback, (error) => console.warn('Socket channel consumer failed:', error));
                return { stop: () => release(), kill: () => release(true) };
            } catch (error) {
                await release();
                console.warn('Socket subscription failed:', error);
                return null;
            }
        },
        [socket, subscribeChannel, closeChannel, killChannel]
    );

    return {
        socket,
        isConnected,
        error,
        listen,
        closeAllChannels,
        killAllChannels,
        authenticateWithCheckoutToken,
    };
};

export default useSocketClusterClient;
