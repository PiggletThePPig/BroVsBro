# BRO VS BRO ⚡

**Fast, fair, WarioWare-style 1v1 competitive browser mini-games with true GGPO-style deterministic rollback netcode.**

Play live on itch.io: **https://pigglettheppig.itch.io/bro-vs-bro**

---

## Netcode Architecture (Speed, Accuracy & Fairness)

- **100% Symmetrical GGPO-Style Rollback (`src/engine/rollback.js`)**: Both players run the exact same deterministic 60Hz fixed-timestep simulation (`mulberry32` seeded PRNG inside game state + pure-JS deterministic trig LUT + quantized inputs). Zero host advantage!
- **Auto-Tuned Input Delay (`0f`–`3f`)**: Measures live RTT/jitter and picks the lowest delay automatically (`0f` on LAN/low ping), with manual override in the lobby.
- **Unreliable P2P WebRTC DataChannels + Redundant Input History (`src/engine/network.js`)**: Sends 60Hz input packets over an unordered/unreliable WebRTC DataChannel (`maxRetransmits: 0`) bundling the last 12 frames of input so Wi-Fi packet loss causes zero TCP stalls.
- **3-Tier Transport Failover**:
  1. `BroadcastChannel` (0ms same-browser multi-tab testing)
  2. PeerJS WebRTC P2P (Port 443 signaling + Google/Cloudflare STUN + OpenRelay TURN)
  3. Built-in zero-dependency MQTT-over-WSS multi-broker failover (`src/engine/mqttLite.js`)
- **Clock Sync & Checksum Resync Safety Net**: Gently stretches frames when ahead of your opponent and runs periodic 32-bit FNV-1a state checksums with automatic snapshot resync.

---

## The 12-Game Catalogue

| # | Game | Vibe / Mechanics |
|---|------|------------------|
| 1 | **BROHOGG** | Simplified 3-screen Nidhogg with 1 elevation step per side. High/Low sword stance, lunge, blade clash, sword throw, unarmed disarm kick, `GO >>>` priority & victory gates! |
| 2 | **SLAP DOWN** | Mario Party Jamboree-style slap mind-game. Slap windup leaves you wide open for 2x Counter Slaps; Matrix Dodge grants instant punish cancel; Feint baits early dodges! |
| 3 | **BUMPER BROS** | Mario Party Bumper Balls! Momentum ball physics, elastic ram collisions, power charge boost, and a shrinking island rim! |
| 4 | **STREET BRO** | Simple, crisp 1v1 fighting game with identical fighters and zero special moves. Fast Punch, Heavy/Low/Jump Kick, Hold-Back or button Block with Guard Break! |
| 5 | **AIR BRO-CKEY** | 4x sub-stepped high-speed air hockey supporting both Mouse and Keyboard at identical fair max mallet speed! |
| 6 | **HIGH NOON** | Western quick-draw standoff with cheeky fakeouts and millisecond reaction readouts! |
| 7 | **SMASH BALL** | Lethal League-inspired ricochet cage duel with accelerating ball speeds, aiming, bunts, and escalating hitstop! |
| 8 | **TANK DUEL** | Symmetrical cover arenas with 2-bounce bank-shot tank shells and 1-hit KOs! |
| 9 | **HEX DROP** | Crumbling tile spleef arena with a gap-leaping Shove Dash! |
| 10 | **BRO VOLLEY** | Classic arcade 1v1 bouncy slime volleyball with jump spikes! |
| 11 | **TRON BROS** | Blazing neon light-cycle grid battle with 1-turn input buffering and Turbo Boost! |
| 12 | **CROWN CHASE** | Symmetrical 2D platformer King-of-the-Crown with jump pads, double jump, and Dash-Steal! |

---

## Scripts & Auto-Deploy

```powershell
# Local dev server
npm run dev

# Run automated determinism, GGPO rollback (15% packet loss), and bot tests
npm test

# Build & instantly push dist/ to itch.io via butler
npm run deploy
# (or double-click deploy-itch.bat)

# Watch src/ for saves -> auto-test, rebuild, and push to itch.io via butler
npm run watch-deploy
# (or double-click watch-deploy.bat)
```
