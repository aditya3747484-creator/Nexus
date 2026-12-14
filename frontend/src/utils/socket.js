import { io } from 'socket.io-client';
import { getApiBase } from './serverConfig.js';

let sharedSocket = null;

export function getSocket() {
  if (!sharedSocket) {
    sharedSocket = io(getApiBase() || '/', {
      withCredentials: true,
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

export function disconnectSharedSocket() {
  if (sharedSocket) {
    sharedSocket.disconnect();
    sharedSocket = null;
  }
}
