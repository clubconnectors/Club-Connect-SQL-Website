import { useState, useEffect } from 'react';
import { Download, X, Share, PlusSquare, Smartphone, Bell, CheckCircle2, ArrowRight, ExternalLink } from 'lucide-react';
import { registerPushNotifications, isPushSupported, getNotificationPermissionState, runPushDiagnostic } from '../lib/pushNotifications';
import { sendTestPushNotification } from '../lib/dbService';
import { useAuth } from '../context/AuthContext';

interface InstallAppModalProps {
  isOpen: boolean;
  onClose: () => void;
}

let globalDeferredPrompt: any = null;

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    globalDeferredPrompt = e;
  });
}

export const usePWAInstall = () => {
  const [isIOS, setIsIOS] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(() => globalDeferredPrompt);
  const [showPromptBanner, setShowPromptBanner] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>('default');

  useEffect(() => {
    // Check if running as installed standalone PWA
    const checkStandalone = 
      (window.navigator as any).standalone === true || 
      window.matchMedia('(display-mode: standalone)').matches;
    setIsStandalone(checkStandalone);

    // Check if iOS
    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIOSDevice = /iphone|ipad|ipod/.test(userAgent);
    setIsIOS(isIOSDevice);

    // Check notification permission
    if (isPushSupported()) {
      setNotificationPermission(getNotificationPermissionState());
    }

    if (globalDeferredPrompt) {
      setDeferredPrompt(globalDeferredPrompt);
    }

    // Listen for Chrome/Edge/Android beforeinstallprompt
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      globalDeferredPrompt = e;
      setDeferredPrompt(e);
      // Auto-show banner if not dismissed recently
      const dismissedUntil = localStorage.getItem('pwa_prompt_dismissed_until');
      if (!dismissedUntil || Date.now() > parseInt(dismissedUntil, 10)) {
        setShowPromptBanner(true);
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    // For iOS: if not standalone and not dismissed, show banner
    if (isIOSDevice && !checkStandalone) {
      const dismissedUntil = localStorage.getItem('pwa_prompt_dismissed_until');
      if (!dismissedUntil || Date.now() > parseInt(dismissedUntil, 10)) {
        // Small delay to let initial page render smoothly
        const timer = setTimeout(() => setShowPromptBanner(true), 1500);
        return () => {
          clearTimeout(timer);
          window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
        };
      }
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const dismissBanner = (days: number = 7) => {
    setShowPromptBanner(false);
    localStorage.setItem('pwa_prompt_dismissed_until', (Date.now() + days * 86400000).toString());
  };

  const triggerNativeInstall = async () => {
    const prompt = deferredPrompt || globalDeferredPrompt;
    if (!prompt) return false;
    prompt.prompt();
    const { outcome } = await prompt.userChoice;
    setDeferredPrompt(null);
    globalDeferredPrompt = null;
    if (outcome === 'accepted') {
      setShowPromptBanner(false);
      return true;
    }
    return false;
  };

  return {
    isIOS,
    isStandalone,
    canInstallNative: !!(deferredPrompt || globalDeferredPrompt),
    showPromptBanner,
    setShowPromptBanner,
    dismissBanner,
    triggerNativeInstall,
    notificationPermission,
    setNotificationPermission
  };
};

export default function InstallAppModal({ isOpen, onClose }: InstallAppModalProps) {
  const { isIOS, isStandalone, canInstallNative, triggerNativeInstall, notificationPermission } = usePWAInstall();
  const { user } = useAuth();
  const [showDesktopGuide, setShowDesktopGuide] = useState(false);
  const [pushStatus, setPushStatus] = useState<'idle' | 'enabling' | 'enabled' | 'error'>(() => {
    return notificationPermission === 'granted' ? 'enabled' : 'idle';
  });
  const [testPushMessage, setTestPushMessage] = useState<string | null>(null);
  const [isTestingPush, setIsTestingPush] = useState(false);

  const handleSendTestPush = async () => {
    setIsTestingPush(true);
    setTestPushMessage(null);
    try {
      const res = await sendTestPushNotification();
      setTestPushMessage(res.message);
    } catch (e: any) {
      setTestPushMessage(e.message || 'Failed to send');
    } finally {
      setIsTestingPush(false);
    }
  };

  const [diagnosticReport, setDiagnosticReport] = useState<any | null>(null);
  const [isRunningDiag, setIsRunningDiag] = useState(false);

  const handleRunDiagnostic = async () => {
    setIsRunningDiag(true);
    setDiagnosticReport(null);
    try {
      const rep = await runPushDiagnostic();
      setDiagnosticReport(rep);
    } catch (e: any) {
      setDiagnosticReport({ error: e.message || 'Diagnostic failed' });
    } finally {
      setIsRunningDiag(false);
    }
  };


  if (!isOpen) return null;

  const handleInstallClick = async () => {
    if (canInstallNative) {
      const success = await triggerNativeInstall();
      if (success) onClose();
    }
  };

  const handleEnablePush = async () => {
    setPushStatus('enabling');
    try {
      const res = await registerPushNotifications();
      if (res.success) {
        setPushStatus('enabled');
      } else {
        setPushStatus('error');
        console.warn('Push error:', res.error);
      }
    } catch {
      setPushStatus('error');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div 
        className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header decoration */}
        <div className="bg-gradient-to-r from-[#002147] via-[#003366] to-[#0a4275] p-6 text-white text-center relative overflow-hidden">
          <button 
            onClick={onClose}
            className="absolute top-4 right-4 p-2 text-white/70 hover:text-white bg-white/10 hover:bg-white/20 rounded-full transition-colors"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
          
          <div className="w-16 h-16 mx-auto mb-3 bg-white rounded-2xl p-2 shadow-lg flex items-center justify-center">
            <img src="/wce-logo.png" alt="Club Connect Logo" className="w-full h-full object-contain" />
          </div>

          <h3 className="text-2xl font-bold font-serif tracking-tight">Install Club Connect</h3>
          <p className="text-sm text-blue-100 mt-1 max-w-sm mx-auto">
            Get the full app experience with real-time Lock Screen notifications and instant campus updates.
          </p>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
          {/* iOS Instructions */}
          {isIOS ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2 px-3 py-1.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl text-amber-800 dark:text-amber-300 text-xs font-medium">
                <Smartphone className="w-4 h-4 flex-shrink-0" />
                <span>iPhone / iPad Setup (Safari)</span>
              </div>

              <div className="space-y-3">
                {/* Step 1 */}
                <div className="flex items-start gap-4 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                  <div className="w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900/50 text-[#002147] dark:text-blue-400 font-bold flex items-center justify-center flex-shrink-0 text-sm">
                    1
                  </div>
                  <div className="flex-1 text-sm text-slate-700 dark:text-slate-300">
                    <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      Tap the <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 dark:bg-slate-700 rounded-md text-blue-600 dark:text-blue-400 font-mono text-xs"><Share className="w-3.5 h-3.5" /> Share</span> button
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Located in the bottom toolbar of Safari on iPhone (or top right on iPad).
                    </p>
                  </div>
                </div>

                {/* Step 2 */}
                <div className="flex items-start gap-4 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                  <div className="w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900/50 text-[#002147] dark:text-blue-400 font-bold flex items-center justify-center flex-shrink-0 text-sm">
                    2
                  </div>
                  <div className="flex-1 text-sm text-slate-700 dark:text-slate-300">
                    <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      Select <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 dark:bg-slate-700 rounded-md text-blue-600 dark:text-blue-400 font-mono text-xs"><PlusSquare className="w-3.5 h-3.5" /> Add to Home Screen</span>
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Scroll down in the share sheet until you see "Add to Home Screen".
                    </p>
                  </div>
                </div>

                {/* Step 3 */}
                <div className="flex items-start gap-4 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                  <div className="w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900/50 text-[#002147] dark:text-blue-400 font-bold flex items-center justify-center flex-shrink-0 text-sm">
                    3
                  </div>
                  <div className="flex-1 text-sm text-slate-700 dark:text-slate-300">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      Tap <span className="font-bold text-blue-600 dark:text-blue-400">Add</span> in the top-right corner
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Club Connect will appear on your Home Screen just like an App Store app!
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Android / Desktop install options */
            <div className="space-y-3.5 text-center">
              <p className="text-slate-600 dark:text-slate-300 text-sm">
                Install Club Connect directly to your home screen or desktop for fast offline-capable access and notification badges.
              </p>

              {/* Install Web App Option - Always visible */}
              {isStandalone ? (
                <div className="w-full py-3 px-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-2xl flex items-center justify-center gap-2 text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Web App is already installed on this device</span>
                </div>
              ) : (
                <div className="space-y-2">
                  <button
                    onClick={async () => {
                      if (canInstallNative) {
                        const success = await triggerNativeInstall();
                        if (success) onClose();
                      } else {
                        setShowDesktopGuide((prev) => !prev);
                      }
                    }}
                    className="w-full py-3.5 px-6 bg-gradient-to-r from-[#002147] to-[#003366] hover:from-[#001833] hover:to-[#002855] text-white font-bold rounded-2xl shadow-lg hover:shadow-xl transition-all flex items-center justify-center gap-2 group cursor-pointer"
                  >
                    <Download className="w-5 h-5 group-hover:translate-y-0.5 transition-transform" />
                    <span>Install Web App Now</span>
                  </button>

                  {showDesktopGuide && (
                    <div className="p-3.5 bg-slate-100 dark:bg-slate-800/90 rounded-2xl text-xs text-slate-700 dark:text-slate-300 text-left space-y-2 animate-in fade-in duration-200 border border-slate-200 dark:border-slate-700 shadow-inner">
                      <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 text-xs">
                        💡 How to install in your browser:
                      </p>
                      <p className="leading-relaxed">
                        • <strong>Chrome / Edge (Desktop):</strong> Click the <strong>Install icon (⊕)</strong> on the right side of the address bar at the top, or click Menu <strong>(⋮) → Save and share → Install Club Connect</strong>.
                      </p>
                      <p className="leading-relaxed">
                        • <strong>Android Browser:</strong> Tap Menu <strong>(⋮) → Install app / Add to Home screen</strong>.
                      </p>
                      <p className="leading-relaxed text-[11px] text-slate-500 dark:text-slate-400">
                        • If already installed, search for <strong>Club Connect</strong> in your computer's applications or mobile home screen.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Install Native App (Google Play Store) */}
              <a
                href="https://play.google.com/store/apps/details?id=in.ac.wce.clubconnect"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-3.5 px-6 bg-slate-900 hover:bg-black dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 font-bold rounded-2xl shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2.5 group"
              >
                <svg className="w-5 h-5 fill-current text-[#00E676] dark:text-[#00C853] shrink-0" viewBox="0 0 24 24">
                  <path d="M3.609 1.814L13.792 12 3.61 22.186a2.003 2.003 0 0 1-.61-.926V2.74c.14-.363.36-.684.609-.926zm11.233 11.233l2.25 2.25-11.838 6.83 9.588-9.08zm2.25-2.25l-2.25 2.25-9.588-9.08 11.838 6.83zm1.184 1.184l3.197 1.844a1.365 1.365 0 0 1 0 2.35l-3.197 1.844-2.025-2.025 2.025-2.013z"/>
                </svg>
                <span>Install App (Google Play)</span>
                <ExternalLink className="w-4 h-4 opacity-70 group-hover:translate-x-0.5 transition-transform" />
              </a>
            </div>
          )}

          {/* Background Push Notifications Section */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-blue-50/50 to-indigo-50/50 dark:from-slate-800/50 dark:to-slate-800/30 border border-blue-100 dark:border-slate-700">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-[#002147] text-[#DAA520] shadow-sm">
                <Bell className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  Lock Screen Push Notifications
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Receive instant alerts for event RSVPs, announcements, and task updates even when the app is closed.
                </p>
              </div>
            </div>

            {user && (
              <div className="mt-3 pt-3 border-t border-blue-100/60 dark:border-slate-700/60 flex items-center justify-between">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {pushStatus === 'enabled' ? '✅ Notifications active' : 'Enable device alerts:'}
                </span>

                {pushStatus === 'enabled' ? (
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-4 h-4" /> Enabled
                    </span>
                    <button
                      onClick={handleSendTestPush}
                      disabled={isTestingPush}
                      className="px-2.5 py-1 bg-[#DAA520] hover:bg-[#c99a1d] text-[#002147] text-xs font-bold rounded-lg shadow-sm transition-all disabled:opacity-50"
                    >
                      {isTestingPush ? 'Testing...' : 'Send Test Alert'}
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={handleEnablePush}
                    disabled={pushStatus === 'enabling'}
                    className="px-3.5 py-1.5 bg-[#002147] hover:bg-[#003366] text-[#DAA520] hover:text-white text-xs font-bold rounded-xl transition-all disabled:opacity-50 shadow-sm"
                  >
                    {pushStatus === 'enabling' ? 'Enabling...' : 'Turn On Notifications'}
                  </button>
                )}
              </div>
            )}

            {testPushMessage && (
              <p className="mt-2 text-xs text-blue-800 dark:text-blue-300 bg-blue-100/50 dark:bg-slate-700/50 p-2 rounded-lg break-words">
                {testPushMessage}
              </p>
            )}

            {/* Quick Diagnostic helper */}
            <div className="mt-3 pt-3 border-t border-blue-100/60 dark:border-slate-700/60">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Device Troubleshooting:</span>
                <button
                  onClick={handleRunDiagnostic}
                  disabled={isRunningDiag}
                  className="text-[11px] text-[#002147] dark:text-blue-300 underline font-semibold hover:opacity-80"
                >
                  {isRunningDiag ? 'Checking...' : 'Run Diagnostics'}
                </button>
              </div>

              {diagnosticReport && (
                <div className="mt-2 p-2.5 bg-slate-900 text-slate-100 rounded-xl text-[11px] space-y-1 font-mono">
                  <div>• Push API: {diagnosticReport.isPushSupported ? '✅ Available' : '❌ Not Available'}</div>
                  <div>• Home Screen PWA: {diagnosticReport.isStandalone ? '✅ Installed (PWA)' : '⚠️ Safari Tab (Must Add to Home Screen)'}</div>
                  <div>• iOS Permission: {diagnosticReport.permission}</div>
                  <div>• FCM Token: {diagnosticReport.token ? '✅ Acquired (' + diagnosticReport.token.substring(0, 10) + '...)' : '❌ None'}</div>
                  <div>• Server Synced: {diagnosticReport.backendSynced ? '✅ Yes' : '❌ No'}</div>
                  {diagnosticReport.error && (
                    <div className="text-amber-400 mt-1 pt-1 border-t border-slate-700 font-sans">
                      ⚠️ {diagnosticReport.error}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded-xl transition-colors"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Non-intrusive floating bottom prompt banner for mobile users
 */
export function PWAFloatingBanner({ onOpenModal }: { onOpenModal: () => void }) {
  const { isIOS, isStandalone, showPromptBanner, dismissBanner, canInstallNative, triggerNativeInstall } = usePWAInstall();

  // If already installed, don't show prompt
  if (isStandalone || !showPromptBanner) return null;

  return (
    <div className="fixed bottom-20 left-4 right-4 md:left-auto md:right-6 md:bottom-6 md:w-96 z-40 animate-in slide-in-from-bottom-5 duration-300">
      <div className="glass-card bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl p-4 rounded-2xl shadow-2xl border border-blue-500/20 dark:border-blue-400/20 flex items-center gap-3">
        <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-[#002147] to-[#003366] p-2 flex items-center justify-center shadow-md flex-shrink-0">
          <img src="/wce-logo.png" alt="WCE Logo" className="w-full h-full object-contain" />
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold text-[#002147] dark:text-[#DAA520] uppercase tracking-wider">
            {isIOS ? 'iPhone Web App' : 'Get the Web App'}
          </p>
          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
            Install Club Connect
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
            Lock screen alerts & full-screen mode
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          <button
            onClick={() => {
              if (canInstallNative) {
                triggerNativeInstall();
              } else {
                onOpenModal();
              }
            }}
            className="px-3 py-1.5 bg-[#002147] text-[#DAA520] hover:text-white hover:bg-[#003366] text-xs font-bold rounded-xl shadow transition-all flex items-center gap-1"
          >
            <span>Install</span>
            <ArrowRight className="w-3 h-3" />
          </button>
          <button
            onClick={() => dismissBanner(7)}
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Dismiss banner"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Interactive Lock Screen Notification prompt banner that requests native browser/iOS permission on tap
 */
export function NotificationPromptBanner() {
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [isDismissed, setIsDismissed] = useState(false);
  const [isSubscribing, setIsSubscribing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const { user } = useAuth();

  useEffect(() => {
    if (isPushSupported()) {
      setPermission(getNotificationPermissionState());
    }
    const dismissed = sessionStorage.getItem('push_prompt_dismissed');
    if (dismissed) setIsDismissed(true);
  }, []);

  if (!isPushSupported() || permission === 'granted' || isDismissed || !user) {
    return null;
  }

  const handleEnable = async () => {
    setIsSubscribing(true);
    setStatusMsg(null);
    try {
      const result = await registerPushNotifications();
      if (result.success) {
        setPermission('granted');
        setStatusMsg('✅ Notifications enabled! Lock screen alerts are now active.');
        setTimeout(() => setIsDismissed(true), 4000);
      } else {
        setPermission(getNotificationPermissionState());
        setStatusMsg(`⚠️ ${result.error || 'Could not enable notifications'}`);
      }
    } catch (e: any) {
      console.error(e);
      setStatusMsg('⚠️ Error enabling notifications.');
    } finally {
      setIsSubscribing(false);
    }
  };

  const handleDismiss = () => {
    setIsDismissed(true);
    sessionStorage.setItem('push_prompt_dismissed', 'true');
  };

  return (
    <div className="fixed top-20 left-4 right-4 md:left-1/2 md:-translate-x-1/2 md:w-[600px] z-40 animate-in slide-in-from-top-4 duration-300">
      <div className="bg-[#002147] text-white p-4 rounded-2xl shadow-2xl border border-amber-400/30 flex flex-col gap-2 backdrop-blur-md">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-amber-400/20 text-[#DAA520] flex items-center justify-center flex-shrink-0">
            <Bell className="w-5 h-5 animate-bounce" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-white leading-tight">
              Enable Lock Screen Notifications
            </p>
            <p className="text-xs text-blue-200 mt-0.5 line-clamp-1">
              Get instant alerts for event RSVPs, reminders & announcements.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={handleEnable}
              disabled={isSubscribing}
              className="px-3.5 py-1.5 bg-[#DAA520] hover:bg-[#c99a1d] text-[#002147] text-xs font-bold rounded-xl shadow transition-all disabled:opacity-50"
            >
              {isSubscribing ? 'Enabling...' : 'Turn On'}
            </button>
            <button
              onClick={handleDismiss}
              className="p-1.5 text-blue-300 hover:text-white rounded-lg hover:bg-white/10 transition-colors"
              aria-label="Dismiss notification prompt"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {statusMsg && (
          <div className="flex items-center justify-between gap-2 bg-black/40 p-2.5 rounded-xl text-xs text-amber-200">
            <span className="break-words flex-1">{statusMsg}</span>
            {permission === 'granted' && (
              <button
                onClick={async () => {
                  try {
                    await sendTestPushNotification();
                    setStatusMsg('🔔 Alert dispatched! Lock your iPhone to check lock screen.');
                  } catch (e: any) {
                    setStatusMsg('⚠️ ' + (e.message || 'Could not send test'));
                  }
                }}
                className="px-2.5 py-1 bg-[#DAA520] hover:bg-[#c99a1d] text-[#002147] font-bold rounded-lg shadow-sm text-xs flex-shrink-0 transition-transform active:scale-95"
              >
                Send Test
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

