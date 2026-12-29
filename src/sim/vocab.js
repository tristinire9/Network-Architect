/** Shared vocabularies. Everything here is frozen. Lists are exactly those in docs/CONTRACTS.md section 3. */
function freeze(value) {
  for (const inner of Object.values(value)) if (inner && typeof inner === 'object') freeze(inner);
  return Object.freeze(value);
}

export const MOUNT_KINDS = freeze(['rack','desk','wall','ceiling']);
export const DEVICE_KINDS = freeze(['router','firewall','switch','wifi-router','ap','endpoint','server','isp','patch','injector','converter','ups']);
export const MEDIA = freeze(['rj45','sfp','sfp+','qsfp28']);
export const CONNECTORS = freeze(['rj45','lc','dac10','dac100']);
export const CABLES = freeze(['cat5e','cat6','cat6a','mmf-om4','smf-os2','dac-10g','dac-100g']);
export const CAPS = freeze(['l2','unmanaged','l3','subif','svi','ospf','nat','dhcp-server','dns-server','rules','vpn','vrrp',
  'stp','lag','pse','wifi-ap','wifi-client','host','services','mgmt','passive','isp','ups','radius-server']);

export const PORT_MODES = freeze(['access','trunk','routed']);
export const PORT_SPEEDS = freeze(['auto',10,100,1000,2500,10000,100000]);
export const DUPLEX = freeze(['auto','full','half']);
export const LAG_MODES = freeze(['lacp','static']);
export const STP_MODES = freeze(['off','rstp']);
export const MTUS = freeze([1500, 9000]);
export const BANDS = freeze(['2.4','5']);
export const CHANNELS_24 = freeze([1,2,3,4,5,6,7,8,9,10,11]);
export const CHANNELS_5 = freeze([36,40,44,48,52,56,60,64,100,104,108,112,116,120,124,128,132,136,140,144,149,153,157,161]);
export const WIDTHS = freeze({ '2.4': [20,40], '5': [20,40,80] });
export const POWER_LEVELS = freeze(['low','medium','high']);
export const WIFI_SECURITY = freeze(['open','wep','wpa2-psk','wpa3-sae','wpa2-wpa3','wpa2-enterprise','wpa3-enterprise']);
export const RULE_ACTIONS = freeze(['allow','deny']);
export const SNMP_MODES = freeze(['off','v2c','v3']);
export const IKE_VERSIONS = freeze(['ikev1','ikev2']);
export const ENCRYPTION = freeze(['3des','aes128','aes256']);
export const DNS_TYPES = freeze(['A','AAAA','CNAME','MX','TXT','PTR']);   // only A and CNAME are resolved
export const POE_STANDARDS = freeze({ af: 15.4, at: 30, bt: 60 });          // max watts per port at the PSE
export const LINK_FAULTS = freeze(['cut','bad-termination','txrx-reversed']);
export const WALL_LOSS_DB = freeze({ drywall:3, glass:2, brick:8, concrete:12, metal:15 });

export const SERVICES = freeze({   // name -> transport and port
  icmp:{proto:'icmp',port:null}, http:{proto:'tcp',port:80}, https:{proto:'tcp',port:443}, dns:{proto:'udp',port:53},
  dhcp:{proto:'udp',port:67}, ssh:{proto:'tcp',port:22}, telnet:{proto:'tcp',port:23}, ftp:{proto:'tcp',port:21},
  sftp:{proto:'tcp',port:22}, tftp:{proto:'udp',port:69}, smtp:{proto:'tcp',port:25}, smtps:{proto:'tcp',port:587},
  snmp:{proto:'udp',port:161}, syslog:{proto:'udp',port:514}, ntp:{proto:'udp',port:123}, ldap:{proto:'tcp',port:389},
  ldaps:{proto:'tcp',port:636}, smb:{proto:'tcp',port:445}, sql:{proto:'tcp',port:1433}, rdp:{proto:'tcp',port:3389},
  sip:{proto:'udp',port:5060}, radius:{proto:'udp',port:1812}, rtsp:{proto:'tcp',port:554}, dicom:{proto:'tcp',port:104},
  iscsi:{proto:'tcp',port:3260} });

export const INTERNET_HOSTS = freeze({ '1.1.1.1':['icmp','dns'], '8.8.8.8':['icmp','dns'],
  '198.51.100.80':['icmp','http','https'], '198.51.100.90':['icmp','http','https'] });
export const INTERNET_NAMES = freeze({ 'www.example.com':'198.51.100.80', 'cloud.example.com':'198.51.100.90' });

export const TRACE_REASONS = freeze(['ok', 'no-power', 'no-ip', 'link-down', 'wifi-not-associated', 'storm', 'ip-conflict', 'no-gateway',
  'arp-fail', 'no-route', 'ttl-expired', 'blocked', 'private-source', 'no-return', 'service-closed', 'dns-fail', 'unknown-host', 'tunnel-down']);

export const LINK_REASONS = freeze(['ok', 'no-power', 'port-disabled', 'unplugged-far-end', 'too-long', 'connector-mismatch', 'transceiver-mismatch',
  'fiber-type-mismatch', 'speed-mismatch', 'cut', 'txrx-reversed', 'bpdu-guard']);

/** Issue code -> severity, Network+ objective and a plain English title. */
export const ISSUES = freeze({
  'l2-storm': { severity: 'error', objective: '5.3', title: 'Switching loop is causing a broadcast storm' },
  'ip-conflict': { severity: 'error', objective: '5.3', title: 'Two devices share one IP address' },
  'poe-exceeded': { severity: 'error', objective: '5.2', title: 'PoE power budget is used up' },
  'poe-standard': { severity: 'error', objective: '5.2', title: 'PoE standard is too low for the device' },
  'link-down': { severity: 'error', objective: '5.2', title: 'Cabled link is down' },
  'vlan-missing': { severity: 'error', objective: '5.3', title: 'VLAN does not exist on the switch' },
  'dhcp-exhausted': { severity: 'error', objective: '5.3', title: 'DHCP pool has run out of addresses' },
  'apipa': { severity: 'error', objective: '5.3', title: 'No DHCP answer, so the device gave itself a 169.254 address' },
  'gateway-outside-subnet': { severity: 'error', objective: '5.3', title: 'Default gateway is not in the device subnet' },
  'tunnel-mismatch': { severity: 'error', objective: '3.5', title: 'VPN tunnel cannot be agreed' },
  'wifi-auth-failed': { severity: 'error', objective: '5.4', title: 'Wi-Fi sign-in failed' },
  'subnet-overlap': { severity: 'error', objective: '1.7', title: 'Subnets on one router overlap' },
  'ups-overload': { severity: 'error', objective: '2.4', title: 'UPS is overloaded' },
  'duplex-mismatch': { severity: 'warn', objective: '5.2', title: 'Duplex settings do not match' },
  'native-vlan-mismatch': { severity: 'warn', objective: '2.2', title: 'Native VLAN differs at the two ends of a trunk' },
  'lag-mismatch': { severity: 'warn', objective: '2.2', title: 'Link aggregation does not match at both ends' },
  'rogue-dhcp': { severity: 'warn', objective: '4.2', title: 'More than one DHCP server is answering' },
  'crc-errors': { severity: 'warn', objective: '5.2', title: 'Damaged frames (CRC errors) from a badly terminated cable' },
  'emi': { severity: 'warn', objective: '5.2', title: 'Electrical interference on an unshielded cable' },
  'channel-overlap': { severity: 'warn', objective: '5.4', title: 'Wi-Fi channels overlap' },
  'weak-signal': { severity: 'warn', objective: '5.4', title: 'Wi-Fi signal is weak' },
  'ap-overloaded': { severity: 'warn', objective: '5.4', title: 'Too many clients for one access point' },
  'mtu-mismatch': { severity: 'warn', objective: '2.2', title: 'MTU differs within one network' },
  'default-password': { severity: 'warn', objective: '4.3', title: 'Default password is still in use' },
  'insecure-mgmt': { severity: 'warn', objective: '4.3', title: 'Management uses cleartext protocols' },
  'weak-wifi-security': { severity: 'warn', objective: '4.3', title: 'Wi-Fi security is weak' },
  'speed-below-port': { severity: 'info', objective: '5.2', title: 'Link runs slower than its ports allow' },
  'no-stp': { severity: 'info', objective: '2.2', title: 'Spanning tree is turned off' },
  'stp-blocked': { severity: 'info', objective: '2.2', title: 'Spanning tree is holding a spare link in reserve' },
});
