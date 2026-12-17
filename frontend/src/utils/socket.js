import { io } from 'socket.io-client';
import { getApiBase, getActiveServerTarget } from './serverConfig.js';
import { getSessionToken } from '../api/client.js';

let sharedSocket = null;

export function getSocket() {
  if (!sharedSocket) {
    sharedSocket = io(getApiBase() || '/', {
      withCredentials: true,
      auth: (cb) => cb({ token: getSessionToken() || '' }),
      transports: ['polling', 'websocket'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1500,
      reconnectionDelayMax: 10000
    });
  } else if (sharedSocket.disconnected) {
    sharedSocket.connect();
  }
  return sharedSocket;
}

export function reconnectSharedSocket() {
  if (sharedSocket) {
    sharedSocket.disconnect();
    sharedSocket.connect();
  }
}

export function disconnectSharedSocket() {
  if (sharedSocket) {
    sharedSocket.disconnect();
    sharedSocket = null;
  }
}

export function resetSocketForServerSwitch() {
  disconnectSharedSocket();
  const next = getSocket();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('nexus-server-switched', { detail: { target: getActiveServerTarget() } }));
  }
  return next;
}
