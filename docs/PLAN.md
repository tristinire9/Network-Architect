# Network Architect: game plan

First-person, low-poly 3D. You run a one-van network installation firm. Each client has a real building and a real problem. You read the job sheet, walk the site, buy kit, mount it, cable it port to port, configure it, prove it works, and get paid. Everything teaches or tests CompTIA Network+ (N10-009).

Technical contracts, file ownership and agent briefs: `CONTRACTS.md`.

## 1. Pillars

1. **Hands first.** Kit is a physical thing on a shelf. Cables go into the port you are looking at.
2. **The network is real.** A simulation decides whether packets arrive. Any design that meets the outcomes passes.
3. **Every site asks a different question.** New purpose, new constraint, new topology.
4. **Failure explains itself.** "Till 2 has no default gateway", never just "wrong".

Cut on purpose: combat, driving, hiring, energy meters, van cosmetics, cable crimping minigames, multiplayer, touch controls, IPv6 simulation, QoS simulation, 802.1X on wired ports.

## 2. Core loop

1. **Workshop (hub).** A small garage with the van and a job board. Pick a job sheet.
2. **Travel.** A travel card with the destination and one exam tip.
3. **Brief.** Speak to the client: needs, constraints, address facts, budget. Requirements are listed from the start.
4. **Survey.** Walk the building: racks, wall and ceiling mounts, jacks, distances, metal shelving, noisy machinery, neighbouring Wi-Fi.
5. **Buy.** The supplier app delivers straight to the van stock. Budget first, then your own cash. Unused stock is refunded in full, so nobody can get stuck.
6. **Install.** Hold an item, place it on a green ghost, fit transceivers, choose a cable, click port to port. Length is measured from the building.
7. **Configure.** Aim at a device and press F. Forms by capability, with an optional command line for tests and `show` commands.
8. **Test.** Link lights, cable tester, Wi-Fi analyser, terminal, network map, then the check list (R).
9. **Hand over.** Submit, get graded, see why, answer three debrief questions, get paid. The next site unlocks.

Stars: 1 = all requirements; +1 = all bonuses; +1 = under the target spend with no warnings left. Sites can be replayed; pay only for improvement.

Typical length: 10 minutes for the first site, 30-45 for the last. Total roughly 3-4 hours.

## 3. Sites

Order is difficulty order; each unlocks the next. Budgets are first estimates; D tunes them from the reference solutions. Required outcomes are plain; **bonus** outcomes are marked B.

### 0. `hub`: The Workshop
Garage, van, job board, workbench, tool chest. No grading. Also the title backdrop.

### 1. `home`: The Spare Room (home office, tutorial)
- **Client**: Priya Nair, accountant starting remote work on Monday. Two-bedroom flat.
- **Topology**: star around one SOHO router. ISP by DHCP.
- **Given**: `ont`, `pc`, `nas`, `printer`, `laptop`, `mobile`.
- **Outcomes**: PC and laptop reach the web by name; encrypted Wi-Fi; PC to NAS at 900 Mbps; router has a strong password and no cleartext management. B: phone in the bedroom gets 100 Mbps, which needs a sensible router position (two possible mounts).
- **Budget** about 260. **Teaches** 1.2, 1.5, 1.7, 2.3, 3.4, 4.3. Guided step by step with highlighted targets.

### 2. `cafe`: Copper Kettle (guest Wi-Fi beside card payments)
- **Client**: Tom Adeyemi. Long narrow corner cafe, counter, kitchen, back office, brick walls, noisy neighbours on 2.4 GHz channels 1 and 6 and a microwave oven.
- **Topology**: router or small firewall, managed PoE switch, one or two APs.
- **Given**: ISP with DHCP, 2 `pos`, office `pc`, `printer`, 3 guest devices (`tablet`, `mobile`, `laptop`), staff `tablet`.
- **Outcomes**: tills reach the payment host on https; guests reach the internet; guests cannot reach tills, office or printer; guests on a separate subnet from the tills; Wi-Fi at least -67 dBm with 50 Mbps at each table. B: no channel overlap; guest network uses captive portal and client isolation.
- **Budget** about 1300. **Teaches** 1.4, 2.2, 2.3, 4.1, 4.3.
- **Trap**: one flat home router. Everything is online, and guests can reach the tills.

### 3. `office`: Larkspur and Webb (small office, VLANs and subnetting)
- **Client**: Dana Webb, office manager. Open-plan floor, two rooms, a comms cupboard with a 12U rack, patch panel already wired to wall jacks.
- **Topology**: collapsed core. Router-on-a-stick or layer 3 switch both work.
- **Given**: ISP with a static /30, `patch-24`, 8 `jack-2`, 3 sales `pc`, 2 finance `pc`, 2 `printer`, `server-tower` (files, may run DHCP and DNS), 2 `phone-voip`.
- **Address rule**: only `10.20.0.0/24` may be used. Sales needs 100 hosts, finance 50, servers 10, voice 25. This forces VLSM (/25, /26, /27, /28).
- **Outcomes**: four separate segments; subnets inside the block and big enough; clients addressed by DHCP; everyone reaches the internet and the file server; sales cannot reach finance; `files.larkspur.example` resolves internally; phones powered. B: servers on static addresses; switch hardened with unused ports shut.
- **Budget** about 2300. **Teaches** 1.7, 2.1, 2.2, 2.4, 3.4, 4.3.
- **Trap**: a trunk that is left as an access port; a pool with the wrong gateway.

### 4. `school`: Hollin Primary (PoE, access points, resilience)
- **Client**: Marcus Bell, site manager. Corridor with four classrooms, hall, office. Main rack (MDF) in the office, second rack (IDF) at the far end, about 70 m of cable away.
- **Topology**: hierarchical, two switches with redundant uplinks.
- **Given**: ISP, 4 staff `laptop`, 8 pupil `tablet`, 4 `camera-ip`, 2 `camera-ptz`, 3 `phone-voip`, `server-tower`, office `pc`.
- **Outcomes**: every PoE device powered; staff and pupil SSIDs in separate networks; pupils reach the internet and not staff or cameras; every classroom device at least -67 dBm; cameras reach the recorder; any single link between switches can fail; no loop. B: both racks' switches on UPS; a non-overlapping channel plan with no overloaded AP.
- **Budget** about 4500. **Teaches** 1.6, 2.2, 2.3, 2.4, 3.3, 5.4.
- **Trap**: a small PoE switch runs out of watts; redundant links between unmanaged switches cause a storm.

### 5. `warehouse`: Quayside Freight (distance, fibre, interference)
- **Client**: Ines Duarte, operations. Office block, racking hall with conveyor machinery (`emi` zone), and a gatehouse 180 m away through a duct.
- **Topology**: extended star with fibre links between three zones.
- **Given**: ISP, office `pc` x2, `server-rack` (stock system, 10G), 5 `scanner`, 3 `camera-ptz`, gate `pc`, gate `camera-ptz`, conveyor controller `pc`.
- **Outcomes**: gatehouse online at 900 Mbps; conveyor controller runs clean through the machinery zone; scanners stay above -67 dBm among steel racking; scanner network separate from office; cameras powered; load test of all cameras, scanners and stock sync at once. B: 10 Gbps between office and hall; no leftover physical errors.
- **Budget** about 6500. **Teaches** 1.5, 2.3, 2.4, 5.2, 5.4.
- **Trap**: copper to the gatehouse; multimode modules on single-mode fibre; unshielded cable near the conveyor.

### 6. `library`: Night Shift at Brightwater Library (troubleshooting)
- **Client**: Joan Okafor, duty librarian, at night. The network is already built and broken. Small parts budget.
- **Topology**: two-floor star, main switch and upstairs switch, one router, 2 APs. No redesign required.
- **Faults** (seven): bad termination on a public PC's cable; wrong mask and gateway on the catalogue PC; a visitor's `rt-home` handing out addresses (rogue DHCP); upstairs trunk missing a VLAN; duplex mismatch on the print server; an unmanaged switch patched to itself through the wall causing a loop; staff DNS pointing at a dead server.
- **Outcomes**: each group of users works again; no rogue DHCP; no storm; clean links; four tickets answered with the right root cause; one question on the order of the troubleshooting method. B: every device hardened; both APs off the same channel.
- **Budget** about 150. **Teaches** 5.1, 5.2, 5.3, 5.4, 5.5, 4.2.
- **Difference**: graded on finding causes. Wrong diagnoses cost score.

### 7. `clinic`: Fernhill Day Clinic (segmentation and hardening)
- **Client**: Dr. Samir Haddad and an auditor's list. Reception, two consulting rooms, imaging room with concrete walls, server room.
- **Topology**: firewall at the core with least-privilege rules between segments.
- **Given**: ISP static /30, 3 `med-monitor`, `med-imaging`, `server-rack` for records (`https`, `sql`), `server-tower` for directory, RADIUS and logs, 3 staff `laptop` enrolled for enterprise Wi-Fi, reception `pc`, visitor `mobile` x2, `printer`.
- **Outcomes**: monitors reach the records server on `https` only; imaging sends `dicom` to records; medical kit has no internet and is unreachable from staff and visitors; staff reach records over https, never `sql`; staff Wi-Fi is WPA2/WPA3 Enterprise through RADIUS; visitors get internet only; all network kit hardened. B: syslog, NTP and SNMPv3 to the monitoring server; UPS for the server room; edge ports protected.
- **Budget** about 4200. **Teaches** 3.2, 4.1, 4.2, 4.3, 1.4.
- **Trap**: an "allow any" rule above the denies.

### 8. `branches`: Tally Hardware (WAN, VPN, screened subnet)
- **Client**: Grace Tally. Head office and two shops, shown as three small buildings on one street block. No cable path between them; each has its own ISP handoff, and head office has two.
- **Topology**: hub and spoke over site-to-site VPN. Static routes or OSPF.
- **Given**: 4 ISP handoffs with static addresses, stock server and web shop server at head office, 2 `pos`, 2 `pc` and a `printer` in the shops, office `pc` x2.
- **Outcomes**: shops reach the stock server through an encrypted tunnel; shop to shop traffic works; no overlapping subnets; everyone browses the web; `shop.tally.example` is reachable from the internet on https; the web server cannot open connections to the inside (screened subnet). B: head office browsing survives the loss of its main ISP (floating static route); every tunnel uses AES-256 with IKEv2.
- **Budget** about 4000. **Teaches** 1.3, 2.1, 3.4, 3.5, 4.3.
- **Trap**: both shops on `192.168.1.0/24`; a missing return route.

### 9. `datacentre`: Northline Hall 3 (spine and leaf)
- **Client**: Yuki Tanaka, hosting. Raised floor, four racks: three for compute and storage, one for the network edge.
- **Topology**: two spines, three leaves, routed links with OSPF and equal-cost paths, firewall edge.
- **Given**: `isp-10g`, 6 `server-rack` (2 per rack), two of them storage, all using `xe0`; a management `pc` at the crash cart.
- **Outcomes**: every server reaches every other at 10 Gbps; each rack in its own subnet; any one leaf-to-spine link or either spine can fail; combined load test across racks; servers reach the internet through the edge. B: 9000-byte MTU between storage and compute; all racks on UPS; all kit hardened.
- **Budget** about 45000. **Teaches** 1.6, 1.8, 2.1, 3.3, 5.4.
- **Trap**: one spine passes everything except the failure test; a three-tier layer 2 design blocks half its links.

### Mechanics by site

| | home | cafe | office | school | warehouse | library | clinic | branches | datacentre |
|---|---|---|---|---|---|---|---|---|---|
| New idea | plug and address | isolate guests | VLANs, VLSM | PoE, STP | fibre, EMI | diagnose | least privilege | VPN, NAT | ECMP, scale |
| VLANs | | x | x | x | x | x | x | x | |
| Wi-Fi | x | x | | x | x | x | x | | |
| Routing beyond default | | | x | | | | x | x | x |
| Fibre or DAC | | | | optional | x | | | | x |
| Resilience | | | | x | | | | bonus | x |

## 4. Network+ N10-009 coverage

Domain weights: 1 Concepts 23%, 2 Implementation 20%, 3 Operations 19%, 4 Security 14%, 5 Troubleshooting 24%.

**Played** = you do it and the simulation grades it. **Partly** = some of it is played, the rest is codex and quiz. **Taught** = codex, quiz and debrief only. Every objective has a codex entry and quiz questions. This game supports exam study; it does not replace a full course.

| No. | Objective | Status | Played in | Codex and quiz only |
|---|---|---|---|---|
| 1.1 | Explain concepts related to the OSI reference model | Taught | failure messages name the layer | the seven layers themselves |
| 1.2 | Compare and contrast networking appliances, applications, and functions | Partly | all sites | proxies, load balancers, IDS/IPS, CDN, QoS, SAN |
| 1.3 | Summarize cloud concepts and connectivity options | Taught | VPN at branches is related | NFV, VPC, service and deployment models |
| 1.4 | Explain common networking ports, protocols, services, and traffic types | Partly | cafe, clinic rules by service | remaining ports, GRE, ESP/AH, multicast, anycast |
| 1.5 | Compare and contrast transmission media and transceivers | Played | home, warehouse, datacentre | coax, plenum, cellular, satellite, Fibre Channel, MPO |
| 1.6 | Compare and contrast network topologies, architectures, and types | Partly | star, collapsed core, hub and spoke, spine and leaf | mesh, point to point, three-tier in depth |
| 1.7 | Given a scenario, use appropriate IPv4 network addressing | Played | home, office, branches | classes |
| 1.8 | Summarize evolving use cases for modern network environments | Taught | | SDN, SD-WAN, VXLAN, zero trust, SASE, IaC, IPv6 |
| 2.1 | Explain characteristics of routing technologies | Played | office, branches, datacentre | BGP, EIGRP; FHRP is available to use but never required |
| 2.2 | Given a scenario, configure switching technologies and features | Played | cafe, office, school, library | voice VLAN detail, MST |
| 2.3 | Given a scenario, select and configure wireless devices and technologies | Played | home, cafe, school, warehouse | 6 GHz, mesh, ad hoc, antenna types |
| 2.4 | Explain important factors of physical installations | Partly | school, warehouse, office | power, cooling, fire suppression, locks |
| 3.1 | Explain the purpose of organizational processes and procedures | Taught | network map as living documentation | IPAM, SLA, change and life-cycle management |
| 3.2 | Given a scenario, use network monitoring technologies | Partly | clinic: SNMPv3, syslog, NTP | flow data, baselines, SIEM, port mirroring |
| 3.3 | Explain disaster recovery (DR) concepts | Partly | failure tests, UPS | RPO, RTO, MTTR, MTBF, site types |
| 3.4 | Given a scenario, implement IPv4 and IPv6 network services | Partly | DHCP, relay, reservations, DNS, NTP | SLAAC, DNSSEC, DoH/DoT, PTP |
| 3.5 | Compare and contrast network access and management methods | Partly | site-to-site VPN, SSH versus Telnet | client VPN, jump box, console, out-of-band |
| 4.1 | Explain the importance of basic network security concepts | Partly | segmentation, RADIUS | CIA, PKI, SAML, compliance, honeypots |
| 4.2 | Summarize various types of attacks and their impact to the network | Partly | rogue DHCP | DoS, VLAN hopping, ARP and DNS poisoning, evil twin, social engineering |
| 4.3 | Given a scenario, apply network security features, defense techniques, and solutions | Played | clinic, cafe, branches | 802.1X, MAC filtering, URL filtering |
| 5.1 | Explain the troubleshooting methodology | Partly | library tickets | full seven steps |
| 5.2 | Given a scenario, troubleshoot common cabling and physical interface issues | Played | library, warehouse | crosstalk types |
| 5.3 | Given a scenario, troubleshoot common issues with network services | Played | library, and every site's failures | |
| 5.4 | Given a scenario, troubleshoot common performance issues | Partly | school, warehouse, datacentre load tests | jitter, latency tuning |
| 5.5 | Given a scenario, use the appropriate software or hardware tool to solve networking problems | Partly | ping, tracert, nslookup, arp, show commands, cable tester, Wi-Fi analyser | protocol analyser, toner, taps, Nmap |

Titles were written from knowledge of the published outline and only partly cross-checked online, since the official PDF could not be fetched here. Check them against comptia.org before any marketing claim. The game is unofficial and must say "not affiliated with or endorsed by CompTIA" on the title screen.

## 5. Visual direction: "Docket and Toolbox"

An honest trade look: enamel paint, printed job dockets, label-maker tape, daylight. Flat-shaded low poly with crisp chamfered shapes, matte materials, visible facets. Nothing glows except link lights and lamps.

**World palette**

| Use | Hex |
|---|---|
| Enamel green (your van, doors, brand) | `#1F5A4C` |
| Signal yellow (interaction, tools) | `#F4C21B` |
| Putty (network kit bodies) | `#C9C6B4` |
| Gunmetal (racks, port recesses) | `#3A4144` |
| Brick | `#A85C44` |
| Plaster | `#E4E6DC` |
| Birch wood | `#CDA873` |
| Slate floor | `#7C8788` |
| Leaf | `#6E9A4B` |
| Fault red | `#D8412F` |

Brands differ by face stripe: Hearth `#E07A3E`, Fieldgate `#2D6A8E`, Palisade `#B5342A`, Ledger `#2E7D5B`, Meridian `#4B4F87`, Halo `#F7F7F2`, Plainway `#8C8C84`.

**Light per site** (sky / sun): hub `#BFD8D6` / `#FFF1D0` morning; home `#CFE3EA` / `#FFE9C7`; cafe `#F3D9B1` / `#FFC98A` low sun; office `#C9DCE6` / `#FFFFFF` noon; school `#A9D3E8` / `#FFF6DD`; warehouse `#B9C2C4` / `#E8EEF0` overcast; library `#1E2A3A` / `#8FA6C8` moonlight with warm lamps `#FFC46B`; clinic `#DCEBE8` / `#FFFFFF`; branches `#F0B58A` / `#FF9F5A` sunset; datacentre `#20282B` / `#DDEBE6` cool strip lights with a few warm work lamps. Dark scenes must still leave ports clearly readable.

**Interface**: printed docket sheets over the 3D view, not glass panels.

| Use | Hex |
|---|---|
| Docket paper | `#E9EFE3` |
| Ruled lines | `#B9C8B8` |
| Ink | `#17322B` |
| Secondary ink | `#4C6259` |
| Header band | `#1F5A4C`, text `#F4F7EE` |
| Primary button | `#F4C21B`, text `#17322B` |
| Pass / warn / fail | `#2E7D4F` / `#9A6200` / `#B3301F`, always with a word or icon |
| Label tape (prompts, port labels) | `#17191A`, text `#F6F6F0` |
| Terminal | `#17251F`, text `#D9E8C9` |

- Type, system stacks only: headings and labels `"Roboto Condensed","Arial Narrow","Avenir Next Condensed",sans-serif`, semi-bold; body `"Segoe UI","Helvetica Neue",Roboto,Arial,sans-serif` 16 px; data `ui-monospace,"Cascadia Mono",Menlo,Consolas,monospace`. No all-caps sentences.
- Shape: square corners (2 px), 1 px rules, a perforated top edge and a job number on job sheets, a rubber-stamp mark for pass or fail on results. No gradients, blur or glow.
- HUD: requirement tally top left as a small docket, budget top right, aim prompt as label tape just under the centre, tool strip bottom centre. Keep the middle clear.
- Motion: docket slides 160 ms; stamp 200 ms; respects reduced motion.
- Sound: synthesised clicks, clunks, soft footsteps, two-note pass and fail. No music.

## 6. Writing

Plain, dry, friendly British-neutral English. Clients speak in terms of their problem, never in jargon. The brief says what, not how. Technical terms appear with a one-line meaning the first time and link to the codex. Hints come in order: where to look, then what to check, then what to do.

## 7. Work split

| Agent | Delivers |
|---|---|
| INT | core state, actions, save, entry point, end-to-end tests, Render static site |
| A SIM | catalogue, config model, geometry, simulation, requirements, terminal |
| B ENGINE | 3D world, player, device and cable models, picking, sound |
| C UI | every panel, HUD, styling |
| D CONTENT | hub and nine sites, reference solutions, codex, quiz, tips, tutorial |

**Order**: INT core and A's data files first (minutes, not a phase), then all in parallel, then D validates against the real simulation, then INT end-to-end and deploy.

**Slice to protect if time runs short**: home, cafe, office and library complete with full UI. Then school, warehouse, clinic, branches, datacentre in that order. A site ships only when its reference solution passes in tests.

**Done means**: `npm test` green, `npm run build` clean, every site solvable by reference solution in a real browser with no console errors, one site completed by real mouse and keyboard, and the static site live.
