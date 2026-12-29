# Network Architect: technical contracts

This file is binding. If code and this file disagree, the code is wrong. If this file is ambiguous, choose the simplest reading, note it in your final report, and do not edit another owner's file. Game design is in `PLAN.md`.

Contents: 1 Rules and file ownership, 2 Units and geometry, 3 Vocabularies, 4 Catalogue, 5 Device config, 6 Site definition, 7 Game state, 8 Core API and events, 9 Interaction and controls, 10 Simulation API and semantics, 11 Requirements and grading, 12 Engine API, 13 UI API, 14 Content API, 15 Debug hook, 16 Worked example, 17 Task assignments.

## 1. Rules and file ownership

- Vite + three.js, plain JS ES modules, JSDoc types. No TypeScript, no backend, no runtime network requests, no external assets, fonts or CDNs. Only runtime dependency: `three`.
- `src/sim`, `src/core` and `src/content` never import `three`, never touch the DOM at import time, and run in plain Node (Vitest).
- Dependency direction: `sim` imports nothing outside `sim`. `content` imports only `sim` (tests may use `core`). `core` imports `sim` and `content`. `engine` and `ui` import `sim`, `content`, `core`, and never each other.
- All data is plain JSON. Absent optional field = the stated default. Ids are kebab-case. All imports carry the `.js` extension.
- Named exports only. Exported names below are exact. Extra internal files are allowed inside your own directory.

| Path | Owner |
|---|---|
| `package.json`, `vite.config.js`, `index.html`, `render.yaml`, `README.md` | INT |
| `src/main.js` | INT |
| `src/core/bus.js`, `store.js`, `state.js`, `actions.js`, `interact.js`, `game.js`, `save.js`, `solution.js` | INT |
| `tests/core/**`, `tests/e2e/**` | INT |
| `src/sim/**` (`vocab.js`, `catalog.js`, `config.js`, `geometry.js`, `ip.js`, `physical.js`, `l2.js`, `l3.js`, `wifi.js`, `analyze.js`, `trace.js`, `requirements.js`, `terminal.js`, `index.js`) | A (SIM) |
| `tests/sim/**` | A |
| `src/engine/**` (`index.js`, `player.js`, `picking.js`, `world.js`, `props.js`, `devices.js`, `cables.js`, `materials.js`, `audio.js`) | B (ENGINE) |
| `src/ui/**` (`index.js`, `styles.css`, `hud.js`, one file per panel) | C (UI) |
| `src/content/**` (`index.js`, `sites/*.js`, `solutions/*.js`, `codex.js`, `quiz.js`, `tips.js`) | D (CONTENT) |
| `tests/content/**` | D |

`src/sim/index.js` re-exports every public sim symbol; everyone outside `sim` imports from `../sim/index.js` only. Same for `content/index.js`, `engine/index.js`, `ui/index.js`.

## 2. Units and geometry

- Metres, radians, seconds, US dollars, watts, Mbps, dBm.
- Right-handed, Y up, floor at y = 0. Vectors are arrays `[x, y, z]`; floor points are `[x, z]`.
- `yaw` is `rotation.y`. **Yaw 0 faces +Z** for mounts, devices, NPCs and props (their front). The **player/camera** is the exception, following three.js: camera yaw 0 looks toward **-Z**. So a player looks straight at a device of yaw `y` when camera yaw = `y`.
- Player: eye height 1.65 (crouch 0.9), radius 0.3, walk 3.6 m/s, sprint 6.5 m/s, no jump. Reach (max pick distance) 3.5 m.
- Racks: `RACK = { W: 0.62, D: 0.62, U: 0.08, BASE: 0.10 }`. U is deliberately oversized (real: 0.044) so ports are aimable. Slot 1 is the bottom. A device of `u` height in slot `s` occupies `s .. s+u-1`; `device.slot` is the lowest.

**Front face frame.** Every device has a front face holding all visible ports. Panel coordinates `(x, y)` are metres from the face centre, +x to the viewer's right, +y up. A device pose is the centre of the front face:

```js
/** @typedef {{pos:[number,number,number], yaw:number, pitch:number}} Pose  Euler order 'YXZ', rotation.x = pitch */
```

The device body extends from the face towards local -Z by `size[2]`. With pitch 0, local (x, y, 0) is a panel point. Ceiling mounts use pitch `+PI/2`, which turns the face down to -Y.

Mount anchor to face centre (`size = [w,h,d]`, `f` = horizontal front vector `[sin yaw, 0, cos yaw]`):

| mount.kind | meaning of `mount.pos` | face centre |
|---|---|---|
| `desk` | bottom centre of the device (also used for floor and shelves) | pos + y·h/2 + f·d/2 |
| `wall` | centre of the device back | pos + f·d |
| `ceiling` | centre of the device top | pos - y·d, pitch PI/2 |
| `rack` | floor centre of the rack | pos + f·0.29 + y·(BASE + (slot-1)·U + u·U/2) |

`src/sim/geometry.js`:

```js
devicePose(site, device) -> Pose
portWorldPos(site, siteState, deviceId, portId) -> [x,y,z]
panelToWorld(pose, x, y) -> [x,y,z]
cableRun(site, siteState, a, b) -> { ok, reason:null|'no-path', lengthM, paths: Array<Array<[x,y,z]>> }  // a,b = {dev, port}
distance(p, q) -> number
```

Cable run rule (both ends' zone = their mount's `zone`):
1. Same zone and (same rack, or straight distance ≤ 4.0 m): `ceil(dist * 1.2 + 0.5)`; path = the two endpoints (engine draws a sagging curve).
2. Same zone, farther: up to `layout.trayY` (default 2.6), Manhattan along X then Z, down. `ceil((|dx| + |dz| + |trayY-ya| + |trayY-yb|) * 1.1)`; one polyline.
3. Different zones: need a `layout.zoneRuns` entry for the pair (either order), else `no-path`. Length = leg A + `run.lengthM` + leg B, where a leg is rule 2 from the port to that zone's `duct` point, whose y is used as given. Two polylines, one per leg.

## 3. Vocabularies (`src/sim/vocab.js`, copy verbatim, all frozen)

```js
export const MOUNT_KINDS = ['rack','desk','wall','ceiling'];
export const DEVICE_KINDS = ['router','firewall','switch','wifi-router','ap','endpoint','server','isp','patch','injector','converter','ups'];
export const MEDIA = ['rj45','sfp','sfp+','qsfp28'];
export const CONNECTORS = ['rj45','lc','dac10','dac100'];
export const CABLES = ['cat5e','cat6','cat6a','mmf-om4','smf-os2','dac-10g','dac-100g'];
export const CAPS = ['l2','unmanaged','l3','subif','svi','ospf','nat','dhcp-server','dns-server','rules','vpn','vrrp',
  'stp','lag','pse','wifi-ap','wifi-client','host','services','mgmt','passive','isp','ups','radius-server'];

export const PORT_MODES = ['access','trunk','routed'];
export const PORT_SPEEDS = ['auto',10,100,1000,2500,10000,100000];
export const DUPLEX = ['auto','full','half'];
export const LAG_MODES = ['lacp','static'];
export const STP_MODES = ['off','rstp'];
export const MTUS = [1500, 9000];
export const BANDS = ['2.4','5'];
export const CHANNELS_24 = [1,2,3,4,5,6,7,8,9,10,11];
export const CHANNELS_5 = [36,40,44,48,52,56,60,64,100,104,108,112,116,120,124,128,132,136,140,144,149,153,157,161];
export const WIDTHS = { '2.4': [20,40], '5': [20,40,80] };
export const POWER_LEVELS = ['low','medium','high'];
export const WIFI_SECURITY = ['open','wep','wpa2-psk','wpa3-sae','wpa2-wpa3','wpa2-enterprise','wpa3-enterprise'];
export const RULE_ACTIONS = ['allow','deny'];
export const SNMP_MODES = ['off','v2c','v3'];
export const IKE_VERSIONS = ['ikev1','ikev2'];
export const ENCRYPTION = ['3des','aes128','aes256'];
export const DNS_TYPES = ['A','AAAA','CNAME','MX','TXT','PTR'];   // only A and CNAME are resolved
export const POE_STANDARDS = { af: 15.4, at: 30, bt: 60 };          // max watts per port at the PSE
export const LINK_FAULTS = ['cut','bad-termination','txrx-reversed'];
export const WALL_LOSS_DB = { drywall:3, glass:2, brick:8, concrete:12, metal:15 };

export const SERVICES = {   // name -> transport and port
  icmp:{proto:'icmp',port:null}, http:{proto:'tcp',port:80}, https:{proto:'tcp',port:443}, dns:{proto:'udp',port:53},
  dhcp:{proto:'udp',port:67}, ssh:{proto:'tcp',port:22}, telnet:{proto:'tcp',port:23}, ftp:{proto:'tcp',port:21},
  sftp:{proto:'tcp',port:22}, tftp:{proto:'udp',port:69}, smtp:{proto:'tcp',port:25}, smtps:{proto:'tcp',port:587},
  snmp:{proto:'udp',port:161}, syslog:{proto:'udp',port:514}, ntp:{proto:'udp',port:123}, ldap:{proto:'tcp',port:389},
  ldaps:{proto:'tcp',port:636}, smb:{proto:'tcp',port:445}, sql:{proto:'tcp',port:1433}, rdp:{proto:'tcp',port:3389},
  sip:{proto:'udp',port:5060}, radius:{proto:'udp',port:1812}, rtsp:{proto:'tcp',port:554}, dicom:{proto:'tcp',port:104},
  iscsi:{proto:'tcp',port:3260} };

export const INTERNET_HOSTS = { '1.1.1.1':['icmp','dns'], '8.8.8.8':['icmp','dns'],
  '198.51.100.80':['icmp','http','https'], '198.51.100.90':['icmp','http','https'] };
export const INTERNET_NAMES = { 'www.example.com':'198.51.100.80', 'cloud.example.com':'198.51.100.90' };
```

Trace failure reasons (`TRACE_REASONS`): `ok, no-power, no-ip, link-down, wifi-not-associated, storm, ip-conflict, no-gateway, arp-fail, no-route, ttl-expired, blocked, private-source, no-return, service-closed, dns-fail, unknown-host, tunnel-down`.

Link down reasons (`LINK_REASONS`): `ok, no-power, port-disabled, unplugged-far-end, too-long, connector-mismatch, transceiver-mismatch, fiber-type-mismatch, speed-mismatch, cut, txrx-reversed, bpdu-guard`.

Issue codes (`ISSUES`: code -> `{severity, objective, title}`; A writes titles in plain English):

| severity error | severity warn | severity info |
|---|---|---|
| `l2-storm`, `ip-conflict`, `poe-exceeded`, `poe-standard`, `link-down`, `vlan-missing`, `dhcp-exhausted`, `apipa`, `gateway-outside-subnet`, `tunnel-mismatch`, `wifi-auth-failed`, `subnet-overlap`, `ups-overload` | `duplex-mismatch`, `native-vlan-mismatch`, `lag-mismatch`, `rogue-dhcp`, `crc-errors`, `emi`, `channel-overlap`, `weak-signal`, `ap-overloaded`, `mtu-mismatch`, `default-password`, `insecure-mgmt`, `weak-wifi-security` | `speed-below-port`, `no-stp`, `stp-blocked` |

```js
/** @typedef {{code:string, severity:'error'|'warn'|'info', deviceId?:string, portId?:string, linkId?:string, message:string}} Issue */
```

`link-down` is raised only for a cabled link where both devices are powered and no port is administratively disabled. ISP devices and devices with `locked: true` never raise `default-password` or `insecure-mgmt`. Those two apply only to cap `mgmt`. `apipa` is raised only for kinds `endpoint` and `server`, never for switch or AP management interfaces.

## 4. Catalogue (`src/sim/catalog.js`)

```js
/** @typedef {{
 *  id:string, name:string, kind:string, category:'gateway'|'switch'|'wireless'|'power'|'passive'|'client'|'isp',
 *  price:number|null,             // null = not sold
 *  blurb:string, objectives:string[],
 *  u:number|null,                 // rack units, null = cannot rack
 *  mounts:string[],               // MOUNT_KINDS it accepts
 *  size:[number,number,number],   // w,h,d in metres
 *  caps:string[],
 *  watts:number,                  // own draw, excluding PoE delivered
 *  poe?:{role:'pd', standard:'af'|'at'|'bt', watts:number} | {role:'pse', standard:'af'|'at'|'bt', budgetW:number},
 *  wifi?:{bands:string[], wpa3:boolean, maxClients?:number, gainDb?:number},
 *  throughputMbps?:number, vpnMbps?:number, upsWatts?:number }} Model */   // the engine picks its 3D builder by model id, falling back to kind
/** @typedef {{id:string, label:string, media:string, speeds:number[], poe:boolean, index:number,
 *  x:number, y:number, w:number, h:number, hidden:boolean, defaultMode:'access'|'trunk'|'routed'|'passive'}} PortDef */
/** @typedef {{id:string, name:string, price:number, pack:number, unit:'m'|'each', connector:string, color:string, blurb:string,
 *  speeds:{mbps:number,maxM:number}[], shielded:boolean, objectives:string[]}} CableDef */
/** @typedef {{id:string, name:string, price:number, media:string[], connector:'rj45'|'lc', mbps:number, wave:string|null,
 *  fiber:null|'mmf-om4'|'smf-os2', maxM:number, blurb:string, objectives:string[]}} ModuleDef */

MODELS, CABLE_DEFS, MODULE_DEFS            // objects keyed by id
getModel(id), getCable(id), getModule(id)  // throw on unknown id
getItem(id) -> {type:'device'|'cable'|'module', def}
getPorts(modelId) -> PortDef[]             // includes hidden ones, order = index
getPort(modelId, portId) -> PortDef|null
shopItems() -> Array<{id, type, def}>      // everything with price != null, in shop order
```

`getPorts` is the single source of port ids and panel positions for 3D, UI and sim. Port boxes must lie inside the face and must not overlap. Each is at least 0.012 × 0.012. Rack gear: width 0.50, height `u*0.08 - 0.006`, depth 0.36. Copper ports are laid out left to right, two rows when count > 8 (odd on top, even beneath, as on real switches), uplink cages at the right. Speeds of an RJ45 1G port: `[10,100,1000]`; `sfp`: `[1000]`; `sfp+`: `[1000,10000]`; `qsfp28`: `[100000]`; 2.5G: `[100,1000,2500]`.

### Devices sold

Rack-capable gear also accepts `desk` and `wall` where listed. "PoE" = that port group supplies PoE.

| id | kind | name | $ | u | mounts | W | ports (id: media) | caps / extras |
|---|---|---|---|---|---|---|---|---|
| `rt-home` | wifi-router | Hearth AX18 Wi-Fi router | 95 | - | desk, wall | 12 | `wan` rj45 1G routed; `lan1`-`lan4` rj45 1G access | l3, svi, nat, dhcp-server, dns-server, wifi-ap, mgmt. maxClients 25. Only VLAN 1 |
| `rt-branch` | router | Fieldgate R210 router | 420 | 1 | rack, desk, wall | 30 | `ge0`-`ge3` rj45 1G routed | l3, subif, ospf, nat, dhcp-server, dns-server, rules, vpn, vrrp, mgmt. 1000 / vpn 400 Mbps |
| `fw-small` | firewall | Palisade F60 firewall | 650 | 1 | rack, desk, wall | 35 | `wan1`, `wan2`, `ge1`-`ge4` rj45 1G routed | as rt-branch, default-deny rules. 1000 / vpn 600 |
| `fw-large` | firewall | Palisade F400 firewall | 3400 | 1 | rack | 90 | `ge1`-`ge4` rj45 1G, `xe1`-`xe4` sfp+, all routed | as fw-small. 10000 / vpn 3000 |
| `sw-u8` | switch | Plainway 8 unmanaged switch | 35 | - | desk, wall | 6 | `ge1`-`ge8` rj45 1G | unmanaged |
| `sw-m8p` | switch | Ledger 8P managed PoE switch | 240 | 1 | rack, desk, wall | 15 | `ge1`-`ge8` rj45 1G PoE; `sfp1`,`sfp2` sfp | l2, stp, lag, mgmt, pse at 120 W |
| `sw-m24` | switch | Ledger 24 managed switch | 430 | 1 | rack | 28 | `ge1`-`ge24` rj45 1G; `xe1`-`xe4` sfp+ | l2, stp, lag, mgmt |
| `sw-m24p` | switch | Ledger 24P managed PoE switch | 820 | 1 | rack | 40 | `ge1`-`ge24` rj45 1G PoE; `xe1`-`xe4` sfp+ | l2, stp, lag, mgmt, pse at 370 W |
| `sw-m48p` | switch | Ledger 48P managed PoE switch | 1550 | 1 | rack | 60 | `ge1`-`ge48` rj45 1G PoE; `xe1`-`xe4` sfp+ | l2, stp, lag, mgmt, pse at 740 W |
| `sw-l3-24` | switch | Ledger Core 24 layer 3 switch | 1350 | 1 | rack | 55 | `ge1`-`ge24` rj45 1G; `xe1`-`xe4` sfp+ | l2, stp, lag, mgmt, l3, svi, ospf, dhcp-server, rules, vrrp |
| `sw-leaf` | switch | Meridian Leaf 24X | 4200 | 1 | rack | 180 | `xe1`-`xe24` sfp+; `qe1`-`qe4` qsfp28 | as sw-l3-24 |
| `sw-spine` | switch | Meridian Spine 16C | 6500 | 1 | rack | 260 | `qe1`-`qe16` qsfp28 | as sw-l3-24 |
| `ap-std` | ap | Halo 6 access point | 140 | - | ceiling, wall, desk | 0 | `eth0` rj45 1G trunk | l2, wifi-ap, mgmt. pd af 12 W. maxClients 40 |
| `ap-pro` | ap | Halo 6 Pro access point | 320 | - | ceiling, wall, desk | 0 | `eth0` rj45 2.5G trunk | same. pd at 24 W. maxClients 120, gain +2 dB |
| `ap-rugged` | ap | Halo Rugged high-gain AP | 360 | - | ceiling, wall | 0 | `eth0` rj45 1G trunk | same. pd at 22 W. maxClients 60, gain +6 dB |
| `poe-inj` | injector | Single-port PoE injector | 32 | - | desk, wall | 2 | `in` rj45 1G, `out` rj45 1G PoE | passive, pse at 30 W |
| `mc-sx` | converter | Fibre media converter | 75 | - | desk, wall | 5 | `cu` rj45 1G, `sfp` sfp | unmanaged |
| `ups-1500` | ups | Ballast 1500 UPS | 340 | 2 | rack, desk | 0 | none | ups 900 W |
| `ups-3000` | ups | Ballast 3000 UPS | 890 | 2 | rack | 0 | none | ups 2700 W |

### Client-owned devices (price null, placed by site data)

| id | kind | mounts | W | ports | caps / extras |
|---|---|---|---|---|---|
| `pc` | endpoint | desk | 120 | `eth0` rj45 1G | host, services |
| `laptop` | endpoint | desk | 45 | `eth0` rj45 1G + `wlan0` | host, wifi-client both bands, wpa3 |
| `printer` | endpoint | desk | 60 | `eth0` rj45 1G | host, services |
| `pos` | endpoint | desk | 40 | `eth0` rj45 1G | host |
| `tv` | endpoint | wall, desk | 90 | `eth0` rj45 1G + `wlan0` | host, wifi-client both, wpa3 false |
| `phone-voip` | endpoint | desk | 0 | `eth0` rj45 1G | host, pd af 7 W |
| `camera-ip` | endpoint | wall, ceiling | 0 | `eth0` rj45 100M | host, services, pd af 11 W |
| `camera-ptz` | endpoint | wall, ceiling | 0 | `eth0` rj45 100M | host, services, pd at 24 W |
| `tablet` | endpoint | desk, wall | 0 | `wlan0` | host, wifi-client both, wpa3 |
| `mobile` | endpoint | desk | 0 | `wlan0` | host, wifi-client both, wpa3 |
| `scanner` | endpoint | desk, wall | 0 | `wlan0` | host, wifi-client both, wpa3 false |
| `sensor` | endpoint | desk, wall, ceiling | 0 | `wlan0` | host, wifi-client 2.4 only, wpa3 false |
| `med-monitor` | endpoint | desk, wall | 50 | `eth0` rj45 1G | host, services |
| `med-imaging` | endpoint | desk | 800 | `eth0` rj45 1G | host, services |
| `nas` | server | desk | 40 | `eth0` rj45 1G | host, services |
| `server-tower` | server | desk | 180 | `eth0`, `eth1` rj45 1G | host, services, dhcp-server, dns-server, radius-server |
| `server-rack` | server | rack (1U) | 350 | `eth0` rj45 1G; `xe0` sfp+ | host, services, dhcp-server, dns-server, radius-server |
| `patch-24` | patch | rack (1U) | 0 | `f1`-`f24` rj45; `b1`-`b24` rj45 hidden | passive |
| `jack-2` | patch | wall | 0 | `f1`,`f2` rj45; `b1`,`b2` hidden | passive |
| `isp-ont` | isp | wall, desk, rack (1U) | 15 | `lan1` rj45 1G routed | isp |
| `isp-10g` | isp | rack (1U) | 40 | `xe1` sfp+ routed | isp. Site data fits a module |

`wlan0` is not a port: it is not returned by `getPorts`, it exists as an L3 interface id.

### Cables

| id | $/pack | pack | connector | colour | speeds (Mbps ≤ m) | shielded |
|---|---|---|---|---|---|---|
| `cat5e` | 10 | 30 m | rj45 | `#9AA3A0` | 2500 ≤ 100 | no |
| `cat6` | 16 | 30 m | rj45 | `#2F6DB5` | 10000 ≤ 55, 2500 ≤ 100 | no |
| `cat6a` | 30 | 30 m | rj45 | `#7A4E9E` | 10000 ≤ 100 | yes |
| `mmf-om4` | 55 | 50 m | lc | `#35B6B1` | set by module | n/a |
| `smf-os2` | 85 | 100 m | lc | `#F0C419` | set by module | n/a |
| `dac-10g` | 40 | 1 each | dac10 (any `sfp+` cage, no module) | `#2B2B2B` | 10000 ≤ 7 | yes |
| `dac-100g` | 110 | 1 each | dac100 (any `qsfp28` cage) | `#2B2B2B` | 100000 ≤ 7 | yes |

### Transceiver modules

| id | $ | fits | connector | Mbps | wave | fibre | max m |
|---|---|---|---|---|---|---|---|
| `sfp-1g-sx` | 25 | sfp, sfp+ | lc | 1000 | 850 | mmf-om4 | 550 |
| `sfp-1g-lx` | 40 | sfp, sfp+ | lc | 1000 | 1310 | smf-os2 | 10000 |
| `sfp-1g-t` | 35 | sfp, sfp+ | rj45 | 1000 | null | null | 100 |
| `sfp-10g-sr` | 60 | sfp+ | lc | 10000 | 850 | mmf-om4 | 400 |
| `sfp-10g-lr` | 120 | sfp+ | lc | 10000 | 1310 | smf-os2 | 10000 |

Prices may be tuned only by A, on D's request through the integrator.

## 5. Device config (`src/sim/config.js`)

Interface ids (`ifId`): routed port = port id (`ge0`); 802.1Q subinterface = `ge0.20`; switched virtual interface = `vlan20`; loopback = `lo0`; tunnels = `tun1`..`tun4`; host NIC = `eth0`/`eth1`/`xe0`; wireless client = `wlan0`.

```js
/** Every key is always present when the device has the capability in brackets, and absent otherwise.
 * @typedef {{
 *  hostname: string,
 *  mtu: 1500|9000,
 *  ports: {[portId]: PortConfig},          // every non-passive physical port
 *  vlans: {id:number, name:string}[],      // [l2] always includes id 1
 *  stp: {mode:'off'|'rstp', priority:number},            // [stp] priority 0..61440 step 4096
 *  l3: {[ifId]: IfConfig|null},            // [l3|host|wifi-ap] null or missing = interface does not exist
 *  gateway: string|null,                   // [host] and [wifi-ap without l3] static default gateway
 *  dnsServers: string[],                   // [host] static DNS servers
 *  routes: {id:string, dst:string, prefix:number, via:string, distance:number}[],  // [l3] via = next-hop IP or 'tunN'
 *  ospf: {enabled:boolean, routerId:string, originateDefault:boolean, interfaces:{[ifId]:{area:number, passive:boolean, cost:number|null}}}, // [ospf]
 *  nat: {enabled:boolean, outside:string[], portForwards:{id:string, proto:'tcp'|'udp', outsidePort:number, insideIp:string, insidePort:number}[]}, // [nat]
 *  dhcp: {enabled:boolean, pools: DhcpPool[]},           // [dhcp-server]
 *  dns: {enabled:boolean, forwarder:string|null, records:{id:string, name:string, type:string, value:string}[]}, // [dns-server]
 *  rules: Rule[], defaultAction:'allow'|'deny',          // [rules] top-down, first match wins
 *  tunnels: Tunnel[],                      // [vpn]
 *  radios: {'2.4':Radio, '5':Radio},       // [wifi-ap]
 *  ssids: Ssid[],                          // [wifi-ap]
 *  radius: {serverIp:string|null, secret:string},        // [wifi-ap] client side
 *  radiusServer: {enabled:boolean, secret:string},       // [radius-server]
 *  wifi: {ssid:string, psk:string, eap:boolean},         // [wifi-client]
 *  services: string[],                     // [services] SERVICES names it listens on, icmp is implicit
 *  mgmt: {password:string, ssh:boolean, telnet:boolean, http:boolean, https:boolean, snmp:'off'|'v2c'|'v3',
 *         syslogServer:string|null, ntpServer:string|null},   // [mgmt]
 *  isp: {clientIp:string, dhcp:boolean, mbps:number}     // [isp]
 * }} DeviceConfig */

/** @typedef {{enabled:boolean, speed:'auto'|number, duplex:'auto'|'full'|'half', poe:boolean,
 *  mode:'access'|'trunk'|'routed', accessVlan:number, nativeVlan:number, allowedVlans:'all'|number[],
 *  lag:number|null, lagMode:'lacp'|'static', portfast:boolean, bpduGuard:boolean, portSecurity:boolean}} PortConfig */
/** @typedef {{ip:string|null, prefix:number, dhcp:boolean, vlan:number|null, helper:string|null,
 *  vrrp:null|{group:number, vip:string, priority:number}}} IfConfig */   // vlan is set on subinterfaces and SVIs only
/** @typedef {{id:string, network:string, prefix:number, start:string, end:string, gateway:string|null, dns:string[],
 *  leaseHours:number, reservations:{deviceId:string, ip:string}[]}} DhcpPool */
/** @typedef {{id:string, action:'allow'|'deny', from:string, to:string, src:string, dst:string, service:string, log:boolean}} Rule */
//   from/to = ifId | 'any';  src/dst = CIDR string | 'any';  service = SERVICES name | 'any'
/** @typedef {{id:'tun1'|'tun2'|'tun3'|'tun4', localIf:string, remoteIp:string, psk:string, ike:string, encryption:string}} Tunnel */
/** @typedef {{enabled:boolean, channel:number, width:20|40|80, power:'low'|'medium'|'high'}} Radio */
/** @typedef {{id:string, name:string, security:string, psk:string, vlan:number, bands:string[], hidden:boolean, isolation:boolean, captivePortal:boolean}} Ssid */

defaultConfig(modelId, hostname?) -> DeviceConfig
defaultPortConfig(modelId, portId) -> PortConfig
defaultIfConfig(ifId) -> IfConfig            // sets vlan from 'ge0.20' or 'vlan20', ip null, prefix 24
validateConfig(modelId, config) -> {path:string, message:string}[]   // [] = valid; path like 'l3.vlan20.ip'
newId(prefix, list) -> string                // 'rule1', 'pool2', next free
```

Defaults (anything not listed: empty array, null, false or `''` as fits):
- Common: hostname = instance id; mtu 1500; ports enabled, speed/duplex `auto`, poe true, mode from `PortDef.defaultMode`, accessVlan 1, nativeVlan 1, allowedVlans `'all'`, lag null, lagMode `lacp`.
- `l2`: vlans `[{id:1,name:'default'}]`; `stp`: `{mode:'rstp', priority:32768}`. An `l2` switch without `l3` has no IP of its own unless the player adds one: `l3: {vlan1: {dhcp:true,...}}` is present by default for switch and AP management, with top-level `gateway` null (learned by DHCP).
- `l3` switches: `l3: {}`, `routes: []`, rules `[]`, defaultAction `allow`, dhcp disabled.
- `rt-branch`: `l3: {}`, rules `[]`, defaultAction `allow`, nat disabled with outside `[]`, dhcp disabled, dns enabled with forwarder `1.1.1.1`.
- firewalls: same but defaultAction `deny`.
- `rt-home`: `l3: {wan:{dhcp:true}, vlan1:{ip:'192.168.1.1',prefix:24}}`; nat enabled, outside `['wan']`; dhcp enabled, pool `192.168.1.0/24` start `.100` end `.199`, gateway and dns `192.168.1.1`; dns enabled, forwarder `1.1.1.1`; one SSID `{id:'ssid1', name:'Hearth-Setup', security:'open', vlan:1, bands:['2.4','5']}`.
- radios: 2.4 `{enabled:true, channel:6, width:20, power:'high'}`, 5 `{enabled:true, channel:36, width:80, power:'high'}`. APs: `ssids: []`.
- hosts: `l3: {<first nic>:{dhcp:true}}`, plus `wlan0` where fitted. Only one of `eth0`/`wlan0` is used: `eth0` when its link is up, else `wlan0`. `wifi: {ssid:'',psk:'',eap:false}`.
- mgmt: `{password:'admin', ssh:true, telnet:true, http:true, https:true, snmp:'v2c', syslogServer:null, ntpServer:null}`. The insecure defaults are deliberate.
- `server-*`, `nas`: services `['smb']`; `printer`: `['http']`; cameras: `['rtsp']`; `med-imaging`: `['dicom']`; others `[]`.

Validation rejects malformed IPs, network/broadcast addresses as host IPs (except /31 and /32), VLAN outside 1..4094, widths/channels outside the vocabulary, WPA PSK shorter than 8, DHCP range outside its network, and duplicate ids. It does not judge design quality.

## 6. Site definition (`src/content/sites/<id>.js`)

```js
/** @typedef {{
 *  id:string, order:number, hub:boolean, name:string, client:string, contact:{name:string, look:NpcLook, pos:[number,number], yaw:number},
 *  tagline:string, difficulty:1|2|3|4|5, unlockAfter:string|null,
 *  budget:number, targetSpend:number, fee:number,
 *  brief:{intro:string, needs:string[], constraints:string[], notes:string[]},     // plain text paragraphs
 *  addressPlan:{label:string, value:string}[],       // facts to look up, e.g. ISP static IP
 *  objectives:string[],                              // Network+ numbers, e.g. '2.2'
 *  layout:Layout, devices:FixedDevice[], links:FixedLink[],
 *  publicDns:{[name:string]:string},                 // extra internet names
 *  requirements:Requirement[], hints:string[],
 *  tutorial?:TutorialStep[], quizIds:string[],        // 3 debrief questions
 *  debrief:{summary:string, realWorld:string[]}
 * }} SiteDef */

/** @typedef {{id:string, model:string, mount:string, slot?:number, name:string, tags:string[],
 *  config?:object,        // deep-merged over defaultConfig, arrays replace
 *  modules?:{[portId]:string},
 *  locked?:boolean,       // config cannot be edited (ISP kit)
 *  removable?:boolean     // default false; true lets the player take it away (rogue kit)
 * }} FixedDevice */
/** @typedef {{id:string, cable:string, a:string, b:string,   // 'deviceId:portId'
 *  lengthM?:number, fault?:string|null, removable?:boolean}} FixedLink */ // removable default true; false for in-wall runs

/** @typedef {{
 *  sky:string, ground:string, sun:{color:string, intensity:number, dir:[number,number,number]}, ambient:number, fog:[number,number]|null,
 *  bounds:{min:[number,number], max:[number,number]},          // player cannot leave
 *  spawn:{pos:[number,number], yaw:number},                    // camera yaw
 *  van:{pos:[number,number], yaw:number}|null,
 *  trayY:number,
 *  zones:{id:string, name:string, rect:[x0,z0,x1,z1], duct:[number,number,number]|null, emi?:boolean}[],
 *  zoneRuns:{a:string, b:string, lengthM:number}[],
 *  floors:{rect:[x0,z0,x1,z1], mat:FloorMat}[],
 *  ceilings:{rect:[x0,z0,x1,z1], y:number}[],                  // thin slabs, drawn only from below
 *  walls:Wall[], props:Prop[], lights:{pos:[x,y,z], color:string, intensity:number, range:number}[],
 *  mounts:Mount[],
 *  rf:{pos:[x,y,z], band:'2.4'|'5', channel:number, width:number, dbm:number, label:string}[],  // neighbours, microwave ovens
 *  labels:{text:string, pos:[x,y,z], yaw:number, size:number}[]   // room signs
 * }} Layout */
/** @typedef {{a:[x,z], b:[x,z], h:number, mat:string, openings?:{at:number, w:number, h:number, sill:number, type:'door'|'window'|'gap'}[]}} Wall */
//   mat is a WALL_LOSS_DB key. thickness 0.15. 'at' = distance from a to the opening centre. Doors are open frames (sill 0).
/** @typedef {{id:string, kind:string, name:string, pos:[x,y,z], yaw:number, zone:string, units?:number, accepts?:string[]}} Mount */
//   units (rack only, 6..24). accepts = optional whitelist of DEVICE_KINDS. One device per non-rack mount.
/** @typedef {{type:string, pos:[x,y,z], yaw:number, scale?:number, color?:string}} Prop */
```

FloorMat: `wood, carpet, tile, concrete, vinyl, asphalt, grass, raised`.
NpcLook: `{shirt:hex, trousers:hex, skin:hex, hair:hex, hat?:hex}`.

Props (`PROP_SIZES` in `src/sim/geometry.js`, so content tests can check overlap; footprint w × h × d, pos = floor centre, all solid unless marked *):

`desk 1.4x0.74x0.7`, `desk-long 2.4x0.74x0.8`, `table-round 0.9x0.74x0.9`, `counter 2.0x1.05x0.65`, `shelf-low 1.0x0.8x0.4`, `chair 0.5x0.9x0.5`, `stool 0.4x0.7x0.4`, `sofa 1.8x0.8x0.85`, `bed 1.4x0.55x2.0`, `bookshelf 1.0x2.0x0.35`, `library-stack 3.0x2.1x0.5`, `cabinet 0.9x1.1x0.45`, `filing 0.5x1.3x0.6`, `plant 0.45x1.1x0.45`, `lamp 0.35x1.5x0.35`, `whiteboard* 1.8x1.1x0.05` (wall, pos at centre), `monitor* 0.55x0.45x0.2` (pos = base on desk), `espresso 0.7x0.5x0.5` (on counter), `microwave 0.5x0.3x0.4`, `fridge 0.8x1.9x0.7`, `school-desk 0.6x0.7x0.5`, `lockers 1.8x1.9x0.45`, `pallet-rack 2.7x4.0x1.0` (metal, attenuates), `pallet 1.2x1.1x1.0`, `crate 0.8x0.8x0.8`, `forklift 1.3x2.1x2.6`, `conveyor 4.0x0.9x0.8`, `exam-bed 0.75x0.85x1.9`, `curtain* 1.8x2.0x0.05`, `scanner-mri 2.2x2.1x1.8`, `crac 1.2x2.0x0.9`, `cable-tray* 2.0x0.1x0.3` (pos at centre), `tree 1.6x4.0x1.6`, `bush 0.9x0.7x0.9`, `fence 2.0x1.2x0.1`, `bollard 0.2x0.9x0.2`, `dumpster 1.8x1.3x1.1`, `street-lamp 0.3x4.5x0.3`, `job-board 1.8x1.9x0.15` (interactive: opens `jobs`), `workbench 2.2x0.9x0.8`, `tool-chest 0.9x1.0x0.5`, `rug* 2.0x0.01x1.4`, `box-stack 0.7x1.0x0.7`.

Racks are drawn by the engine from `mounts` of kind `rack`; do not add a prop. Desk mounts need a supporting prop at the right height (surface heights are the h above). Keep 0.9 m clear in front of every mount and doorways at least 1.1 m wide.

```js
/** @typedef {{id:string, text:string, target:string|null, until:Cond}} TutorialStep */
//   target: 'mount:<id>' | 'device:<id>' | 'port:<deviceId>:<portId>' | 'npc' | 'van' | null
/** @typedef {{event:string, where?:object} | {req:string}} Cond */  // where = shallow equality on event payload; req = requirement passes
```

## 7. Game state (`src/core/state.js`)

```js
/** @typedef {{
 *  version:1, mode:'title'|'hub'|'site',
 *  career:{cash:number, completed:{[siteId]:{stars:number, score:number, spent:number, timeSec:number}},
 *          quiz:{[questionId]:{seen:number, correct:number}}, codexRead:{[entryId]:true}},
 *  settings:{sensitivity:number, fov:number, invertY:boolean, volume:number, quality:'low'|'high', reducedMotion:boolean, textScale:number},
 *  siteId:string|null,
 *  sites:{[siteId]:SiteState},        // in-progress work, removed on successful submit
 *  hand:{tool:'hands'|'cable'|'tester', item:string|null, cable:string, pending:null|{dev:string, port:string}},
 *  ui:{panel:string|null, params:object},
 *  player:{pos:[x,y,z], yaw:number, pitch:number}   // written by the engine every frame, no event
 * }} GameState */
/** @typedef {{
 *  siteId:string, rev:number,          // rev increments on every change to devices, links or answers
 *  devices:{[id]:Device}, links:{[id]:Link},
 *  inventory:{[itemId]:number},        // devices and modules: count; cables: metres (unit 'm') or count ('each')
 *  spent:number, fromCash:number, elapsed:number, submitted:boolean,
 *  answers:{[reqId]:{value:string, attempts:number}}, tutorialStep:number, briefRead:boolean }} SiteState */
/** @typedef {{id:string, model:string, mount:string, slot:number|null, name:string, tags:string[], fixed:boolean, locked:boolean, removable:boolean,
 *  config:DeviceConfig, modules:{[portId]:string}}} Device */
/** @typedef {{id:string, cable:string, a:{dev:string,port:string}, b:{dev:string,port:string}, lengthM:number, fault:string|null, fixed:boolean, removable:boolean}} Link */

createGameState() -> GameState
createSiteState(siteDef) -> SiteState     // instantiates fixed devices/links; lengthM from cableRun unless given
```

Defaults: cash 250; sensitivity 1, fov 72, volume 0.6, quality `high`, textScale 1; hand `{tool:'hands', item:null, cable:'cat6', pending:null}`. Player-placed device ids are `<model>-<n>` with the lowest free n from 1, links `l<n>`; fixed links use their own ids.

**Save**: localStorage key `network-architect.save.v1`, JSON `{version:1, savedAt:ISO, career, settings, siteId, sites}`. Debounced 500 ms after `site:changed`, `career:changed`, `settings:changed`, and on `visibilitychange`. Unreadable or wrong version: ignored, moved to `network-architect.save.bad`. All localStorage access is wrapped in try/catch.

## 8. Core API and events

`createGame({storage?}) -> game` from `src/core/game.js`. This one object is passed to the engine and the UI:

```js
game = {
  bus,                       // on(name, fn) -> off(), once(name, fn), emit(name, payload)
  store,                     // get() -> live GameState (treat as read-only outside actions), subscribe(fn) -> off(), touch()
  actions,                   // below
  interact,                  // { prompt(target), perform(verb, target) }  section 9
  site() -> SiteDef|null, siteState() -> SiteState|null,
  analysis() -> Analysis,    // memoised on (siteId, rev)
  report() -> Report,        // memoised on (siteId, rev, spent)
  solve(siteId?) -> Promise<Report>   // applies the reference solution, for tests and debugging
}
```

Every action returns `{ok:true, ...extra}` or `{ok:false, reason:string, message:string}` (message is player-readable; a failure also emits `toast`). Actions are synchronous.

| action | extra / rules |
|---|---|
| `newGame()`, `continueGame()` | enters `hub`, or the saved site |
| `travel(siteId)` | hub or unlocked site. Emits `travel:start`; state switches at once, then `site:enter`. The UI covers the change with the travel card |
| `buy(itemId, packs=1)` | spends site budget first, then career cash; fails `no-funds`. Emits `inventory:changed` |
| `sell(itemId, packs=1)` | full refund of unused whole packs, cash returned first |
| `sellAllUnused()` | |
| `selectTool(tool)`, `selectCable(cableId)`, `holdItem(itemId or null)` | holding sets tool `hands`; needs stock |
| `place(modelId, mountId, slot?, id?)` | `{deviceId}`. Fails `no-stock`, `wrong-mount`, `occupied`, `no-room`. Rack slot omitted = lowest free |
| `pickUp(deviceId)` | returns it, its modules and cables to inventory. Fails `fixed` |
| `insertModule(deviceId, portId, moduleId)`, `removeModule(deviceId, portId)` | fails `no-stock`, `wrong-cage`, `occupied`, `in-use` |
| `connect(a, b, cableId)` | a, b = `{dev, port}`. `{linkId, lengthM}`. Uses `checkConnect`; consumes stock |
| `disconnect(linkId)` | returns whole cable length to inventory unless `fault` is set (discarded). Fails `fixed` |
| `startCable(dev, port)`, `cancelCable()` | sets or clears `hand.pending`; `startCable` on a second port calls `connect` |
| `replaceConfig(deviceId, config)`, `patchConfig(deviceId, partial)` | validated; `{errors}` on failure `invalid-config`. Patch deep-merges objects, replaces arrays. Fails `locked` |
| `renameDevice(deviceId, name)` | display name and hostname |
| `answer(reqId, value)` | diagnosis answers; increments attempts |
| `submitSite()` | sells unused, evaluates, `{report, payout}`; if passed updates career, unlocks, emits `site:complete` |
| `resetSite()` | rebuilds SiteState, refunds career cash spent |
| `recordQuiz(questionId, correct)`, `readCodex(entryId)`, `setSetting(key, value)` | a first-time correct debrief answer pays 25 |
| `openPanel(panel, params={})`, `closePanel()` | the only way to open and close panels |
| `setTutorialStep(n)`, `readBrief()` | |

Additions made by core (binding): `game.hasSave()` says whether Continue has anything to continue. `game.portConnector(device, portId)` gives the connector a port takes now, or null. `actions.isUnlocked(siteId)`; `actions.sellable(itemId)` = whole packs that can be returned; `travel(siteId, {force:true})` ignores locks. `resetSite()` also emits `site:enter`. `submitSite()` returns `{ok:true, report, payout:0}` and changes nothing when requirements are not met; after a pass the SiteState stays in place with `submitted:true` until the player leaves, and refuses further work. Core advances the tutorial (`src/core/tutorial.js`); the UI only shows `site().tutorial[siteState().tutorialStep]`, and the tutorial is over when that is undefined. A step may list `mistakes: {dev, port, notPort?, text}[]`; `tutorialNote(game)` returns the text of the first one present, or the failing check's detail. A step for `device:placed`, `link:added` (either cable direction) or `inventory:changed {itemId}` also counts if already done. `bus.on('*', (name, payload) => ...)` hears everything. Switching panels emits only `ui:open` for the new one.

Bus events (name: payload):

`state:mode {mode}`, `travel:start {siteId}`, `site:enter {siteId}`, `site:changed {reason:'place'|'pickup'|'module'|'connect'|'disconnect'|'config'|'answer'|'reset', deviceId?, linkId?}`, `device:placed {deviceId, model, mount}`, `device:removed {deviceId}`, `module:changed {deviceId, portId, moduleId}`, `link:added {linkId, cable, aDev, aPort, bDev, bPort}`, `link:removed {linkId}`, `config:changed {deviceId}`, `inventory:changed {itemId}`, `hand:changed {}`, `cable:pending {dev, port}` or `{dev:null}`, `aim:change {target, prompt}`, `ui:open {panel, params}`, `ui:close {panel}`, `pointer:locked {locked}`, `toast {text, tone:'ok'|'warn'|'bad'|'info'}`, `tutorial:target {target}`, `site:complete {siteId, report, payout}`, `career:changed {}`, `settings:changed {key}`, `sfx {name}`.

`sfx` names: `click, plug, unplug, place, pickup, error, pass, fail, cash, page, travel, step`. Placement, plugging, buying and toasts emit their own `sfx` from core. The UI emits `click` and `page`.

`src/core/solution.js`: `applySolution(game, solution) -> {ok, errors:string[]}` buys whatever each step lacks, then runs it (format in section 14).

## 9. Interaction and controls

The engine raycasts from the screen centre each frame, max 3.5 m, and emits `aim:change` when the target or its prompt changes:

```js
/** @typedef {{kind:'port', deviceId, portId} | {kind:'device', deviceId} | {kind:'mount', mountId, slot:number|null}
 *  | {kind:'cable', linkId} | {kind:'npc'} | {kind:'van'} | {kind:'board'}} Target */   // null = nothing
```

Hit boxes for ports are the PortDef box enlarged 1.25×, 0.03 deep, in front of the face, and win over their device. Rack mounts report the hovered free slot. A held item shows a ghost on a valid mount (green) or an invalid one (red); validity from `canPlace(site, siteState, modelId, mountId, slot)`. Walls and props occlude.

`game.interact.prompt(target) -> {title:string, detail:string, actions:{key:'E'|'F'|'X', verb:string, label:string, enabled:boolean}[]} | null`
`game.interact.perform(verb, target) -> action result`. Verbs: `primary` (E or left click), `configure` (F), `remove` (X), `cancel` (right click).

| target | primary | configure | remove |
|---|---|---|---|
| mount | holding a device: `place`. Otherwise opens `shop` filtered to that mount kind | | |
| device | tool tester: opens `terminal {deviceId}`. Otherwise opens `device {deviceId}` | `device {deviceId}` | `pickUp` |
| port, holding a module | `insertModule` | `device {deviceId, portId}` | `removeModule` if empty |
| port, tool cable | `startCable` (first and second end) | same | `disconnect` if plugged |
| port, tool tester | opens `tester {deviceId, portId}` | same | |
| port, tool hands | free: selects the cable tool and starts a cable. Plugged: opens `device {deviceId, portId}` | same | `disconnect` if plugged, else `removeModule` |
| cable | tool tester: `tester {linkId}` | | `disconnect` |
| npc | `brief` | | |
| van, board | `jobs` | | |

Controls (handled by engine only while the pointer is locked and `ui.panel` is null; the UI handles keys while a panel is open):

| Input | Does |
|---|---|
| Mouse / W A S D / Shift / C | look / move / sprint / hold to crouch |
| E or left click; F; X; right click | primary; configure; remove; cancel cable or stow held item |
| Hold Z | zoom to 28° FOV |
| 1, 2, 3 | hands, cable, tester |
| Q or wheel | next cable type in stock (tool cable) or next held item in stock (tool hands) |
| B, I, J, M, K, T, V, R, H | panels `shop`, `inventory`, `brief`, `netmap`, `codex`, `terminal`, `wifi`, `results` (run checks), `help` |
| Esc or P | `pause` |

Pointer lock: the engine requests it on canvas click when no panel is open. `ui:open` makes the engine call `document.exitPointerLock()` and clear held keys. `ui:close` makes it request lock again (the closing key or click is the user gesture); if refused, the UI shows a "Click to carry on" veil and the canvas click retries. Losing the lock while no panel is open opens `pause`. The browser takes Esc while locked, so that is the Esc path. While a panel is open, Esc closes it; its own hotkey also closes it unless focus is in a text field. `?nolock=1` makes the engine behave as locked at all times and never open `pause` on lock loss (used by automated tests).

## 10. Simulation API and semantics

```js
analyze(site, siteState, opts={ down:{links:string[], devices:string[]} }) -> Analysis
trace(analysis, fromId, target, {service='icmp', flowIndex=0}={}) -> Trace
//   fromId = device id or 'internet'; target = device id | 'ip:<addr>' | 'name:<fqdn>' | 'internet' (= ip:1.1.1.1)
checkConnect(site, siteState, a, b, cableId) -> {ok, reason:null|'occupied'|'wrong-connector'|'no-module'|'no-path'|'same-port', message, lengthM}
canPlace(site, siteState, modelId, mountId, slot) -> {ok, reason, message, slot}
wifiAt(analysis, pos) -> {apId:string|null, label, ssid, band, channel, width, rssi, security}[]   // strongest first, includes rf sources
select(analysis, sel) -> string[]                      // section 11 selectors
evaluate(site, siteState) -> Report                    // section 11
runCommand(analysis, deviceId, line) -> {lines:{text:string, tone?:'ok'|'bad'|'dim'}[], clear?:boolean}
commandsFor(analysis, deviceId) -> {name, usage, help}[]
ip.js: parseIp, formatIp, isValidIp, inSubnet(ip, net, prefix), networkOf(ip, prefix), broadcastOf, maskFromPrefix, prefixFromMask,
       usableHosts(prefix), isPrivate(ip), parseCidr('10.0.0.0/24') -> {network, prefix}
```

All pure and deterministic: no randomness, no Date. They never throw on player-made states; incomplete configs give failures and issues. `analyze` must stay under 10 ms and `evaluate` under 400 ms on the largest site.

```js
/** @typedef {{
 *  site, siteState,
 *  devices:{[id]:{id, powered:boolean, powerReason:null|'poe-missing'|'poe-exceeded'|'poe-standard'|'down', upsBacked:boolean,
 *     ifs:{[ifId]:{ifId, ip:string|null, prefix:number, up:boolean, source:'static'|'dhcp'|'apipa'|null, mac:string, vlan:number|null, mbps:number, domain:string|null, vrrpMaster?:boolean}},
 *     gateway:string|null, dns:string[], poe:null|{budgetW, usedW, ports:{[portId]:number}}}},
 *  links:{[id]:{id, up:boolean, reason:string, mbps:number, duplex:'full'|'half', lengthM:number, totalM:number, errors:boolean, stp:'forwarding'|'blocked'|null}},
 *  ports:{['dev:port']:{linkId:string|null, up:boolean, mbps:number, peer:{dev,port}|null, reason:string}},   // peer looks through passive kit
 *  wifi:{[clientId]:{associated:boolean, reason:null|'no-ssid'|'bad-auth'|'weak-signal'|'unsupported'|'no-radius'|'full', apId, ssid, band, channel, rssi:number|null, mbps:number, interferers:number}},
 *  domains:{[domainId]:{id, members:{dev, ifId}[]}},          // L2 broadcast domains
 *  routes:{[devId]:{dst, prefix, via:string|null, ifId, proto:'connected'|'static'|'ospf'|'dhcp', distance, metric}[]},
 *  leases:{deviceId, ip, serverId, poolId}[], ospfNeighbors:{[devId]:{dev, ifId, area}[]}, tunnels:{['dev:tunN']:{up:boolean, reason:string|null}},
 *  issues:Issue[] }} Analysis */
/** @typedef {{ok:boolean, reason:string, message:string, targetId:string|null, targetIp:string|null,
 *  hops:{deviceId, ifIn:string|null, ifOut:string|null, ip:string|null}[],     // L3 hops only, source first
 *  path:string[],                                                              // every device id passed, L2 included
 *  segments:{linkIds:string[], fromDev:string, mbps:number}[],                 // directed; a LAG is one segment; a Wi-Fi hop has linkIds []
 *  failAt:{deviceId:string, portId?:string}|null, mbps:number, rttMs:number, mtu:number, natted:boolean, viaTunnel:boolean}} Trace */
```

### Physical
1. **Segments.** Follow links through passive devices (`patch-24`/`jack-2`: `fN`↔`bN`; `poe-inj`: `in`↔`out`). `totalM` = sum of copper lengths; a segment runs at its worst cable's capability.
2. **Power.** All mains devices have power (a rack or socket is assumed). PDs need a PSE at the far end of their segment, or an injector on the way. PSE ports are served in port index order until `budgetW` is used; the rest get `poe-exceeded`. A PD above the PSE's standard gets `poe-standard`. `ports[p].poe = false` supplies nothing. `opts.down.devices` are off.
3. **Speed.** Common speed = highest speed ≤ both ports' capabilities, modules, and cable at `totalM`. Copper over 100 m: down, `too-long`. Fibre needs both modules with the same `mbps` and `wave` (else `speed-mismatch` / `transceiver-mismatch`), and cable type = module `fiber` (else `fiber-type-mismatch`), length ≤ module `maxM`. DAC over 7 m: `too-long`. Forced speeds must match, or one side `auto`; two different forced speeds: `speed-mismatch`. A forced speed limits the link.
4. **Duplex.** If exactly one side is `half`, or one side forces a duplex and speed while the other is `auto`: `duplex-mismatch`, `mbps` = 10% of the rate, `errors` true. Both `half`: 50%.
5. **Faults.** `cut`, `txrx-reversed`: down. `bad-termination`: max 100 Mbps, `crc-errors`, `errors` true. Unshielded copper with an end in a zone with `emi:true`: max 100 Mbps, `emi`, `errors` true.
6. **UPS.** A device is `upsBacked` when a `ups` in the same rack carries the total of all other devices in that rack (`watts` + PoE delivered) ≤ `upsWatts`; more than that: `ups-overload` and nobody is backed. PoE-powered kit is backed if its PSE is. Two UPS units add up.

### Layer 2
7. Every device with cap `l2`, `unmanaged`, `svi` or `wifi-ap` has one bridge. Its members are its non-routed ports, SVIs and SSIDs. Frames carry tag `null` or a VLAN id.
   - access port: accepts untagged only, into `accessVlan`; sends that VLAN untagged.
   - trunk: untagged ↔ `nativeVlan`; tagged ↔ that VLAN if allowed. Native VLAN need not be in `allowedVlans`.
   - `unmanaged`: passes frames and tags unchanged between all ports.
   - SSID: acts as an access port in `ssid.vlan`. `isolation` stops traffic between clients of the same AP and SSID.
   - host and router ports: untagged on `ge0`; tag 20 on `ge0.20`.
   - A managed switch carries a VLAN only if it is in its `vlans` list; an access port on an unlisted VLAN is dead (`vlan-missing`). APs and `rt-home` need no list.
   - Different native VLANs on two ends of a trunk: `native-vlan-mismatch`; frames simply land in the other VLAN.
8. **LAG.** Two or more up links between the same two switches with the same speed, and matching non-null `lag` and `lagMode` at both ends, form one edge with summed bandwidth. LAG numbers are local: `lag` 1 may pair with `lag` 2. One-sided or mixed-mode LAG: `lag-mismatch`, members act as single links.
9. **STP.** One common tree, not per VLAN. Root: lowest priority, then lowest device id. Cost by speed; ties by link id. Edges among devices with STP off or unmanaged are never blocked. If those edges alone form a loop (including one such switch cabled to itself, directly or through jacks): `l2-storm`, and every trace crossing any bridge connected to it at L2 fails with `storm`. Any loop with at least one STP switch is broken by blocking (`stp-blocked`). A managed switch with `stp.mode:'off'`: `no-stp`. `bpduGuard` on a port facing another bridge shuts it (`bpdu-guard`).
10. `portSecurity`: harmless in play; used by hardening checks only.

### Wi-Fi
11. Client RSSI = tx + gain - loss1m - 30·log10(max(d,1)) - wall losses. Tx dBm low/medium/high: 2.4 GHz 14/17/20, 5 GHz 17/20/23. loss1m: 40 / 47. Each wall segment whose 2D line is crossed below its height adds its material loss (openings ignored); each `pallet-rack` prop crossed adds 6.
12. Association: client's `wifi.ssid` equals an SSID on a powered AP, a shared enabled band, RSSI ≥ -75, security passes. PSK types need equal `psk`; `wpa3-sae` and `wpa3-enterprise` need a wpa3 client. Enterprise needs `client.wifi.eap`, AP `radius.serverIp` + `secret` matching a powered device with `radiusServer.enabled`, reachable from the AP's management interface on service `radius`. `open` always passes. Best expected rate wins, then RSSI. Beyond `maxClients`: `full` and `ap-overloaded`.
13. Rate = base(width: 20→170, 40→340, 80→700) × quality(≥-55:1, ≥-60:.8, ≥-67:.6, ≥-70:.4, ≥-75:.2) × 0.5^min(interferers, 2). Interferer = any other enabled radio or `rf` source on the band heard at ≥ -80 dBm on an overlapping channel. 2.4 GHz overlap: centre gap 5·|Δch| MHz < half the sum of widths, counting 20 as 22. 5 GHz: overlapping blocks of 20 MHz channels (40 = pairs, 80 = fours, from 36, 52, 100, 116, 132, 149). `channel-overlap` is raised when it affects an associated client; `weak-signal` below -67.

### Layer 3 and services
14. An interface is up when its port, VLAN or radio has any active member. Routed ports need link. `lo0` is always up; a tunnel is up when negotiated.
15. Hosts: same subnet → ARP inside the broadcast domain. Otherwise the gateway, which must be in the subnet (`gateway-outside-subnet`). A DHCP host takes IP, prefix, gateway and DNS from its lease.
16. **DHCP.** Server candidates: any device with an enabled pool whose subnet contains the address of one of its own interfaces in the client's domain; or, through `helper` on an interface in the domain, a reachable server whose pool contains the relay interface's IP. Several directly attached servers: `rogue-dhcp`, and the server with the fewest L2 devices between wins, then lowest id. Clients are served in device id order, reservations first, skipping addresses in static use. None: `apipa` 169.254/16, pool full: `dhcp-exhausted`. Router WANs are DHCP clients of the ISP. Resolve to a fixed point, at most 5 rounds.
17. **Routing.** Longest prefix, then lowest distance (connected 0, static as given (default 1), ospf 110, dhcp default 254), then lowest metric; equal routes = ECMP, chosen by `flowIndex % n`. A static route is live only while its next hop is on an up connected subnet and answers ARP, or its tunnel is up. That makes floating statics work. /31 is supported. VRRP: same group, vip and domain → highest priority alive (then highest IP) answers for the VIP as gateway, next hop or ping target.
18. **OSPF.** Neighbours: both enabled, same domain, same subnet, same area, neither passive. Advertise the subnets of all listed interfaces; `originateDefault` advertises 0.0.0.0/0 while the router has a live non-OSPF default. Cost = `cost` or max(1, round(100000/Mbps)), tunnels 1000.
19. **Rules** apply to packets forwarded between two interfaces of a `rules` device: first match, else `defaultAction`. They are stateful: replies are always allowed. Traffic to or from the device itself is not filtered. Matching uses pre-NAT source and post-forward destination addresses.
20. **NAT.** Leaving through an `outside` interface from any other: source becomes that interface's IP (tunnel traffic is not translated). `portForwards` apply to packets arriving at an outside interface's IP. Overlapping connected subnets on one router: `subnet-overlap`.
21. **ISP.** All `isp` devices share the public internet, 10 ms from each other. Each routes its own /30 or /29. Private source: `private-source`. Private destination: `no-route`. Its `mbps` caps its link. With `dhcp:true` it leases `clientIp`.
22. **VPN.** Up when both devices have tunnels whose `remoteIp` is the other's `localIf` address, both can reach each other, and `psk` (non-empty), `ike` and `encryption` match. The ends use `l3.tunN` addresses in one subnet. Otherwise `tunnel-mismatch` with the first difference named.
23. **Services.** `icmp` always answers. A target answers a service when it is in its `services`, or implied: `dhcp-server`/`dns-server`/`radius-server` enabled → `dhcp`/`dns`/`radius`; `mgmt` flags → `ssh`, `telnet`, `http`, `https`, `snmp`. Else `service-closed`.
24. **DNS.** The client asks its servers in order: reach over `dns`, then records, CNAME up to 5 deep, then the forwarder, then `INTERNET_NAMES` and `site.publicDns`.
25. `trace` checks the forward path, then the reply path (`no-return`). `mbps` = minimum along the path including device throughput, VPN throughput and Wi-Fi rate. TTL 32. `mtu` = minimum device MTU on the path; mixed values across one L2 domain: `mtu-mismatch`.

**Refinements in the shipped simulator** (these win over the numbered rules): frames tagged with a port's native VLAN are dropped; half duplex against auto settles on half at up to 100 Mbps, and a mismatch needs one fixed end at 10/100; BPDU guard trips only when BPDUs would arrive; `mtu-mismatch` ignores ISP kit and standard-MTU hosts on jumbo switches; one flow over a LAG gets one member's speed, while `load` uses the total; `internet` over http/https means a public web server; `resilient.fail` accepts `dev:<id>` and `exclude` also covers links; clients keep leases during failure tests; a failing check over several devices carries `progress: {done, total, working:string[]}` and its `detail` names or counts those already fine; `clean` fails on a site with no working network kit, and its radio codes need at least one Wi-Fi client joined.

Terminal commands. Hosts: `ipconfig` (`/all`), `ping <host>`, `tracert <host>` (alias `traceroute`), `nslookup <name>`, `arp -a`, `netstat`, `help`, `clear`. Network devices: `show ip interface brief`, `show interfaces`, `show vlan`, `show mac-address-table`, `show ip route`, `show spanning-tree`, `show lldp neighbors`, `show power inline`, `show wireless`, `show dhcp`, `show crypto`, `show running-config`, plus ping and traceroute. Abbreviations (`sh ip int br`) by unique prefix. A powered-off device answers with one line saying so.

## 11. Requirements and grading

Selector `Sel` = string or array (union): `dev:<id>`, `tag:<tag>`, `kind:<kind>`, `model:<id>`, `zone:<id>`, `mount:<id>`. `kind:switch` and so on include player-placed kit. A selector matching nothing fails its requirement with "Nothing is installed here yet".

```js
/** @typedef {{id:string, label:string, why:string, required:boolean, objectives:string[], hint:string, type:string, params:object}} Requirement */
/** @typedef {{siteId, passed:boolean, results:{id, pass:boolean, detail:string, evidence:string[]}[], requiredPassed:number, requiredTotal:number,
 *  bonusPassed:number, bonusTotal:number, issues:Issue[], spent:number, budget:number, stars:0|1|2|3, score:number, payout:number}} Report */
```

`detail` names the first failing pair and the plain reason ("Till 2 cannot reach the internet: no default gateway"). `results` keep definition order.

| type | params | passes when |
|---|---|---|
| `reach` | `from:Sel, to:Sel or 'internet' or 'ip:..' or 'name:..', service='icmp'` | every from traces ok to every to (self pairs skipped) |
| `isolate` | `from:Sel, to:Sel or 'internet', services=['icmp','http','https','smb','ssh']` | every from is online (powered, up, non-APIPA IP), and every pair fails for every service with `blocked`, `no-route`, `arp-fail`, `no-gateway`, `no-return`, `private-source` or `unknown-host`. `service-closed` counts as reached |
| `publish` | `server:Sel, service, names?:string[]` | from the internet, some ISP client public IP on that service lands on the server; and each name resolves to such an IP |
| `throughput` | `from, to, minMbps, service='icmp'` | trace ok and `mbps ≥ minMbps` for all pairs |
| `load` | `flows:{from:Sel,to:Sel or 'internet',mbps}[]` | all flows run at once (every from×to pair, flowIndex = running index), and no segment direction, radio (sum of its clients' flows ≤ 60% of the lowest client rate) or device throughput is over capacity |
| `wifi` | `clients:Sel, ssid?, minRssi=-67, minMbps=0, security?:string[]` | all associated and within limits |
| `poe` | `devices:Sel` | all powered |
| `addressing` | `devices:Sel, within?:cidr, method='any' or 'dhcp' or 'static', minHosts?, maxHosts?, sameSubnet?:boolean` | each has a valid non-APIPA IP meeting all; host counts use `usableHosts(prefix)` |
| `separate` | `groups:Sel[]` | no two groups share a broadcast domain or an IP subnet, all members online |
| `resilient` | `from, to, service='icmp', fail:('link' or 'device')[], exclude?:Sel` | baseline ok, and still ok after each single failure. Links: every link except those whose segment ends at an endpoint, server, AP or ISP. Devices: every switch, router and firewall not in `exclude` |
| `ups` | `devices:Sel` | all `upsBacked` |
| `dns` | `from, name, expect:'dev:<id>' or ip` | resolves to that address |
| `harden` | `devices:Sel, checks:string[]` | every check on every device |
| `monitored` | `devices:Sel, collector:Sel, methods:('snmp' or 'syslog' or 'ntp')[]` | syslog/ntp: configured IP belongs to the collector and traces ok on that service; snmp: `v3` on and reachable from the collector |
| `mtu` | `from, to, min` | trace ok and `mtu ≥ min` |
| `tunnel` | `from, to, encryption?:string, ike?:string` | trace ok, `viaTunnel` true, and every tunnel crossed uses the given `encryption` and `ike` |
| `clean` | `codes:string[]` | none of these issues present (always pair it with another requirement that an untouched site fails) |
| `diagnosis` | `question:string, options:{id,text}[], answer:string` | `answers[reqId].value === answer` |
| `removed` | `devices:string[]` | these fixed devices are gone or have no links |

`harden` checks: `strong-password` (≥ 12 characters, not `admin`/`password` based), `no-cleartext` (telnet and http off), `ssh-or-https`, `snmp-safe` (`off` or `v3`), `unused-ports-off` (every unplugged copper port disabled), `edge-protected` (`portfast` and `bpduGuard` on access ports with an endpoint), `wifi-strong` (each SSID is WPA2/WPA3 with psk ≥ 12 or enterprise; `open` only with `captivePortal` and `isolation`). A check for a capability the device lacks passes.

**Stars**: 0 unless all required pass. 1 = all required. +1 when all bonus pass. +1 when `spent ≤ targetSpend` and no `error` or `warn` issues. **Score** 0-100 = 70·required share + 15·bonus share (15 if none) + 15 if the third star's condition holds, minus 5 per wrong diagnosis attempt (max 15). **Payout** if passed = `fee·(1 + 0.25·(stars-1))` + 20% of unspent budget. Replays pay only an improvement.

## 12. Engine API (`src/engine/index.js`)

```js
createEngine({canvas, game}) -> {
  start(), stop(), resize(),
  ready: Promise<void>,                 // resolves after the first frame of the current site
  teleport([x,z], yaw?, pitch?), lookAtTarget(target), currentTarget() -> Target|null,
  setQuality('low'|'high'), stats() -> {fps, drawCalls, triangles}, screenshot() -> dataURL
}
```

- Subscribes to `site:enter` (rebuild world), `site:changed` family (incremental device and cable updates, LEDs from `game.analysis()`), `hand:changed`, `cable:pending`, `ui:*`, `tutorial:target` (pulsing yellow marker), `settings:changed`, `sfx`.
- On `state:mode` title: slow orbit of the hub scene. The engine never opens panels except `pause`; everything else goes through `game.interact` and hotkeys via `actions.openPanel`.
- Collision: circle vs wall segments (minus door/gap openings), solid prop boxes, racks and bounds; slide along surfaces.
- LEDs per port: off = empty or down, `#6FCF4B` = up at best common speed, `#F2A51E` = reduced or errors, `#D8412F` slow blink = cabled but down, `#8A8F8C` = STP blocked.
- Budgets at quality high: ≤ 250 draw calls, ≤ 150k triangles, one 1024 shadow map, pixel ratio ≤ 2. Low: no shadows, pixel ratio 1. Merge static world geometry by material; instance ports. Must run on software WebGL.
- If WebGL is missing, throw `Error('webgl-unavailable')`; main.js shows a message.

## 13. UI API (`src/ui/index.js`)

`createUI({root, game}) -> { destroy() }`. Plain DOM. Imports `./styles.css`. Renders from `store`/events; mutates only through `game.actions`.

| panel | params | content |
|---|---|---|
| `title` | | new, continue, help, settings |
| `jobs` | | site map and job sheets: locked, open, done, stars; travel |
| `brief` | | job sheet: needs, constraints, address facts, live requirement ticks, hints, `diagnosis` questions |
| `shop` | `{mountKind?, category?}` | budget, categories, spec, buy and return |
| `inventory` | | counts; hold, return, choose cable |
| `device` | `{deviceId, portId?}` | drawn front panel from `getPorts`; tabs by caps: Overview, Ports, VLANs, Interfaces, Routing, DHCP, DNS, NAT, Rules, VPN, Wireless, Management. Drafts a copy, Apply calls `replaceConfig`; field errors inline. Multi-select ports for bulk edit, "Shut unused ports", copy and paste config between same-model devices |
| `terminal` | `{deviceId?}` | device picker + `runCommand`, history, tab completion |
| `tester` | `{linkId}` or `{deviceId, portId}` | cable certifier readout: length, speed, faults, both ends |
| `wifi` | | analyser at `player.pos` with `wifiAt`; channel bars per band |
| `netmap` | | SVG logical diagram from `analysis`: devices, link type, speed, state, VLANs, subnets |
| `codex` | `{entryId?}` | |
| `quiz` | `{questionIds, siteId?}` | or practice by domain |
| `results` | `{final?:boolean}` | requirement results with evidence and issues; Submit; after submit the debrief and payout |
| `pause`, `help` | | settings, reset site, back to hub; controls |

HUD (not panels): crosshair, aim prompt, hand and tool strip, requirement tally, budget, tutorial step, toasts, travel card (driven by `travel:start`, minimum 1.6 s, 0.2 s with reduced motion). DOM hooks for tests: panel root `data-panel="<name>"`, main buttons `data-action="<verb>"` (`new-game, continue, travel:<siteId>, buy:<itemId>, apply, submit, close`), HUD prompt `data-hud="prompt"`. Minimum supported viewport 1024 × 640; narrower or touch-only screens get a "needs a keyboard and mouse" notice. Focus is visible and trapped in panels; labels on all inputs; colour never the only signal.

## 14. Content API (`src/content/index.js`)

```js
SITES: SiteDef[] (order ascending, hub first), getSite(id), SOLUTIONS: {[siteId]: Solution}
CODEX: {id, objective, domain:1|2|3|4|5, title, summary, body:{h:string, p:string[]}[], coverage:'played'|'taught'}[]
QUIZ: {id, objective, question, options:string[4], answer:0|1|2|3, explain}[]
OBJECTIVES: {[number]: {domain, title}}      // all 25, titles as in PLAN.md
TIPS: {text, objective}[]                    // travel card
/** @typedef {{siteId:string, design:string, steps:Step[]}} Solution */
```

Steps (strings `dev:port`):

```js
{op:'place', id:'r1', model:'rt-branch', mount:'rack-a', slot:4}      // id becomes the device id
{op:'module', dev:'sw1', port:'xe1', module:'sfp-10g-sr'}
{op:'connect', a:'r1:ge0', b:'ont:lan1', cable:'cat6'}
{op:'disconnect', port:'sw1:ge3'}      {op:'remove', dev:'rogue'}
{op:'config', dev:'r1', patch:{...}}                                   // patchConfig
{op:'answer', req:'q-cause', value:'duplex'}
```

A codex entry exists for each of the 25 objectives. Quiz: at least 60 questions, at least 2 per objective.

## 15. Debug hook

`src/main.js` always sets `window.__game = { game, engine, ui, ready, version }`, plus shortcuts: `state()`, `analysis()`, `report()`, `travel(id)`, `solve(id)`, `open(panel, params)`, `close()`, `teleport`, `lookAt(target)`, `aim()`, `press(verb)` (= `interact.perform(verb, aim())`). URL flags: `?site=<id>` jumps straight in and bypasses locks, `?nolock=1`, `?quality=low`, `?fresh=1` ignores and does not write the save.

## 16. Worked example: `home` (abridged; D completes the layout)

```js
export const home = { id:'home', order:1, hub:false, name:'The Spare Room', budget:260, targetSpend:180, fee:300, unlockAfter:null, /* ... */
  devices: [
    {id:'ont', model:'isp-ont', mount:'wall-ont', name:'Fibre ONT', tags:['isp'], locked:true,
      config:{ l3:{lan1:{ip:'203.0.113.1',prefix:30}}, isp:{clientIp:'203.0.113.2',dhcp:true,mbps:500} }},
    {id:'pc', model:'pc', mount:'desk-pc', name:'Work PC', tags:['wired']},
    {id:'nas', model:'nas', mount:'shelf-nas', name:'Backup NAS', tags:['wired']},
    {id:'laptop', model:'laptop', mount:'sofa-table', name:"Priya's laptop", tags:['wifi']} ],
  requirements: [
    {id:'net', label:'Work PC is online', why:'Priya starts Monday.', required:true, objectives:['1.7','3.4'], hint:'ONT to WAN, then PC to a LAN port.',
      type:'reach', params:{from:'dev:pc', to:'name:www.example.com', service:'https'}},
    {id:'wifi', label:'Laptop on encrypted Wi-Fi', why:'...', required:true, objectives:['2.3'], hint:'...',
      type:'wifi', params:{clients:'dev:laptop', minRssi:-67, minMbps:100, security:['wpa2-psk','wpa3-sae','wpa2-wpa3']}} ] };

export const homeSolution = { siteId:'home', design:'One Wi-Fi router', steps: [
  {op:'place', id:'r1', model:'rt-home', mount:'shelf-router'},
  {op:'connect', a:'ont:lan1', b:'r1:wan', cable:'cat6'},
  {op:'connect', a:'r1:lan1', b:'pc:eth0', cable:'cat6'},
  {op:'connect', a:'r1:lan2', b:'nas:eth0', cable:'cat6'},
  {op:'config', dev:'r1', patch:{ ssids:[{id:'ssid1',name:'Spare Room',security:'wpa2-wpa3',psk:'kettle-drum-harbour',vlan:1,bands:['2.4','5'],hidden:false,isolation:false,captivePortal:false}],
      mgmt:{password:'correct-battery-7',telnet:false,http:false,snmp:'off'} }},
  {op:'config', dev:'laptop', patch:{ wifi:{ssid:'Spare Room',psk:'kettle-drum-harbour'} }} ] };
```

Because `patchConfig` merges deeply, adding `l3.vlan20` in a patch keeps existing interfaces; setting `l3.vlan1` to `null` removes it. Patches must supply complete objects inside arrays. Partial `IfConfig`, `PortConfig` or tunnel objects are completed from their defaults by core (`createSiteState`, `patchConfig`) using `normalizeConfig(modelId, config) -> DeviceConfig`, exported by `src/sim/config.js`.

## 17. Task assignments

Common to all: read PLAN.md and this file first. Four agents share one checkout: write only in your own paths, do not run formatters across the repo, do not commit, do not add dependencies. Do not start long-running servers on the default port; use `npx vite --port 51xx` (B 5181, C 5182) and stop what you started. If a dependency file is not there yet, code to the contract, stub it inside your own test or scratch code, and check again before you finish. Report: files, deviations, known gaps.

**INT (integrator).** Best done before the others start: `bus`, `store`, `state`, `actions`, `interact`, `save`, `solution`, `game`, `index.html` (`<canvas id="view">`, `<div id="ui">`), `main.js`. Then core tests, end-to-end browser test (title → each site → `solve` → passed; one site through real pointer and keyboard input), `render.yaml` static site (`npm ci && npm run build`, publish `dist`), README. Settle cross-agent disputes.

**A (SIM).** Own `src/sim/**`, `tests/sim/**`. Write in this order so others can import early: `vocab.js`, `catalog.js`, `config.js`, `geometry.js`, `index.js`; then `physical`, `l2`, `wifi`, `l3`, `analyze`, `trace`, `requirements`, `terminal`. Sections 2-5, 10 and 11 are your spec. Tests: at least one per numbered semantic rule and per requirement type, plus catalogue checks (ports inside the face, no overlap) and a fuzz test that random wiring and configs never throw. Messages are read by learners: accurate, short, naming the device.

**B (ENGINE).** Own `src/engine/**`. Sections 2, 6 (Layout, props), 9, 12 are your spec; look from PLAN.md "Visual direction". Build every catalogue model procedurally: ports drawn from `getPorts`, cage and RJ45 shapes, connectors with boots in the cable colour, modules, LEDs, printed port labels (canvas textures). Cables: tube curves with sag, tray runs, live preview from a pending port to the hand. Test against a local throwaway site with one of every prop, device and mount kind, and take screenshots. Ports on a 48-port switch must be comfortably aimable from 1 m, and at 0.6 m with zoom readable.

**C (UI).** Own `src/ui/**`. Sections 5, 8, 9, 13 are your spec; look from PLAN.md. The device panel matters most: a learner must be able to configure VLANs, trunks, subinterfaces, DHCP, NAT, rules, OSPF, VPN and Wi-Fi without a manual, with prefix and dotted mask both shown and dropdowns for every vocabulary. Draft edits survive tab switches; warn before discarding. Test with a scratch page and stub game until core exists, then for real. All text from data goes through `textContent`, never `innerHTML`.

**D (CONTENT).** Own `src/content/**`, `tests/content/**`. Section 6, 11, 14 and PLAN.md "Sites" are your spec. Write site data and layouts first, then solutions, then codex, quiz, tips. Tests for every site: definition is well-formed (ids unique; mounts, ports, tags, quiz ids, props and materials exist; mounts reachable and not inside walls; spawn free), an untouched site does not pass, the reference solution passes all required and bonus with 3 stars within budget, no `error` or `warn` issues. For at least 3 sites add an alternative design that also passes, and for every site one plausible wrong design that fails the requirement meant to catch it. Set `budget` ≈ 1.35× and `targetSpend` ≈ 1.12× the reference spend. If the sim seems wrong, report it with a minimal case; do not bend the content to a bug. Facts must be accurate for N10-009; do not copy exam questions.
