import { h } from './dom.js';
import { getPort } from '../sim/index.js';
import { btn, endLabel, itemDef, kv, linkAt, reasonText, section, speed, stamp, status } from './widgets.js';

const PAIRS = [['1', '#E58A2B', true], ['2', '#E58A2B'], ['3', '#4E9A47', true], ['4', '#3C6FB4'], ['5', '#3C6FB4', true], ['6', '#4E9A47'], ['7', '#8A5A36', true], ['8', '#8A5A36']];

/** Pin to pin continuity, drawn the way a cable tester shows it. */
function wiremap(fault) {
  const to = [0, 1, 2, 3, 4, 5, 6, 7];
  if (fault === 'txrx-reversed') { to[0] = 2; to[1] = 5; to[2] = 0; to[5] = 1; }
  return h('svg.wiremap', { viewBox: '0 0 320 176', role: 'img', 'aria-label': fault === 'cut' ? 'All eight wires open' : fault === 'txrx-reversed' ? 'Pins 1 and 2 are swapped with 3 and 6' : fault === 'bad-termination' ? 'Pin 7 and 8 make poor contact' : 'All eight wires straight through' },
    PAIRS.map(([pin, color, striped], i) => {
      const y = 14 + i * 21; const y2 = 14 + to[i] * 21;
      const poor = fault === 'bad-termination' && i > 5;
      return h('g', { key: pin }, h('text', { x: 8, y: y + 5, 'font-size': 14 }, pin), h('text', { x: 304, y: y + 5, 'font-size': 14 }, pin),
        fault === 'cut' ? [h('line', { x1: 26, y1: y, x2: 130, y2: y, stroke: color, 'stroke-width': 5 }), h('line', { x1: 188, y1: y, x2: 296, y2: y, stroke: color, 'stroke-width': 5 })]
          : h('line', { x1: 26, y1: y, x2: 296, y2: y2, stroke: color, 'stroke-width': 5, 'stroke-dasharray': poor ? '3 9' : undefined }),
        striped && fault !== 'cut' ? h('line', { x1: 26, y1: y, x2: 296, y2: y2, stroke: '#F6F6F0', 'stroke-width': 2, 'stroke-dasharray': '7 7' }) : null);
    }));
}

const FAULT = { cut: 'The copper is broken. Unplug this cable and run a new one.', 'txrx-reversed': 'The plug was wired in the wrong order. Replace the cable.', 'bad-termination': 'One plug was crimped badly, so frames arrive damaged. Replace the cable.' };
const FIX = {
  'too-long': 'Use fibre, or shorten the run with a switch part way.', 'transceiver-mismatch': 'Fit the same transceiver type at both ends.', 'fiber-type-mismatch': 'Multimode transceivers need multimode fibre, single-mode need single-mode.',
  'speed-mismatch': 'Set both ends to auto, or to the same speed.', 'port-disabled': 'Turn the port on in the device settings.', 'no-power': 'Check that both devices have power.', 'unplugged-far-end': 'The far side of this run is not plugged into anything.', 'bpdu-guard': 'A switch is plugged into a port meant for end devices.',
};

export function testerPanel(ctx, params) {
  const { game } = ctx;
  return {
    title: 'Cable tester', size: 'medium', where: () => params,
    view() {
      const st = game.siteState(); const a = game.analysis();
      const link = params.linkId ? st?.links[params.linkId] : linkAt(st, params.deviceId, params.portId);
      if (!link) {
        const d = st?.devices[params.deviceId];
        const mod = d?.modules[params.portId];
        return h('div.sheet-body', null, h('div.tester-screen', null, h('b', null, 'NO CABLE'), h('p', null, d ? `${endLabel(st, { dev: d.id, port: params.portId })} is empty.` : 'That cable has been unplugged.')),
          d ? kv([['Port type', getPort(d.model, params.portId)?.media.toUpperCase()], mod ? ['Module fitted', itemDef(mod)?.def.name] : null]) : null,
          h('p', null, 'Plug a cable in, then test again.'));
      }
      const l = a.links[link.id]; const cable = itemDef(link.cable)?.def;
      const issues = a.issues.filter((i) => i.linkId === link.id);
      const copper = cable?.connector === 'rj45';
      const errs = !!l?.errors;
      // A swapped or cut wire is a physical result. Everything else is about the link.
      const tone = link.fault || (l && !l.up) ? 'bad' : errs || issues.some((i) => i.severity === 'warn') ? 'warn' : 'ok';
      const reach = cable?.speeds?.length ? Math.max(0, ...cable.speeds.filter((s) => (l?.totalM ?? link.lengthM) <= s.maxM).map((s) => s.mbps)) : null;
      const why = link.fault ? reasonText(link.fault) : l?.up ? (errs ? 'Working, with errors' : 'Working') : reasonText(l?.reason);
      const side = (end) => {
        const d = st.devices[end.dev]; const mod = d?.modules[end.port]; const c = d?.config.ports[end.port];
        return h('div.card', { key: `${end.dev}:${end.port}` }, h('h4', null, endLabel(st, end)), kv([['Port type', getPort(d.model, end.port)?.media.toUpperCase()], mod ? ['Module', itemDef(mod)?.def.name] : null,
          c ? ['Set to', `${c.enabled ? '' : 'shut down, '}${c.speed === 'auto' ? 'auto speed' : speed(c.speed)}, ${c.duplex} duplex`] : ['Set to', 'passive, no settings']]), c ? btn('Open device', () => ctx.go('device', { deviceId: end.dev, portId: end.port }), { small: true }) : null);
      };
      return h('div.sheet-body', null,
        h('div.tester-top', null,
          h('div.tester-screen', null, h('div.t-row', null, h('span', null, cable?.name), h('span', null, `${link.lengthM} m`)), h('b', null, l?.up ? speed(l.mbps) : 'NO LINK'),
            h('div.t-row', null, h('span', null, l?.up ? `${l.duplex === 'half' ? 'Half' : 'Full'} duplex` : ''), h('span', null, errs ? 'CRC errors: rising' : 'CRC errors: 0')), h('p', null, why)),
          stamp(tone === 'ok' ? 'Pass' : tone === 'warn' ? 'Marginal' : 'Fail', tone)),
        link.fault || (l && !l.up) || errs || issues.length ? section('What it means', link.fault ? h('p', null, FAULT[link.fault]) : FIX[l?.reason] ? h('p', null, FIX[l.reason]) : null,
          issues.length ? h('ul.plain', null, issues.map((i, n) => h('li', { key: n }, i.message))) : null) : null,
        h('div.split-even', null,
          h('div', null, copper ? section('Wire map', wiremap(link.fault)) : section('Lead', h('p', null, cable?.connector === 'lc' ? 'Fibre pair with LC plugs. Light passes in both directions.' : 'Direct attach copper with fixed ends.'))),
          h('div', null, section('Measurements', kv([['This cable', `${link.lengthM} m`], l && l.totalM !== link.lengthM ? ['Whole run, through panels and jacks', `${l.totalM} m`] : null,
            copper ? ['Copper limit', status((l?.totalM ?? 0) > 100 ? 'bad' : 'ok', '100 m')] : null, reach !== null ? ['This run can carry', reach ? speed(reach) : 'nothing, too long'] : null, ['Shielding', cable?.connector === 'lc' ? 'Not needed, light ignores interference' : cable?.shielded ? 'Shielded' : 'Unshielded'],
            l?.stp === 'blocked' ? ['Spanning tree', status('off', 'Held in reserve')] : null]), link.removable ? btn('Unplug this cable', () => ctx.actions.disconnect(link.id), { small: true, action: 'unplug' }) : h('p.fine', null, 'This cable runs inside the wall and cannot be removed.')))),
        h('div.cards', null, side(link.a), side(link.b)));
    },
  };
}
