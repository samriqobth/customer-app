import type { Customer } from '@fleetbase/storefront';

export interface AuthState {
    customer: Customer | null;
    phone: string | null;
    isSendingCode: boolean;
    isVerifyingCode: boolean;
    isSigningOut: boolean;
}

export type AuthAction =
    | { type: 'RESTORE_SESSION' | 'UPDATE'; customer: Customer | null }
    | { type: 'LOGIN' | 'CREATING_ACCOUNT'; phone: string; isSendingCode?: boolean }
    | { type: 'DELETING_ACCOUNT'; isSendingCode?: boolean }
    | { type: 'VERIFY'; customer?: Customer | null; isVerifyingCode?: boolean }
    | { type: 'LOGOUT'; isSigningOut?: boolean };

export function authReducer(state: AuthState, action: AuthAction): AuthState {
    switch (action.type) {
        case 'RESTORE_SESSION':
        case 'UPDATE':
            return { ...state, customer: action.customer, isSigningOut: action.customer ? false : state.isSigningOut };
        case 'LOGIN':
        case 'CREATING_ACCOUNT':
            return { ...state, phone: action.phone, isSendingCode: action.isSendingCode ?? false };
        case 'DELETING_ACCOUNT':
            return { ...state, isSendingCode: action.isSendingCode ?? false };
        case 'VERIFY':
            return { ...state, customer: action.customer === undefined ? state.customer : action.customer, isVerifyingCode: action.isVerifyingCode ?? false };
        case 'LOGOUT':
            return { ...state, customer: null, phone: null, isSendingCode: false, isVerifyingCode: false, isSigningOut: action.isSigningOut ?? false };
    }
}
