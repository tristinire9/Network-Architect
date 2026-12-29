import { canPlace, checkConnect, getCable, getItem, getModel, getModule, getPort } from '../sim/index.js';
import { linkAt } from './state.js';

const act = (key, verb, label, enabled = true) => ({ key, verb, label, enabled });
const cap = (s) => s.toUpperCase();

/** Turns what the player is looking at, plus what they hold, into prompts and actions. */
export function createInteract(game) {
  const { actions } = game;
  const hand = () => game.store.get().hand;
  const heldType = () => (hand().item ? getItem(hand().item).type : null);
  const speed = (mbps) => (mbps >= 1000 ? `${mbps / 1000} Gbps` : `${mbps} Mbps`);

  function portPrompt({ deviceId, portId }) {
    const st = game.siteState();
    const d = st.devices[deviceId];
    const def = d && getPort(d.model, portId);
    if (!def) return null;
    const h = hand();
    const link = linkAt(st, deviceId, portId);
    const mod = d.modules[portId];
    const far = link && (link.a.dev === deviceId && link.a.port === portId ? link.b : link.a);
    const bits = [cap(def.media)];
    if (mod) bits.push(getModule(mod).name);
    if (link) {
      const live = game.analysis().ports[`${deviceId}:${portId}`];
      bits.push(`to ${st.devices[far.dev]?.name ?? far.dev} ${far.port}`, live?.up ? speed(live.mbps) : 'no link');
    } else bits.push('empty');
    const out = [];
    if (heldType() === 'module') out.push(act('E', 'primary', `Fit ${getModule(h.item).name}`, !mod && !link));
    else if (h.tool === 'tester') out.push(act('E', 'primary', 'Test this port'));
    else if (h.pending) {
      const same = h.pending.dev === deviceId && h.pending.port === portId;
      if (same) out.push(act('E', 'primary', 'Take the plug back out'));
      else {
        const c = checkConnect(game.site(), st, h.pending, { dev: deviceId, port: portId }, h.cable);
        const cable = getCable(h.cable);
        if (c.ok) bits.push(`${c.lengthM} m run, ${st.inventory[h.cable] ?? 0}${cable.unit === 'm' ? ' m' : ''} in stock`);
        else bits.push(c.message);
        out.push(act('E', 'primary', `Plug ${cable.name} in here`, c.ok));
      }
    } else if (link) out.push(act('E', 'primary', h.tool === 'cable' ? 'Already in use' : 'Configure port', h.tool !== 'cable'));
    else out.push(act('E', 'primary', 'Start a cable here'));
    out.push(act('F', 'configure', 'Configure'));
    if (link) out.push(act('X', 'remove', 'Unplug', link.removable));
    else if (mod) out.push(act('X', 'remove', 'Pull module', !d.locked));
    return { title: `${d.name}: ${def.label}`, detail: bits.join(', '), actions: out };
  }

  function prompt(target) {
    const st = game.siteState();
    if (!target || !st) return null;
    const h = hand();
    switch (target.kind) {
      case 'mount': {
        const m = game.site().layout.mounts.find((x) => x.id === target.mountId);
        if (!m) return null;
        const title = m.kind === 'rack' && target.slot ? `${m.name}, slot ${target.slot}` : m.name;
        if (heldType() === 'device') {
          const c = canPlace(game.site(), st, h.item, m.id, target.slot);
          return { title, detail: c.ok ? '' : c.message, actions: [act('E', 'primary', `Install ${getModel(h.item).name}`, c.ok)] };
        }
        return { title, detail: `Empty ${m.kind} mount`, actions: [act('E', 'primary', 'Order kit that fits here')] };
      }
      case 'device': {
        const d = st.devices[target.deviceId];
        if (!d) return null;
        const live = game.analysis().devices[d.id];
        const ip = Object.values(live?.ifs ?? {}).find((i) => i.ip)?.ip;
        const detail = [live && !live.powered ? 'no power' : null, ip].filter(Boolean).join(', ');
        const out = [act('E', 'primary', h.tool === 'tester' ? 'Open a terminal' : 'Open')];
        if (h.tool === 'tester') out.push(act('F', 'configure', 'Configure'));
        if (!d.fixed || d.removable) out.push(act('X', 'remove', 'Take down'));
        return { title: d.name, detail: [getModel(d.model).name, detail].filter((x) => x && x !== d.name).join(', '), actions: out };
      }
      case 'port': return portPrompt(target);
      case 'cable': {
        const l = st.links[target.linkId];
        if (!l) return null;
        const name = (e) => `${st.devices[e.dev]?.name ?? e.dev} ${e.port}`;
        const out = h.tool === 'tester' ? [act('E', 'primary', 'Test this cable')] : [];
        out.push(act('X', 'remove', 'Unplug both ends', l.removable));
        return { title: `${getCable(l.cable).name}, ${l.lengthM} m`, detail: `${name(l.a)} to ${name(l.b)}`, actions: out };
      }
      case 'npc': return { title: game.site().contact.name, detail: game.site().client.replace(`${game.site().contact.name}, `, ''), actions: [act('E', 'primary', 'Talk about the job')] };
      case 'van': return { title: 'Your van', detail: '', actions: [act('E', 'primary', 'Choose a job')] };
      case 'board': return { title: 'Job board', detail: '', actions: [act('E', 'primary', 'Look at the jobs')] };
      default: return null;
    }
  }

  const nothing = { ok: false, reason: 'nothing', message: 'Nothing to do there.' };

  function perform(verb, target) {
    const h = hand();
    if (verb === 'cancel') return h.pending ? actions.cancelCable() : actions.holdItem(null);
    const st = game.siteState();
    if (!target || !st) return nothing;
    const { deviceId, portId } = target;
    switch (target.kind) {
      case 'mount': {
        if (verb !== 'primary') return nothing;
        if (heldType() === 'device') return actions.place(h.item, target.mountId, target.slot);
        const m = game.site().layout.mounts.find((x) => x.id === target.mountId);
        return actions.openPanel('shop', { mountKind: m?.kind });
      }
      case 'device':
        if (verb === 'remove') return actions.pickUp(deviceId);
        return verb === 'primary' && h.tool === 'tester'
          ? actions.openPanel('terminal', { deviceId }) : actions.openPanel('device', { deviceId });
      case 'port': {
        const link = linkAt(st, deviceId, portId);
        if (verb === 'configure') return actions.openPanel('device', { deviceId, portId });
        if (verb === 'remove') {
          if (link) return actions.disconnect(link.id);
          return st.devices[deviceId]?.modules[portId] ? actions.removeModule(deviceId, portId) : nothing;
        }
        if (heldType() === 'module') return actions.insertModule(deviceId, portId, h.item);
        if (h.tool === 'tester') return actions.openPanel('tester', { deviceId, portId });
        if (h.tool === 'hands' && link) return actions.openPanel('device', { deviceId, portId });
        return actions.startCable(deviceId, portId);
      }
      case 'cable':
        if (verb === 'remove') return actions.disconnect(target.linkId);
        return verb === 'primary' && h.tool === 'tester' ? actions.openPanel('tester', { linkId: target.linkId }) : nothing;
      case 'npc': return verb === 'primary' ? actions.openPanel('brief') : nothing;
      case 'van':
      case 'board': return verb === 'primary' ? actions.openPanel('jobs') : nothing;
      default: return nothing;
    }
  }
  return { prompt, perform };
}
