import { place, plug, safeMgmt, set, ssid } from '../kit.js';

const wifi = { ssid: 'Spare Room', psk: 'kettle-drum-harbour' };
export const homeSolution = {
  siteId: 'home', design: 'One Wi-Fi router on the living room shelf, wired star for the spare room',
  steps: [
    place('r1', 'rt-home', 'shelf-router'),
    plug('ont:lan1', 'r1:wan'), plug('r1:lan1', 'pc:eth0'), plug('r1:lan2', 'nas:eth0'), plug('r1:lan3', 'printer:eth0'),
    set('r1', { ssids: [ssid('ssid1', wifi.ssid, 1, wifi.psk)], mgmt: safeMgmt('correct-battery-7') }),
    set('laptop', { wifi }), set('phone', { wifi }),
  ],
};
