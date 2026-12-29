import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react';
import { useAuth } from './AuthContext';

interface SSEMessage {
  type: string;
  data: any;
  timestamp: Date;
}

interface SSEContextType {
  isConnected: boolean;
  lastEvent: SSEMessage | null;
  unreadNotificationCount: number;
  setUnreadNotificationCount: React.Dispatch<React.SetStateAction<number>>;
  addEventListener: (eventType: string, callback: (data: any) => void) => () => void;
}

const SSEContext = createContext<SSEContextType | undefined>(undefined);

export const SSEProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [isConnected, setIsConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState<SSEMessage | null>(null);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);

  const eventSourceRef = useRef<EventSource | null>(null);
  const listenersRef = useRef<Map<string, Set<(data: any) => void>>>(new Map());
  const reconnectTimeoutRef = useRef<any>(null);
  const backoffRef = useRef<number>(1000);
  const retryCountRef = useRef<number>(0);
  const MAX_RETRY_ATTEMPTS = 5;

  const addEventListener = useCallback((eventType: string, callback: (data: any) => void) => {
    if (!listenersRef.current.has(eventType)) {
      listenersRef.current.set(eventType, new Set());
    }
    listenersRef.current.get(eventType)!.add(callback);

    return () => {
      const set = listenersRef.current.get(eventType);
      if (set) {
        set.delete(callback);
        if (set.size === 0) {
          listenersRef.current.delete(eventType);
        }
      }
    };
  }, []);

  const dispatchEvent = useCallback((eventType: string, data: any) => {
    const msg: SSEMessage = {
      type: eventType,
      data,
      timestamp: new Date(),
    };
    setLastEvent(msg);

    const specificListeners = listenersRef.current.get(eventType);
    if (specificListeners) {
      specificListeners.forEach((cb) => {
        try {
          cb(data);
        } catch (err) {
          console.error(`Error in SSE listener for ${eventType}:`, err);
        }
      });
    }

    const wildcardListeners = listenersRef.current.get('*');
    if (wildcardListeners) {
      wildcardListeners.forEach((cb) => {
        try {
          cb(msg);
        } catch (err) {
          console.error('Error in wildcard SSE listener:', err);
        }
      });
    }
  }, []);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!user || !token) {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      setIsConnected(false);
      return;
    }

    const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:5001/api';
    const sseUrl = `${apiBase}/sse?token=${encodeURIComponent(token)}`;

    let isMounted = true;

    const connect = () => {
      if (!isMounted) return;
      // Do not connect if document is in background to save bandwidth
      if (typeof document !== 'undefined' && document.hidden) return;

      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }

      try {
        const es = new EventSource(sseUrl);
        eventSourceRef.current = es;

        es.onopen = () => {
          if (!isMounted) return;
          setIsConnected(true);
          backoffRef.current = 1000; // Reset backoff
          retryCountRef.current = 0; // Reset consecutive retry counter
        };

        es.onerror = () => {
          if (!isMounted) return;
          setIsConnected(false);
          es.close();

          // If tab is currently hidden, don't waste bandwidth attempting reconnects
          if (typeof document !== 'undefined' && document.hidden) {
            return;
          }

          retryCountRef.current += 1;
          if (retryCountRef.current > MAX_RETRY_ATTEMPTS) {
            console.warn(`[SSE] Max reconnect attempts (${MAX_RETRY_ATTEMPTS}) reached. Pausing until tab focus or user action.`);
            return;
          }

          // Exponential backoff reconnect up to 60s
          const nextWait = Math.min(backoffRef.current * 2, 60000);
          backoffRef.current = nextWait;
          clearTimeout(reconnectTimeoutRef.current);
          reconnectTimeoutRef.current = setTimeout(connect, nextWait);
        };

        // Standard event handlers
        const eventNames = [
          'connected',
          'heartbeat',
          'post_created',
          'post_updated',
          'post_deleted',
          'task_created',
          'task_updated',
          'task_deleted',
          'notification_created',
          'club_updated',
        ];

        eventNames.forEach((name) => {
          es.addEventListener(name, (e: MessageEvent) => {
            if (!isMounted) return;
            try {
              const parsed = e.data ? JSON.parse(e.data) : {};
              if (name === 'notification_created') {
                setUnreadNotificationCount((prev) => prev + 1);
              }
              dispatchEvent(name, parsed);
            } catch (err) {
              console.error(`Failed to parse SSE event payload for ${name}:`, err);
            }
          });
        });
      } catch (err) {
        console.error('Failed to initialize EventSource:', err);
      }
    };

    // Auto-pause SSE in background tabs, reconnect when user returns
    const handleVisibilityOrFocus = () => {
      if (!isMounted) return;
      if (document.hidden) {
        if (eventSourceRef.current) {
          eventSourceRef.current.close();
          eventSourceRef.current = null;
        }
        clearTimeout(reconnectTimeoutRef.current);
        setIsConnected(false);
      } else {
        // Tab became visible or focused - reset retry count and reconnect
        backoffRef.current = 1000;
        retryCountRef.current = 0;
        connect();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('online', handleVisibilityOrFocus);

    connect();

    return () => {
      isMounted = false;
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('online', handleVisibilityOrFocus);
      clearTimeout(reconnectTimeoutRef.current);
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
    };
  }, [user, dispatchEvent]);

  return (
    <SSEContext.Provider
      value={{
        isConnected,
        lastEvent,
        unreadNotificationCount,
        setUnreadNotificationCount,
        addEventListener,
      }}
    >
      {children}
    </SSEContext.Provider>
  );
};

export const useSSE = (): SSEContextType => {
  const context = useContext(SSEContext);
  if (!context) {
    throw new Error('useSSE must be used within an SSEProvider');
  }
  return context;
};
