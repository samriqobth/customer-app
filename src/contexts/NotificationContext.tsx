import React, { createContext, useCallback, useContext, useEffect, useState, useRef } from 'react';
import { Notifications, type Notification } from 'react-native-notifications';
import type { NotificationActionResponse } from 'react-native-notifications/lib/dist/interfaces/NotificationActionResponse';
import { Platform, PermissionsAndroid } from 'react-native';
import useStorage from '../hooks/use-storage';

type NotificationListener = (notification: Notification, action?: NotificationActionResponse) => void;

interface NotificationValue {
    notifications: Notification[];
    lastNotification: Notification | null;
    deviceToken: string | null;
    permissionGranted: boolean;
    addNotificationListener: (callback: NotificationListener) => void;
    removeNotificationListener: (callback: NotificationListener) => void;
    requestNotificationPermission: () => Promise<boolean>;
}

export const NotificationContext = createContext<NotificationValue | null>(null);

export const NotificationProvider = ({ children }: { children: React.ReactNode }) => {
    const [notifications, setNotifications] = useStorage<Notification[]>('_push_notifications', []);
    const [lastNotification, setLastNotification] = useStorage<Notification | null>('_last_push_notification', null);
    const [deviceToken, setDeviceToken] = useStorage<string | null>('_device_token', null);
    const [permissionGranted, setPermissionGranted] = useState(false);
    const notificationListeners = useRef<NotificationListener[]>([]);
    // MMKV setters may change when the stored value type changes. Keep the
    // native subscriptions stable while dispatching to the latest setters.
    const setters = useRef({ setDeviceToken, setLastNotification, setNotifications });
    useEffect(() => { setters.current = { setDeviceToken, setLastNotification, setNotifications }; }, [setDeviceToken, setLastNotification, setNotifications]);

    // Listeners get every push: received in the foreground (no action) or opened (with the
    // action). Stable functions, so screens can subscribe in an effect without resubscribing
    // on every render.
    const addNotificationListener = useCallback((callback: NotificationListener) => {
        notificationListeners.current.push(callback);
    }, []);

    const removeNotificationListener = useCallback((callback: NotificationListener) => {
        notificationListeners.current = notificationListeners.current.filter((listener) => listener !== callback);
    }, []);

    // Request notification permission for Android 13+
    const requestNotificationPermission = async () => {
        if (Platform.OS === 'android' && Platform.Version >= 33) {
            try {
                const granted = await PermissionsAndroid.request(
                    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
                    {
                        title: 'Notification Permission',
                        message: 'This app needs permission to send you notifications about your orders and updates.',
                        buttonNeutral: 'Ask Me Later',
                        buttonNegative: 'Cancel',
                        buttonPositive: 'OK',
                    }
                );
                
                if (granted === PermissionsAndroid.RESULTS.GRANTED) {
                    console.log('Notification permission granted');
                    setPermissionGranted(true);
                    return true;
                } else {
                    console.log('Notification permission denied');
                    setPermissionGranted(false);
                    return false;
                }
            } catch (err) {
                console.warn('Error requesting notification permission:', err);
                return false;
            }
        } else {
            // For iOS or Android < 13, permission is handled differently
            setPermissionGranted(true);
            return true;
        }
    };

    useEffect(() => {
        // react-native-notifications is native only: the web build has no push (order updates
        // arrive over the socket while the page is open).
        if (Platform.OS === 'web') return;

        let disposed = false;
        let cleanup: (() => void) | undefined;

        // Request permission first, then register for notifications
        const initializeNotifications = async () => {
            const hasPermission = await requestNotificationPermission();
            if (disposed) return;
            
            if (!hasPermission && Platform.OS === 'android' && Platform.Version >= 33) {
                console.log('Notification permission not granted, skipping registration');
                return;
            }

            // Foreground notification handler
            const notificationDisplayedListener = Notifications.events().registerNotificationReceivedForeground((notification, completion) => {
                setters.current.setLastNotification(notification);
                setters.current.setNotifications((prev) => [...prev, notification]);

                // Notify all listeners
                notificationListeners.current.forEach((listener) => listener(notification));

                // iOS shows it through completion(); on Android the library hands a push that
                // arrives while the app is open to JS only, so show it in the tray ourselves.
                // Data-only pushes (no title or body) are skipped by the library.
                if (Platform.OS === 'android') {
                    try {
                        Notifications.postLocalNotification(notification.payload);
                    } catch (error) {
                        console.warn('Unable to show notification:', error);
                    }
                }

                completion({ alert: true, sound: true, badge: false });
            });

            // Notification opened handler
            const notificationOpenedListener = Notifications.events().registerNotificationOpened((notification, completion, action) => {
                setters.current.setLastNotification(notification);

                // Notify all listeners (optional, based on use case)
                notificationListeners.current.forEach((listener) => listener(notification, action));

                completion();
            });

            // Remote notifications registered successfully
            const registeredListener = Notifications.events().registerRemoteNotificationsRegistered((event) => {
                setters.current.setDeviceToken(event.deviceToken);
            });

            // Failed to register for remote notifications
            const registrationFailedListener = Notifications.events().registerRemoteNotificationsRegistrationFailed((error) => {
                console.error('Failed to register for remote notifications:', error);
            });

            // Clean up listeners on unmount
            cleanup = () => {
                notificationDisplayedListener.remove();
                notificationOpenedListener.remove();
                registeredListener.remove();
                registrationFailedListener.remove();
            };
            // Install listeners before registration; the event may arrive synchronously.
            Notifications.registerRemoteNotifications();
        };

        initializeNotifications().catch(() => { cleanup?.(); cleanup = undefined; console.warn('Unable to initialize push notifications'); });
        return () => { disposed = true; cleanup?.(); };
    }, []);

    return (
        <NotificationContext.Provider 
            value={{ 
                notifications, 
                lastNotification, 
                deviceToken, 
                permissionGranted,
                addNotificationListener, 
                removeNotificationListener,
                requestNotificationPermission 
            }}
        >
            {children}
        </NotificationContext.Provider>
    );
};

export const useNotification = () => {
    const context = useContext(NotificationContext);
    if (!context) {
        throw new Error('useNotification must be used within a NotificationProvider');
    }
    return context;
};
