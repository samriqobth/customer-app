import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { NotificationProvider, useNotification } from '../../src/contexts/NotificationContext';

const mockRemove = jest.fn();
let mockRegisterListener: (event: {deviceToken: string}) => void;
let mockForeground: (notification: unknown, completion: () => void) => void;
const mockRegister = jest.fn(() => mockRegisterListener({deviceToken:'fixture-device'}));
const mockPermission = jest.fn();
jest.mock('react-native', () => ({
    Platform:{OS:'android',Version:33},
    PermissionsAndroid:{PERMISSIONS:{POST_NOTIFICATIONS:'notification'},RESULTS:{GRANTED:'granted'},request:()=>mockPermission()}
}));
jest.mock('react-native-notifications', () => ({
    Notifications:{
        registerRemoteNotifications:()=>mockRegister(),
        postLocalNotification:jest.fn(),
        events:()=>({
            registerNotificationReceivedForeground:(cb)=>{mockForeground=cb; return {remove:mockRemove};},
            registerNotificationOpened:()=>({remove:mockRemove}),
            registerRemoteNotificationsRegistered:(cb)=>{mockRegisterListener=cb; return {remove:mockRemove};},
            registerRemoteNotificationsRegistrationFailed:()=>({remove:mockRemove})
        })
    }
}));
jest.mock('../../src/hooks/use-storage', () => ({
    __esModule:true,default:function useMockStorage(_key:string, initial:unknown){return require('react').useState(initial);}
}), {virtual:true});
(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
let context: ReturnType<typeof useNotification>;
function Probe(){context=useNotification();return null;}

beforeEach(()=>{jest.clearAllMocks();mockPermission.mockResolvedValue('granted');});

test('listeners exist before registration and are all removed on unmount',async()=>{
    let tree:TestRenderer.ReactTestRenderer;
    await act(async()=>{tree=TestRenderer.create(<NotificationProvider><Probe/></NotificationProvider>);});
    expect(mockRegister).toHaveBeenCalledTimes(1);
    expect(context.deviceToken).toBe('fixture-device');
    const completion=jest.fn();
    await act(async()=>mockForeground({payload:{title:'fixture'},identifier:'one'},completion));
    expect(context.notifications).toHaveLength(1);
    expect(completion).toHaveBeenCalledTimes(1);
    await act(async()=>tree!.unmount());
    expect(mockRemove).toHaveBeenCalledTimes(4);
});

test('unmount during the permission request never registers remote notifications',async()=>{
    let resolve!:(value:string)=>void;
    mockPermission.mockReturnValueOnce(new Promise(r=>{resolve=r;}));
    let tree:TestRenderer.ReactTestRenderer;
    await act(async()=>{tree=TestRenderer.create(<NotificationProvider><Probe/></NotificationProvider>);});
    await act(async()=>tree!.unmount());
    await act(async()=>resolve('granted'));
    expect(mockRegister).not.toHaveBeenCalled();
});
