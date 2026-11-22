/**
 * NotificationHub – Observer (publish/subscribe) pattern.
 *
 * Services publish domain events ("request.created", "request.status_changed"…)
 * without knowing who listens. The WebSocket server subscribes and pushes the
 * events to the browsers of the affected users in real time. This keeps the
 * business layer independent of the transport.
 */
const { EventEmitter } = require('events');

class NotificationHub extends EventEmitter {
  /**
   * @param {string} type     event name
   * @param {object} payload  { recipients: number[], roles?: string[], message, requestId, ... }
   */
  publish(type, payload) {
    this.emit('notification', { type, at: new Date().toISOString(), ...payload });
  }

  subscribe(listener) {
    this.on('notification', listener);
    return () => this.off('notification', listener);
  }
}

module.exports = NotificationHub;
