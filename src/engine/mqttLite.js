// Lightweight pure-browser MQTT v3.1.1 over WebSocket client (QoS 0).
// Zero external dependencies, automatic multi-broker failover.

const BROKERS = [
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
  'wss://test.mosquitto.org:8081/mqtt'
];

const enc = new TextEncoder();
const dec = new TextDecoder();

function encodeVarLen(len) {
  const out = [];
  do {
    let digit = len % 128;
    len = Math.floor(len / 128);
    if (len > 0) digit |= 0x80;
    out.push(digit);
  } while (len > 0);
  return out;
}

function encodeUtf8Str(str) {
  const bytes = enc.encode(str);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function buildPacket(headerByte, payloadParts) {
  let total = 0;
  for (const p of payloadParts) total += p.length;
  const vl = encodeVarLen(total);
  const buf = new Uint8Array(1 + vl.length + total);
  buf[0] = headerByte;
  for (let i = 0; i < vl.length; i++) buf[1 + i] = vl[i];
  let off = 1 + vl.length;
  for (const p of payloadParts) {
    buf.set(p, off);
    off += p.length;
  }
  return buf;
}

export class MqttLiteClient {
  constructor(clientId, onMessage, onStateChange) {
    this.clientId = clientId;
    this.onMessage = onMessage;
    this.onStateChange = onStateChange || (() => {});
    this.ws = null;
    this.brokerIdx = 0;
    this.connected = false;
    this.destroyed = false;
    this.topics = new Set();
    this.packetId = 1;
    this.pingTimer = null;
    this.connectTimer = null;
    this.rxBuf = new Uint8Array(0);
  }

  connect() {
    if (this.destroyed) return;
    this._clearTimers();
    if (this.ws) {
      try { this.ws.close(); } catch (_) {}
      this.ws = null;
    }
    this.connected = false;
    const url = BROKERS[this.brokerIdx % BROKERS.length];
    let ws;
    try {
      ws = new WebSocket(url, 'mqtt');
    } catch (_) {
      this._failover();
      return;
    }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    this.connectTimer = setTimeout(() => {
      if (!this.connected && this.ws === ws) {
        try { ws.close(); } catch (_) {}
        this._failover();
      }
    }, 3200);

    ws.onopen = () => {
      if (this.ws !== ws) return;
      const proto = encodeUtf8Str('MQTT');
      const flags = new Uint8Array([0x04, 0x02, 0x00, 30]); // v3.1.1, clean session, keepalive 30s
      const cid = encodeUtf8Str(this.clientId);
      ws.send(buildPacket(0x10, [proto, flags, cid]));
    };

    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      const chunk = new Uint8Array(ev.data);
      const merged = new Uint8Array(this.rxBuf.length + chunk.length);
      merged.set(this.rxBuf, 0);
      merged.set(chunk, this.rxBuf.length);
      this.rxBuf = merged;
      this._drainRx();
    };

    ws.onerror = () => {
      // onclose handles failover
    };

    ws.onclose = () => {
      if (this.ws !== ws || this.destroyed) return;
      const wasConnected = this.connected;
      this.connected = false;
      this._clearTimers();
      if (wasConnected) this.onStateChange(false);
      this._failover();
    };
  }

  _failover() {
    if (this.destroyed) return;
    this.brokerIdx = (this.brokerIdx + 1) % BROKERS.length;
    this.connectTimer = setTimeout(() => this.connect(), 800);
  }

  _clearTimers() {
    if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = null; }
    if (this.connectTimer) { clearTimeout(this.connectTimer); this.connectTimer = null; }
  }

  _drainRx() {
    let off = 0;
    const buf = this.rxBuf;
    while (off + 2 <= buf.length) {
      const type = buf[off] >> 4;
      const flags = buf[off] & 0x0f;
      let mult = 1;
      let remLen = 0;
      let pos = off + 1;
      let encoded = 0;
      let complete = false;
      do {
        if (pos >= buf.length) break;
        encoded = buf[pos++];
        remLen += (encoded & 127) * mult;
        mult *= 128;
        if ((encoded & 128) === 0) {
          complete = true;
          break;
        }
      } while (pos < off + 5);

      if (!complete || pos + remLen > buf.length) break;
      const bodyStart = pos;
      const bodyEnd = pos + remLen;

      if (type === 2 && remLen >= 2 && buf[bodyStart + 1] === 0) {
        // CONNACK OK
        this.connected = true;
        if (this.connectTimer) { clearTimeout(this.connectTimer); this.connectTimer = null; }
        this.pingTimer = setInterval(() => {
          if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(new Uint8Array([0xc0, 0x00]));
          }
        }, 20000);
        for (const t of this.topics) this._sendSubscribe(t);
        this.onStateChange(true);
      } else if (type === 3) {
        // PUBLISH
        const tLen = (buf[bodyStart] << 8) | buf[bodyStart + 1];
        const topic = dec.decode(buf.subarray(bodyStart + 2, bodyStart + 2 + tLen));
        const qos = (flags >> 1) & 3;
        const payStart = bodyStart + 2 + tLen + (qos > 0 ? 2 : 0);
        const payload = dec.decode(buf.subarray(payStart, bodyEnd));
        if (this.onMessage) this.onMessage(topic, payload);
      }

      off = bodyEnd;
    }
    this.rxBuf = off > 0 ? buf.slice(off) : buf;
  }

  subscribe(topic) {
    this.topics.add(topic);
    if (this.connected) this._sendSubscribe(topic);
  }

  unsubscribe(topic) {
    this.topics.delete(topic);
  }

  _sendSubscribe(topic) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const pid = this.packetId++;
    const hdr = new Uint8Array([(pid >> 8) & 0xff, pid & 0xff]);
    const tBytes = encodeUtf8Str(topic);
    const qos = new Uint8Array([0x00]);
    this.ws.send(buildPacket(0x82, [hdr, tBytes, qos]));
  }

  publish(topic, text) {
    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    const tBytes = encodeUtf8Str(topic);
    const pBytes = enc.encode(text);
    this.ws.send(buildPacket(0x30, [tBytes, pBytes]));
    return true;
  }

  destroy() {
    this.destroyed = true;
    this._clearTimers();
    if (this.ws) {
      try { this.ws.close(); } catch (_) {}
      this.ws = null;
    }
  }
}
