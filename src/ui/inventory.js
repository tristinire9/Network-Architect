import { h } from './dom.js';
import { btn, empty, itemDef, money } from './widgets.js';
import { specs } from './shop.js';

const GROUPS = [['device', 'Devices'], ['cable', 'Cables'], ['module', 'Transceivers']];

export function inventoryPanel(ctx) {
  const { game, actions } = ctx;
  function row(id, n, found) {
    const { type, def } = found;
    const { hand } = game.store.get();
    const inHand = type === 'cable' ? hand.tool === 'cable' && hand.cable === id : hand.item === id;
    const back = actions.sellable(id);
    return h('li.stock', { key: id },
      type === 'cable' ? h('span.reel.small', { style: { 'border-color': def.color } }) : h('span.count', null, n),
      h('div', null, h('b', null, def.name), h('small', null, type === 'cable' && def.unit === 'm' ? `${n} m left. ${specs(found)[0]}` : `${n} in the van. ${specs(found).slice(0, 2).join(', ')}`)),
      h('div.row.tight', null,
        inHand ? btn('Put away', () => { if (type === 'cable') actions.selectTool('hands'); else actions.holdItem(null); }, { small: true, pressed: true, action: `stow:${id}` })
          : btn(type === 'cable' ? 'Use this cable' : 'Take in hand', () => { actions.holdItem(id); ctx.close(); }, { small: true, primary: true, action: `hold:${id}` }),
        btn(back ? `Return 1 (${money(def.price)})` : 'Return', () => actions.sell(id, 1), { small: true, disabled: !back, action: `sell:${id}`, title: back ? undefined : 'Only whole, unused packs can go back' })));
  }
  return {
    title: 'Van stock', size: 'medium',
    view() {
      const st = game.siteState();
      const items = Object.entries(st?.inventory ?? {}).filter(([, n]) => n > 0).map(([id, n]) => ({ id, n, found: itemDef(id) })).filter((i) => i.found);
      return [
        h('div.sheet-body', null,
          items.length ? GROUPS.map(([type, label]) => {
            const list = items.filter((i) => i.found.type === type);
            return list.length ? [h('h3', null, label), h('ul.stocks', null, list.map((i) => row(i.id, i.n, i.found)))] : null;
          }) : empty(game.site()?.hub ? 'The van is empty. Pick a job, then order kit for it.' : 'The van is empty. Order kit from the supplier.')),
        h('footer.sheet-foot', null, h('p.fine', null, 'Take a device in hand, then aim at a mount and press E.'),
          items.some((i) => actions.sellable(i.id)) ? btn('Return everything unused', () => actions.sellAllUnused(), { action: 'sell-all' }) : null,
          game.site()?.hub ? null : btn('Supplier', () => ctx.go('shop'), { action: 'shop', primary: !items.length })),
      ];
    },
  };
}
