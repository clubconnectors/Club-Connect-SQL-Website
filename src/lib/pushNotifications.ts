import { getToken, onMessage } from 'firebase/messaging';
import { getFirebaseMessaging } from './firebase';
import { supabase } from './supabase';

export const isPushSupported = (): boolean => {
  return typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator;
};

export const getNotificationPermissionState = (): NotificationPermission => {
  if (!isPushSupported()) return 'denied';
  return Notification.permission;
};

export interface PushRegistrationResult {
  success: boolean;
  token?: string;
  error?: string;
}

// Phones are linked to an account, so there is nothing to save before login.
const saveToken = async (token: string): Promise<void> => {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return;
  const { error } = await supabase.rpc('register_device', { p_token: token });
  if (error) throw error;
};

/**
 * Request notification permission, register service worker, and send FCM token to backend
 */
export const registerPushNotifications = async (): Promise<PushRegistrationResult> => {
  if (!isPushSupported()) {
    const errorMsg = 'Push notifications are not supported in this browser. On iPhone, please add Club Connect to your Home Screen first.';
    console.warn(errorMsg);
    return { success: false, error: errorMsg };
  }

  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      const errorMsg = 'Notification permission was denied. Please allow notifications in device settings.';
      console.log(errorMsg);
      return { success: false, error: errorMsg };
    }

    const messaging = await getFirebaseMessaging();
    if (!messaging) {
      const errorMsg = 'Firebase Messaging is not available on this device.';
      console.warn(errorMsg);
      return { success: false, error: errorMsg };
    }

    // Register unified service worker
    const registration = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;

    // Optional VAPID key if configured in Firebase Web Push Certificates
    const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
    const tokenOptions: { serviceWorkerRegistration: ServiceWorkerRegistration; vapidKey?: string } = {
      serviceWorkerRegistration: registration,
    };
    if (vapidKey) {
      tokenOptions.vapidKey = vapidKey;
    }

    // Get FCM Token
    const currentToken = await getToken(messaging, tokenOptions);

    if (currentToken) {
      // Always sync token with backend so the backend DB never misses this device
      try {
        await saveToken(currentToken);
        localStorage.setItem('fcm_token', currentToken);
        console.log('✅ FCM Token successfully synced with backend.');
      } catch (apiErr: any) {
        console.error('Failed to sync FCM token with backend:', apiErr.message);
      }
      return { success: true, token: currentToken };
    } else {
      const errorMsg = 'No FCM registration token returned from Firebase.';
      console.warn(errorMsg);
      return { success: false, error: errorMsg };
    }
  } catch (error: any) {
    const errorMsg = error?.message || 'Error registering push notifications';
    console.error('Error registering push notifications:', error);
    return { success: false, error: errorMsg };
  }
};

/**
 * Remove FCM token from backend upon user logout
 */
export const unregisterPushNotifications = async (): Promise<void> => {
  const token = localStorage.getItem('fcm_token');
  if (!token) return;

  try {
    const { error } = await supabase.rpc('unregister_device', { p_token: token });
    if (error) throw error;
    localStorage.removeItem('fcm_token');
  } catch (err) {
    console.error('Error removing FCM token on logout:', err);
  }
};

/**
 * Listen for foreground push notifications (when app is open)
 */
export const subscribeToForegroundMessages = async (onMessageReceived: (payload: any) => void) => {
  const messaging = await getFirebaseMessaging();
  if (!messaging) return () => {};

  return onMessage(messaging, (payload) => {
    console.log('Received foreground message:', payload);
    onMessageReceived(payload);
  });
};

/**
 * Sync stored FCM token to backend (useful immediately after login)
 */
export const syncStoredFcmToken = async (): Promise<void> => {
  const token = localStorage.getItem('fcm_token');
  if (token) {
    try {
      await saveToken(token);
      console.log('✅ Stored FCM token synced with backend.');
    } catch (e) {
      console.warn('Failed to sync stored FCM token:', e);
    }
  } else if (isPushSupported() && Notification.permission === 'granted') {
    registerPushNotifications().catch(() => {});
  }
};

export interface PushDiagnosticReport {
  isPushSupported: boolean;
  permission: NotificationPermission;
  isStandalone: boolean;
  hasServiceWorker: boolean;
  vapidKeyConfigured: boolean;
  token?: string;
  backendSynced: boolean;
  error?: string;
}

/**
 * Diagnostic helper to verify iOS PWA push readiness and surface exact errors
 */
export const runPushDiagnostic = async (): Promise<PushDiagnosticReport> => {
  const isStandalone = typeof window !== 'undefined' && (
    (window.navigator as any).standalone === true || 
    window.matchMedia('(display-mode: standalone)').matches
  );
  
  const report: PushDiagnosticReport = {
    isPushSupported: isPushSupported(),
    permission: typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'denied',
    isStandalone,
    hasServiceWorker: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
    vapidKeyConfigured: !!import.meta.env.VITE_FIREBASE_VAPID_KEY,
    backendSynced: false,
  };

  if (!report.isPushSupported) {
    report.error = !isStandalone 
      ? 'iOS Web Push requires adding Club Connect to your Home Screen first.' 
      : 'Notification or ServiceWorker API not supported in this browser.';
    return report;
  }

  try {
    const reg = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    const messaging = await getFirebaseMessaging();
    if (!messaging) {
      report.error = 'Firebase Messaging instance not available';
      return report;
    }

    const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
    const currentToken = await getToken(messaging, {
      serviceWorkerRegistration: reg,
      ...(vapidKey ? { vapidKey } : {})
    });

    if (currentToken) {
      report.token = currentToken;
      try {
        await saveToken(currentToken);
        report.backendSynced = true;
      } catch (err: any) {
        report.error = 'Token obtained but server sync failed: ' + err.message;
      }
    } else {
      report.error = 'No token returned by Firebase Messaging';
    }
  } catch (err: any) {
    report.error = err.message || 'Diagnostic failed';
  }

  return report;
};
