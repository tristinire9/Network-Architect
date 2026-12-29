# Network Architect

A first-person, low-poly 3D game about building real networks. Drive from site to site, talk to the client, buy kit, mount it, cable it port to port, configure it, prove it works and get paid. Built around the CompTIA Network+ (N10-009) objectives.

Play: https://network-architect.onrender.com (desktop browser, keyboard and mouse)

| Job | What it teaches |
|---|---|
| The Spare Room | Tutorial: router, DHCP, NAT, secure Wi-Fi |
| Copper Kettle | Guest Wi-Fi kept away from card payments |
| Larkspur and Webb | VLANs, trunks, VLSM subnetting |
| Hollin Primary | PoE budgets, access points, redundant links and STP |
| Quayside Freight | Fibre, distance limits, electrical noise |
| Brightwater Library | Troubleshooting a network somebody else broke |
| Fernhill Day Clinic | Segmentation, least-privilege rules, RADIUS, hardening |
| Tally Hardware | VPN, routing, port forwarding, screened subnet |
| Northline Hall 3 | Spine and leaf, OSPF, equal-cost paths |

A simulation of what you actually built decides whether you pass, so any design that meets the client's needs works.

## Controls

WASD walk, Shift run, C crouch, Z zoom. E or click to use, F configure, X unplug or take down. 1 hands, 2 cable, 3 tester. B supplier, I van stock, J job sheet, M network map, T terminal, V Wi-Fi analyser, K codex, R run checks, H help, Esc pause. Progress is saved in your browser.

## Develop

```bash
npm install
npm run dev
npm test
```

Browser check (needs Playwright with Chromium): `npm run build && node tests/e2e/run.mjs`

| Folder | Holds |
|---|---|
| `src/sim` | Network simulation, equipment catalogue, grading, terminal. No browser code |
| `src/engine` | three.js world, player, devices, cables |
| `src/ui` | Panels and HUD |
| `src/content` | Sites, reference solutions, codex, quiz |
| `src/core` | State, actions, saves |

Design: [docs/PLAN.md](docs/PLAN.md), including which exam objectives are played and which are only taught. Interfaces: [docs/CONTRACTS.md](docs/CONTRACTS.md).

This is an unofficial study aid. It is not affiliated with or endorsed by CompTIA. Network+ is a trademark of CompTIA.
