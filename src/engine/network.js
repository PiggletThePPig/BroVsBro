// Multi-Transport 1v1 Network Manager:
// 1. BroadcastChannel (0ms same-browser tabs)
// 2. PeerJS WebRTC P2P (Port 443 signaling + Dual DataChannels: Fast Unreliable UDP-like + Reliable Ordered)
// 3. MQTT WSS Fallback Relay (NAT/firewall proof safety net)

import { Peer } from 'peerjs';
import { MqttLiteClient } from './mqttLite.js';

const PEER_PREFIX = 'bvb26-room-';
const MQTT_PREFIX = 'bvb26/v1/room/';
const ROOM_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  {
    urls: 'turn:openrelay.metered.ca:80',
    username: 'openrelayproject',
    credential: 'openrelayproject'
  },
  {
    urls: 'turn:openrelay.metered.ca:443',
    username: 'openrelayproject',
    credential: 'openrelayproject'
  },
  {
    urls: 'turn:openrelay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject'
  }
];

export function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
  }
  return code;
}

export class NetworkManager {
  constructor(callbacks = {}) {
    this.cb = callbacks;
    this.myId = 'bro-' + Math.random().toString(36).slice(2, 9);
    this.roomCode = '';
    this.isHost = false;
    this.connected = false;
    this.transport = 'NONE'; // 'LOCAL_TAB' | 'P2P' | 'RELAY' | 'NONE'
    this.remoteId = null;

    this.rtt = 0;
    this.jitter = 0;
    this.lastPongAt = 0;
    this.lastRemoteRxAt = 0;

    this.peer = null;
    this.relConn = null;
    this.fastConn = null;
    this.bc = null;
    this.mqtt = null;

    this.pingInterval = null;
    this.joinRetryTimer = null;
    this.seenRelIds = new Set();
    this.relSeq = 0;

    window.addEventListener('beforeunload', () => this.leave());
  }

  _emitStatus(statusText) {
    if (this.cb.onStatus) this.cb.onStatus(statusText, this.transport, this.connected);
  }

  createRoom(code = generateRoomCode()) {
    this.leave();
    this.isHost = true;
    this.roomCode = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    this._emitStatus('OPENING LOBBY...');

    this._initLocalChannel();
    this._initMqtt();
    this._initPeerHost();
    this._startPingLoop();
    return this.roomCode;
  }

  joinRoom(rawCode) {
    this.leave();
    this.isHost = false;
    this.roomCode = rawCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (!this.roomCode) return;
    this._emitStatus(`CONNECTING TO ${this.roomCode}...`);

    this._initLocalChannel();
    this._initMqtt();
    this._initPeerClient();
    this._startPingLoop();

    // Send hello over BroadcastChannel & MQTT immediately (races with WebRTC!)
    const sendHello = () => {
      if (this.connected && this.transport !== 'NONE') return;
      this._sendRawViaFallback({ t: '_hello', from: this.myId, room: this.roomCode });
    };
    sendHello();
    this.joinRetryTimer = setInterval(sendHello, 900);
  }

  leave() {
    if (this.connected) {
      try {
        this.sendReliable({ t: '_bye' });
      } catch (_) {}
    }
    this.connected = false;
    this.transport = 'NONE';
    this.remoteId = null;
    this.roomCode = '';
    this.rtt = 0;
    this.jitter = 0;
    this.seenRelIds.clear();

    if (this.pingInterval) { clearInterval(this.pingInterval); this.pingInterval = null; }
    if (this.joinRetryTimer) { clearInterval(this.joinRetryTimer); this.joinRetryTimer = null; }

    if (this.fastConn) { try { this.fastConn.close(); } catch (_) {} this.fastConn = null; }
    if (this.relConn) { try { this.relConn.close(); } catch (_) {} this.relConn = null; }
    if (this.peer) { try { this.peer.destroy(); } catch (_) {} this.peer = null; }
    if (this.bc) { try { this.bc.close(); } catch (_) {} this.bc = null; }
    if (this.mqtt) { try { this.mqtt.destroy(); } catch (_) {} this.mqtt = null; }
  }

  _initLocalChannel() {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      this.bc = new BroadcastChannel('bro-vs-bro-room-' + this.roomCode);
      this.bc.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || msg.from === this.myId) return;
        this._handleIncoming(msg, 'LOCAL_TAB');
      };
    } catch (_) {}
  }

  _initMqtt() {
    const topic = MQTT_PREFIX + this.roomCode;
    this.mqtt = new MqttLiteClient(
      'bvb_' + this.myId + '_' + Math.floor(Math.random() * 9999),
      (_topic, payload) => {
        try {
          const msg = JSON.parse(payload);
          if (!msg || msg.from === this.myId) return;
          this._handleIncoming(msg, 'RELAY');
        } catch (_) {}
      },
      (isUp) => {
        if (isUp && !this.isHost && !this.connected) {
          this._sendRawViaFallback({ t: '_hello', from: this.myId, room: this.roomCode });
        }
      }
    );
    this.mqtt.subscribe(topic);
    this.mqtt.connect();
  }

  _initPeerHost() {
    const hostPeerId = PEER_PREFIX + this.roomCode;
    try {
      this.peer = new Peer(hostPeerId, {
        debug: 0,
        config: { iceServers: ICE_SERVERS }
      });
    } catch (_) {
      this._emitStatus('LOBBY READY (RELAY)');
      return;
    }

    this.peer.on('open', () => {
      if (!this.connected) this._emitStatus('WAITING FOR OPPONENT...');
    });

    this.peer.on('connection', (conn) => {
      this._wirePeerConn(conn);
    });

    this.peer.on('error', () => {
      // Relay & BroadcastChannel stay active automatically
      if (!this.connected) this._emitStatus('WAITING FOR OPPONENT (RELAY READY)...');
    });
  }

  _initPeerClient() {
    const hostPeerId = PEER_PREFIX + this.roomCode;
    let retries = 0;
    try {
      this.peer = new Peer(undefined, {
        debug: 0,
        config: { iceServers: ICE_SERVERS }
      });
    } catch (_) {
      return;
    }

    const dial = () => {
      if (!this.peer || this.peer.destroyed || this.relConn) return;
      const rel = this.peer.connect(hostPeerId, { label: 'rel', reliable: true, serialization: 'json' });
      const fast = this.peer.connect(hostPeerId, { label: 'fast', reliable: false, serialization: 'json' });
      this._wirePeerConn(rel);
      this._wirePeerConn(fast);
    };

    this.peer.on('open', () => dial());

    this.peer.on('error', (err) => {
      if (err && err.type === 'peer-unavailable' && retries < 3 && !this.relConn) {
        retries++;
        setTimeout(() => dial(), 1400);
      }
    });
  }

  _wirePeerConn(conn) {
    if (!conn) return;
    const isFast = conn.label === 'fast';

    conn.on('open', () => {
      if (isFast) this.fastConn = conn;
      else this.relConn = conn;

      // Upgrade transport to P2P unless we're already on 0ms LOCAL_TAB
      if (this.transport !== 'LOCAL_TAB') {
        this.transport = 'P2P';
      }
      if (!this.isHost && !isFast) {
        conn.send({ t: '_hello', from: this.myId, room: this.roomCode });
      }
      if (this.connected) {
        this._emitStatus('CONNECTED (P2P)');
      }
    });

    conn.on('data', (data) => {
      if (!data || data.from === this.myId) return;
      this._handleIncoming(data, 'P2P');
    });

    conn.on('close', () => {
      if (isFast && this.fastConn === conn) this.fastConn = null;
      if (!isFast && this.relConn === conn) this.relConn = null;
      if (!this.relConn && !this.fastConn && this.transport === 'P2P') {
        // Silently degrade to MQTT relay if still connected
        if (this.mqtt && this.mqtt.connected && this.connected) {
          this.transport = 'RELAY';
          this._emitStatus('CONNECTED (RELAY)');
        }
      }
    });
  }

  _sendRawViaFallback(msg) {
    if (this.bc) {
      try { this.bc.postMessage(msg); } catch (_) {}
    }
    if (this.mqtt && this.mqtt.connected) {
      this.mqtt.publish(MQTT_PREFIX + this.roomCode, JSON.stringify(msg));
    }
  }

  _markConnected(remoteId, via) {
    const wasConnected = this.connected;
    this.remoteId = remoteId;
    this.connected = true;
    this.lastRemoteRxAt = performance.now();

    // Transport priority: LOCAL_TAB > P2P > RELAY
    if (via === 'LOCAL_TAB') {
      this.transport = 'LOCAL_TAB';
    } else if (via === 'P2P' && this.transport !== 'LOCAL_TAB') {
      this.transport = 'P2P';
    } else if (this.transport === 'NONE') {
      this.transport = via;
    }

    if (this.joinRetryTimer) {
      clearInterval(this.joinRetryTimer);
      this.joinRetryTimer = null;
    }

    if (!wasConnected) {
      this._emitStatus(`CONNECTED (${this.transport})`);
      if (this.cb.onPeerConnected) this.cb.onPeerConnected(this.transport);
    }
  }

  _handleIncoming(msg, via) {
    this.lastRemoteRxAt = performance.now();

    // Upgrade transport if a better path arrives
    if (via === 'LOCAL_TAB' && this.transport !== 'LOCAL_TAB') {
      this.transport = 'LOCAL_TAB';
      if (this.connected) this._emitStatus('CONNECTED (LOCAL TAB)');
    } else if (via === 'P2P' && this.transport === 'RELAY') {
      this.transport = 'P2P';
      if (this.connected) this._emitStatus('CONNECTED (P2P)');
    }

    if (msg.t === '_hello') {
      if (this.isHost) {
        // Ignore a 3rd player if already full with another remoteId
        if (this.remoteId && this.remoteId !== msg.from) {
          this._replyDirect({ t: '_full', from: this.myId }, via);
          return;
        }
        this._markConnected(msg.from, via);
        this._replyDirect({ t: '_welcome', from: this.myId, room: this.roomCode }, via);
      }
      return;
    }

    if (msg.t === '_welcome') {
      if (!this.isHost) {
        this._markConnected(msg.from, via);
      }
      return;
    }

    if (msg.t === '_full') {
      if (!this.isHost && !this.connected) {
        this._emitStatus('LOBBY IS FULL (1V1 ONLY)');
        if (this.cb.onRoomFull) this.cb.onRoomFull();
      }
      return;
    }

    if (msg.t === '_bye') {
      if (this.connected && msg.from === this.remoteId) {
        this.connected = false;
        this.remoteId = null;
        this._emitStatus('OPPONENT DISCONNECTED');
        if (this.cb.onPeerDisconnected) this.cb.onPeerDisconnected();
      }
      return;
    }

    if (msg.t === '_ping') {
      this._replyDirect({ t: '_pong', from: this.myId, ts: msg.ts }, via);
      return;
    }

    if (msg.t === '_pong') {
      const now = performance.now();
      const sample = Math.max(0, Math.round(now - msg.ts));
      if (this.rtt === 0) {
        this.rtt = sample;
      } else {
        const diff = Math.abs(sample - this.rtt);
        this.jitter = Math.round(this.jitter * 0.75 + diff * 0.25);
        this.rtt = Math.round(this.rtt * 0.7 + sample * 0.3);
      }
      this.lastPongAt = now;
      if (this.cb.onPing) this.cb.onPing(this.rtt, this.jitter, this.transport);
      return;
    }

    // Deduplicate reliable messages (can arrive over both P2P and fallback during handshake)
    if (msg._rid !== undefined) {
      const key = msg.from + ':' + msg._rid;
      if (this.seenRelIds.has(key)) return;
      this.seenRelIds.add(key);
      if (this.seenRelIds.size > 400) {
        const first = this.seenRelIds.values().next().value;
        this.seenRelIds.delete(first);
      }
    }

    if (this.cb.onMessage) this.cb.onMessage(msg);
  }

  _replyDirect(payload, via) {
    if (via === 'LOCAL_TAB' && this.bc) {
      this.bc.postMessage(payload);
    } else if (via === 'P2P') {
      if (this.fastConn && this.fastConn.open && (payload.t === '_ping' || payload.t === '_pong')) {
        this.fastConn.send(payload);
      } else if (this.relConn && this.relConn.open) {
        this.relConn.send(payload);
      } else if (this.fastConn && this.fastConn.open) {
        this.fastConn.send(payload);
      }
    } else if (this.mqtt && this.mqtt.connected) {
      this.mqtt.publish(MQTT_PREFIX + this.roomCode, JSON.stringify(payload));
    }
  }

  // Send high-frequency unreliable/unordered gameplay packet (60Hz GGPO input)
  sendFast(payload) {
    payload.from = this.myId;
    if (this.transport === 'LOCAL_TAB' && this.bc) {
      this.bc.postMessage(payload);
      return;
    }
    if (this.fastConn && this.fastConn.open) {
      this.fastConn.send(payload);
      return;
    }
    if (this.relConn && this.relConn.open) {
      this.relConn.send(payload);
      return;
    }
    if (this.mqtt && this.mqtt.connected) {
      this.mqtt.publish(MQTT_PREFIX + this.roomCode, JSON.stringify(payload));
    }
  }

  // Send reliable ordered lobby/control packet
  sendReliable(payload) {
    payload.from = this.myId;
    payload._rid = ++this.relSeq;
    if (this.transport === 'LOCAL_TAB' && this.bc) {
      this.bc.postMessage(payload);
      return;
    }
    let sent = false;
    if (this.relConn && this.relConn.open) {
      this.relConn.send(payload);
      sent = true;
    }
    if (!sent && this.mqtt && this.mqtt.connected) {
      this.mqtt.publish(MQTT_PREFIX + this.roomCode, JSON.stringify(payload));
    }
  }

  _startPingLoop() {
    this.pingInterval = setInterval(() => {
      if (!this.connected) return;
      const now = performance.now();
      this.sendFast({ t: '_ping', ts: now });
      // Detect silent disconnect after 9 seconds without any packets
      if (this.lastRemoteRxAt > 0 && now - this.lastRemoteRxAt > 9000) {
        this.connected = false;
        this.remoteId = null;
        this._emitStatus('CONNECTION TIMED OUT');
        if (this.cb.onPeerDisconnected) this.cb.onPeerDisconnected();
      }
    }, 500);
  }

  recommendedInputDelay() {
    if (this.transport === 'LOCAL_TAB') return 0;
    if (this.rtt <= 32) return 0;
    if (this.rtt <= 85) return 1;
    if (this.rtt <= 155) return 2;
    return 3;
  }
}
