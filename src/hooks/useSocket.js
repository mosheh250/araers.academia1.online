import { useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from '../context/AuthContext.jsx';

let socket = null;
let socketUserId = null;

function getSocket(userId) {
  if (socket && socketUserId === userId) return socket;
  socket?.disconnect();
  socket = io({ path: '/socket.io', withCredentials: true, transports: ['websocket', 'polling'] });
  socketUserId = userId;
  return socket;
}

/**
 * Subscribe to real-time events for the signed-in staff user.
 * handlers: { 'event:name': fn }. Falls back silently if sockets are unavailable
 * (pages still poll / refresh on demand).
 */
export function useSocketEvents(handlers) {
  const { user } = useAuth();
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    if (!user) {
      socket?.disconnect();
      socket = null;
      socketUserId = null;
      return undefined;
    }
    const s = getSocket(user.id);
    const names = Object.keys(ref.current);
    const bound = names.map((name) => {
      const fn = (payload) => ref.current[name]?.(payload);
      s.on(name, fn);
      return [name, fn];
    });
    return () => bound.forEach(([name, fn]) => s.off(name, fn));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);
}
