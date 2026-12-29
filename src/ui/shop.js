import { h } from './dom.js';
import { OBJECTIVES } from '../content/index.js';
import { getPorts, shopItems } from '../sim/index.js';
import { frontPanel } from './front.js';
import { btn, money, speed, status, tabBar } from './widgets.js';

const CATS = [['gateway', 'Routers and firewalls'], ['switch', 'Switches'], ['wireless', 'Wireless'], ['power', 'Power'], ['passive', 'Converters'], ['cable', 'Cables'], ['module', 'Transceivers']];
const MOUNT = { rack: 'a rack slot', desk: 'a desk or shelf', wall: 'a wall mount', ceiling: 'a ceiling mount' };
const WHERE = { rack: 'rack', desk: 'desk', wall: 'wall', ceiling: 'ceiling' };
const GROUP = { 'mmf-om4': 'multimode (OM4)', 'smf-os2': 'single-mode (OS2)' };

/** Short facts a buyer compares. */
export function specs({ type, def }) {
  if (type === 'cable') {
    return [def.speeds.length ? def.speeds.map((s) => `${speed(s.mbps)} up to ${s.maxM} m`).join(', ') : 'Speed set by the transceivers',
      def.unit === 'm' ? `${def.pack} m reel` : 'Single lead', { rj45: 'RJ45 plugs', lc: 'LC plugs, needs transceivers', dac10: 'Fits SFP+ cages directly', dac100: 'Fits QSFP28 cages directly' }[def.connector],
      def.connector === 'rj45' ? (def.shielded ? 'Shielded' : 'Unshielded') : null].filter(Boolean);
  }
  if (type === 'module') {
    return [speed(def.mbps), `Fits ${def.media.map((m) => m.toUpperCase()).join(' and ')}`, def.fiber ? `${GROUP[def.fiber]} fibre, ${def.wave} nm` : 'Copper, RJ45 plug', `Up to ${def.maxM >= 1000 ? `${def.maxM / 1000} km` : `${def.maxM} m`}`];
  }
  const groups = {};
  for (const p of getPorts(def.id)) {
    if (p.hidden) continue;
    const k = `${p.media === 'rj45' ? 'RJ45' : p.media.toUpperCase()} ${speed(Math.max(...p.speeds))}${p.poe ? ' PoE' : ''}`;
    groups[k] = (groups[k] ?? 0) + 1;
  }
  const c = new Set(def.caps);
  return [
    ...Object.entries(groups).map(([k, n]) => `${n} \u00d7 ${k}`),
    def.poe?.role === 'pse' ? `PoE budget ${def.poe.budgetW} W (802.3${def.poe.standard})` : null,
    def.poe?.role === 'pd' ? `Powered by PoE, ${def.poe.watts} W (802.3${def.poe.standard})` : null,
    def.wifi ? `Wi-Fi ${def.wifi.bands.join(' and ')} GHz, up to ${def.wifi.maxClients ?? 25} clients` : null,
    c.has('unmanaged') ? 'No settings' : null,
    c.has('l3') && def.kind === 'switch' ? 'Layer 3 routing' : null,
    c.has('l2') && def.kind === 'switch' && !c.has('l3') ? 'Managed: VLANs, spanning tree' : null,
    c.has('rules') && def.kind !== 'switch' ? 'Access rules' : null,
    c.has('vpn') ? 'Site-to-site VPN' : null,
    def.throughputMbps ? `Forwards ${speed(def.throughputMbps)}` : null,
    def.upsWatts ? `Carries ${def.upsWatts} W` : null,
    `Mounts: ${def.mounts.map((m) => WHERE[m]).join(', ')}${def.u ? ` (${def.u}U)` : ''}`,
  ].filter(Boolean);
}

export function shopPanel(ctx, params = {}) {
  const { game, actions } = ctx;
  let mountKind = params.mountKind ?? null;
  const all = shopItems().map((i) => ({ ...i, cat: i.type === 'device' ? i.def.category : i.type }));
  const fits = (i) => !mountKind || (i.type === 'device' && i.def.mounts.includes(mountKind));
  const cats = () => CATS.filter(([id]) => all.some((i) => i.cat === id && fits(i)));
  let cat = params.category ?? ctx.memory.shopCat ?? 'gateway';
  const qty = {};

  function item(i) {
    const { id, def, type } = i;
    const st = game.siteState();
    const have = st?.inventory[id] ?? 0;
    const back = st ? actions.sellable(id) : 0;
    const n = qty[id] ?? 1;
    const site = game.site();
    const funds = site && st ? Math.max(0, site.budget - (st.spent - st.fromCash)) + game.store.get().career.cash : 0;
    const unit = type === 'cable' && def.unit === 'm' ? ' m' : '';
    const canBuy = !!site && !site.hub && !st.submitted;
    return h('li.item', { key: id },
      h('div.item-pic', null, type === 'device' ? (frontPanel({ modelId: id, scale: 1.2 }) ?? h('span.pic-word', null, def.kind === 'ups' ? 'UPS' : 'Kit'))
        : type === 'cable' ? h('span.reel', { style: { 'border-color': def.color } }) : h('span.pic-word', null, def.media[0].toUpperCase())),
      h('div.item-main', null, h('h4', null, def.name), h('p', null, def.blurb), h('ul.specs', null, specs(i).map((s) => h('li', null, s))),
        def.objectives?.length ? h('div.obj-tags', null, def.objectives.map((o) => h('button', { type: 'button', class: 'tag', title: OBJECTIVES[o]?.title, 'aria-label': `Codex, objective ${o}`, onclick: () => ctx.go('codex', { entryId: o }) }, o))) : null),
      h('div.item-buy', null, h('b.price', null, money(def.price), def.unit ? h('small', null, def.unit === 'm' ? ` / ${def.pack} m` : ' each') : null),
        h('span', { class: have ? 'have' : 'have none' }, have ? `${have}${unit} in the van` : 'None in the van'),
        h('div.row.tight', null,
          h('label.qty', null, h('span.sr', null, `How many ${def.name}`), h('input', { type: 'number', min: 1, max: 99, value: n, disabled: !canBuy, oninput: (e) => { qty[id] = Math.min(99, Math.max(1, Math.floor(Number(e.target.value)) || 1)); }, onblur: () => ctx.render() })),
          btn('Buy', () => { actions.buy(id, qty[id] ?? 1); qty[id] = 1; ctx.render(); }, { primary: true, small: true, action: `buy:${id}`, disabled: !canBuy, title: funds < def.price * n ? 'More than you can afford' : undefined, label: `Buy ${def.name}` })),
        back ? btn(`Return ${type === 'cable' && def.unit === 'm' ? 'a reel' : 'one'}`, () => actions.sell(id, 1), { small: true, quiet: true, action: `sell:${id}` }) : null));
  }

  return {
    title: 'Trade supplier', size: 'wide tall', where: () => ({ mountKind, category: cat }),
    headExtra: () => {
      const site = game.site(); const st = game.siteState();
      if (!site || site.hub || !st) return null;
      return h('span', null, `Budget left ${money(Math.max(0, site.budget - (st.spent - st.fromCash)))}. Your cash ${money(game.store.get().career.cash)}`);
    },
    view() {
      const list = cats();
      if (!list.some(([id]) => id === cat)) cat = list[0]?.[0];
      ctx.memory.shopCat = cat;
      const site = game.site();
      return [
        h('div.sheet-tabs', null, tabBar(list.map(([id, label]) => ({ id, label })), cat, (id) => { cat = id; ctx.page(); ctx.render(); }, 'Kinds of kit')),
        h('div.sheet-body', { key: `cat-${cat}` },
          !site || site.hub ? h('p.notice', null, status('info', 'You can look, but orders need a job.'), ' Kit is delivered to the site you are working on.') : null,
          mountKind ? h('p.notice', null, `Showing only kit that fits ${MOUNT[mountKind] ?? mountKind}. `, btn('Show everything', () => { mountKind = null; ctx.render(); }, { small: true })) : null,
          h('ul.items', null, all.filter((i) => i.cat === cat && fits(i)).map(item))),
        h('footer.sheet-foot', null, h('p.fine', null, 'Delivered to the van straight away. Unused kit and full reels are refunded in full.'), btn('Van stock', () => ctx.go('inventory'), { action: 'inventory' })),
      ];
    },
  };
}
