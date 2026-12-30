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

## The 14-Game Catalogue

| # | Game | Style & Mechanics |
|---|------|-------------------|
| 1 | **BROHOGG** | *Ukiyo-e Ink-Wash Samurai* — 3 screens, 1 elevation step per side, exact diamond sword-point kills, blade clangs, sword throws, `GO >>>` priority & Torii victory gates. |
| 2 | **SLAP DOWN** | *90s Japanese Variety TV Show* — Mario Party Jamboree-style Hold/Release `SPACE` windup & bait, `S/SHIFT` Duck cleanly below the SLAP LINE, instant punish counter! |
| 3 | **BUMPER BROS** | *Sunny Toy-Diorama Tropical Island* — Pure momentum ball rolling & elastic knockback on a shrinking island! |
| 4 | **STREET BRO** | *Golden-Hour Neon Chinatown Alley* — Identical fighters, zero special moves, always-visible taped fists, crouching low kicks, hold-back/button Guard! |
| 5 | **AIR BRO-CKEY** | *80s Chrome Arcade Table* — 4x sub-stepped air hockey with 45° beveled bank corners (zero corner traps)! |
| 6 | **PALM PUSH** | *Sunlit Tatami Zen Dojo* — 1-button Push Hands balance mind-game! Loose & Stiff look identical; double-tap `SPACE` for token push or hold 3s+ for full power; fresh-stiff punishment, first-mover clash advantage, and subtle natural ankle wobble! |
| 7 | **POINT SLAP** | *WarioWare Pop-Art Close-Up* — Rock-Paper-Scissors for first turn -> `3-2-1` Point vs Look Away -> match to BOOM SLAP & go again until their face turns RED RED RED! |
| 8 | **HIGH NOON** | *Spaghetti-Western Pulp Saloon* — Quick-draw standoff with cheeky crow fakeouts & millisecond reaction readouts! |
| 9 | **SMASH BALL** | *Graffiti Underground Subway Cage* — Ricochet bat duel with clean low-speed readability scaling into Mach-speed shockwaves & hitstop! |
| 10 | **TANK DUEL** | *Wooden Toybox Desk (Wii Play)* — Deliberate 1.2s reload, max 2 live shells, 2-bounce bank shots around painted wooden blocks! |
| 11 | **HEX DROP** | *Floating Pastel Sky-Cloud Island* — Large circular grid of crumbling small waffle squares with small caped Bros! |
| 12 | **BRO VOLLEY** | *Retro 70s Surf Beach* — Articulated palm-up bump hand + `SPACE` forward swipe for real downward spikes! |
| 13 | **TRON BROS** | *80s Vaporwave CRT Grid* — Neon light-cycle speeders with 1-turn input buffer & Turbo Boost! |
| 14 | **CROWN CHASE** | *Storybook Royal Castle Courtyard* — Platformer crown chase with inertial `SPACE` Sprint (fast with skid braking) vs turn-on-a-dime juking! |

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
