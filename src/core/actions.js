import {
  canPlace, checkConnect, defaultConfig, getCable, getItem, getModel, getModule, getPort, normalizeConfig, validateConfig,
} from '../sim/index.js';
import { getSite } from '../content/index.js';
import { clone, createSiteState, deepMerge, linkAt, newCareer, newHand } from './state.js';

const ok = (extra = {}) => ({ ok: true, ...extra });

export function createActions(game) {
  const { bus, store } = game;
  const S = () => store.get();
  const st = () => game.siteState();

  const fail = (reason, message, extra = {}) => {
    bus.emit('toast', { text: message, tone: 'bad' });
    bus.emit('sfx', { name: 'error' });
    return { ok: false, reason, message, ...extra };
  };
  const toast = (text, tone = 'ok') => bus.emit('toast', { text, tone });
  const sfx = (name) => bus.emit('sfx', { name });

  /** Returns a failure when the current site cannot be worked on. */
  const blocked = () => {
    if (!st()) return fail('no-site', 'There is no job open.');
    if (st().submitted) return fail('submitted', 'This job is signed off. Take the van to the next one.');
    return null;
  };
  const changed = (reason, ids = {}) => {
    st().rev += 1;
    store.touch();
    bus.emit('site:changed', { reason, ...ids });
  };
  const stock = (id) => st()?.inventory[id] ?? 0;
  const addStock = (id, n) => {
    const inv = st().inventory;
    inv[id] = (inv[id] ?? 0) + n;
    if (inv[id] <= 0) delete inv[id];
    if (!inv[id] && S().hand.item === id) S().hand.item = null;
  };
  const itemName = (id) => getItem(id).def.name;
  const dev = (id) => st()?.devices[id] ?? null;
  const packSize = (id) => { const { type, def } = getItem(id); return type === 'cable' ? def.pack : 1; };
  const cableUse = (cable, lengthM) => (cable.unit === 'm' ? lengthM : 1);
  const handChanged = () => { store.touch(); bus.emit('hand:changed', {}); };
  const setPending = (p) => {
    S().hand.pending = p;
    store.touch();
    bus.emit('cable:pending', p ?? { dev: null });
  };

  const isUnlocked = (siteId) => {
    const site = getSite(siteId);
    return !!site && (site.hub || !site.unlockAfter || !!S().career.completed[site.unlockAfter]);
  };

  const enter = (siteId) => {
    const s = S();
    const site = getSite(siteId);
    if (s.siteId && s.sites[s.siteId]?.submitted) delete s.sites[s.siteId];
    if (!s.sites[siteId] || s.sites[siteId].submitted) s.sites[siteId] = createSiteState(site);
    s.siteId = siteId;
    s.hand = newHand();
    s.mode = site.hub ? 'hub' : 'site';
    if (s.ui.panel) A.closePanel();
    bus.emit('state:mode', { mode: s.mode });
    bus.emit('travel:start', { siteId });
    sfx('travel');
    store.touch();
    bus.emit('site:enter', { siteId });
    return ok();
  };

  /** Refund goes back to the player's own cash before the client's budget. */
  const refund = (amount) => {
    const site = st();
    const toCash = Math.min(site.fromCash, amount);
    site.fromCash -= toCash;
    site.spent -= amount;
    S().career.cash += toCash;
    if (toCash) bus.emit('career:changed', {});
  };
  const sellable = (id) => Math.min(Math.floor(stock(id) / packSize(id)), st()?.bought[id] ?? 0);
  const doSell = (id, packs) => {
    const { def } = getItem(id);
    addStock(id, -packs * packSize(id));
    st().bought[id] -= packs;
    refund(def.price * packs);
    store.touch();
    bus.emit('inventory:changed', { itemId: id });
  };

  const applyConfig = (d, next) => {
    let config;
    let errors;
    try {
      config = normalizeConfig(d.model, next);
      errors = validateConfig(d.model, config);
    } catch (err) { errors = [{ path: '', message: String(err.message ?? err) }]; }
    if (errors.length) return fail('invalid-config', errors[0].message, { errors });
    d.config = config;
    changed('config', { deviceId: d.id });
    bus.emit('config:changed', { deviceId: d.id });
    return ok();
  };
  const editable = (id) => {
    const b = blocked();
    if (b) return b;
    const d = dev(id);
    if (!d) return fail('no-device', 'That device is not here any more.');
    if (d.locked) return fail('locked', `${d.name} belongs to the provider. You cannot change its settings.`);
    return null;
  };

  const returnCable = (link) => {
    if (link.fault) return;
    const cable = getCable(link.cable);
    addStock(link.cable, cableUse(cable, link.lengthM));
  };
  const dropLink = (link) => {
    delete st().links[link.id];
    returnCable(link);
  };

  const A = {
    isUnlocked,
    sellable,

    newGame() {
      const s = S();
      s.career = newCareer();
      s.sites = {};
      s.siteId = null;
      bus.emit('career:changed', {});
      return enter('hub');
    },
    continueGame() {
      const s = S();
      return enter(s.siteId && s.sites[s.siteId] ? s.siteId : 'hub');
    },
    travel(siteId, { force = false } = {}) {
      if (!getSite(siteId)) return fail('unknown-site', 'That job is not on the board.');
      if (!force && !isUnlocked(siteId)) return fail('locked', 'Finish the job before it first.');
      return enter(siteId);
    },

    buy(itemId, packs = 1) {
      const b = blocked();
      if (b) return b;
      const { type, def } = getItem(itemId);
      if (def.price == null) return fail('not-sold', `${def.name} is not something the supplier sells.`);
      if (!Number.isInteger(packs) || packs < 1) return fail('bad-quantity', 'Choose how many to buy.');
      const site = game.site();
      if (site.hub) return fail('no-site', 'Pick a job first. Kit is delivered to the site.');
      const cost = def.price * packs;
      const budgetLeft = Math.max(0, site.budget - (st().spent - st().fromCash));
      const own = Math.max(0, cost - budgetLeft);
      if (own > S().career.cash) {
        return fail('no-funds', `${def.name} costs $${cost}. You have $${budgetLeft} of budget and $${S().career.cash} of your own.`);
      }
      st().spent += cost;
      st().fromCash += own;
      S().career.cash -= own;
      st().bought[itemId] = (st().bought[itemId] ?? 0) + packs;
      addStock(itemId, packs * (type === 'cable' ? def.pack : 1));
      store.touch();
      bus.emit('inventory:changed', { itemId });
      if (own) { bus.emit('career:changed', {}); toast(`Over budget. $${own} came out of your own cash.`, 'warn'); }
      sfx('cash');
      return ok({ cost, own });
    },
    sell(itemId, packs = 1) {
      const b = blocked();
      if (b) return b;
      if (!Number.isInteger(packs) || packs < 1 || sellable(itemId) < packs) {
        return fail('no-stock', `No whole unused packs of ${itemName(itemId)} to return.`);
      }
      doSell(itemId, packs);
      sfx('cash');
      return ok();
    },
    sellAllUnused() {
      const b = blocked();
      if (b) return b;
      let count = 0;
      for (const id of Object.keys(st().inventory)) {
        const n = sellable(id);
        if (n > 0) { doSell(id, n); count += n; }
      }
      if (count) sfx('cash');
      return ok({ count });
    },

    selectTool(tool) {
      const h = S().hand;
      if (h.pending && tool !== 'cable') setPending(null);
      h.tool = tool;
      if (tool !== 'hands') h.item = null;
      handChanged();
      return ok();
    },
    selectCable(cableId) {
      getCable(cableId);
      S().hand.cable = cableId;
      S().hand.tool = 'cable';
      S().hand.item = null;
      handChanged();
      return ok();
    },
    holdItem(itemId) {
      if (itemId && !stock(itemId)) return fail('no-stock', `You have no ${itemName(itemId)} in the van.`);
      if (itemId && getItem(itemId).type === 'cable') return A.selectCable(itemId);
      if (S().hand.pending) setPending(null);
      S().hand.tool = 'hands';
      S().hand.item = itemId ?? null;
      handChanged();
      return ok();
    },

    place(modelId, mountId, slot = null, id = null) {
      const b = blocked();
      if (b) return b;
      const def = getModel(modelId);
      if (!stock(modelId)) return fail('no-stock', `You have no ${def.name} in the van.`);
      const c = canPlace(game.site(), st(), modelId, mountId, slot);
      if (!c.ok) return fail(c.reason, c.message);
      let n = 1;
      while (st().devices[`${modelId}-${n}`]) n += 1;
      const deviceId = id ?? `${modelId}-${n}`;
      if (st().devices[deviceId]) return fail('occupied', 'A device with that name is already here.');
      const taken = new Set(Object.values(st().devices).map((d) => d.name));
      let name = def.name;
      for (let k = 2; taken.has(name); k += 1) name = `${def.name} ${k}`;
      st().devices[deviceId] = {
        id: deviceId, model: modelId, mount: mountId, slot: c.slot ?? null, name,
        tags: [], fixed: false, locked: false, removable: true, config: defaultConfig(modelId, deviceId), modules: {},
      };
      addStock(modelId, -1);
      changed('place', { deviceId });
      bus.emit('device:placed', { deviceId, model: modelId, mount: mountId });
      bus.emit('inventory:changed', { itemId: modelId });
      handChanged();
      sfx('place');
      return ok({ deviceId });
    },
    pickUp(deviceId) {
      const b = blocked();
      if (b) return b;
      const d = dev(deviceId);
      if (!d) return fail('no-device', 'That device is not here any more.');
      if (d.fixed && !d.removable) return fail('fixed', `${d.name} belongs to the client and stays where it is.`);
      const links = Object.values(st().links).filter((l) => l.a.dev === deviceId || l.b.dev === deviceId);
      if (links.some((l) => !l.removable)) return fail('fixed', `${d.name} is wired into the wall.`);
      if (S().hand.pending?.dev === deviceId) setPending(null);
      links.forEach(dropLink);
      Object.values(d.modules).forEach((m) => addStock(m, 1));
      delete st().devices[deviceId];
      addStock(d.model, 1);
      changed('pickup', { deviceId });
      links.forEach((l) => bus.emit('link:removed', { linkId: l.id }));
      bus.emit('device:removed', { deviceId });
      bus.emit('inventory:changed', { itemId: d.model });
      sfx('pickup');
      return ok();
    },

    insertModule(deviceId, portId, moduleId) {
      const b = blocked();
      if (b) return b;
      const d = dev(deviceId);
      const port = d && getPort(d.model, portId);
      if (!port) return fail('no-device', 'That port is not here any more.');
      const mod = getModule(moduleId);
      if (!stock(moduleId)) return fail('no-stock', `You have no ${mod.name} in the van.`);
      if (!mod.media.includes(port.media)) {
        return fail('wrong-cage', `${mod.name} fits ${mod.media.join(' or ').toUpperCase()} cages. ${port.label} is ${port.media.toUpperCase()}.`);
      }
      if (d.modules[portId] || linkAt(st(), deviceId, portId)) return fail('occupied', `${port.label} already has something in it.`);
      d.modules[portId] = moduleId;
      addStock(moduleId, -1);
      changed('module', { deviceId });
      bus.emit('module:changed', { deviceId, portId, moduleId });
      bus.emit('inventory:changed', { itemId: moduleId });
      handChanged();
      sfx('plug');
      return ok();
    },
    removeModule(deviceId, portId) {
      const b = blocked();
      if (b) return b;
      const d = dev(deviceId);
      const moduleId = d?.modules[portId];
      if (!moduleId) return fail('no-module', 'There is no module in that port.');
      if (d.locked) return fail('locked', `${d.name} belongs to the provider.`);
      if (linkAt(st(), deviceId, portId)) return fail('in-use', 'Unplug the cable before you pull the module.');
      delete d.modules[portId];
      addStock(moduleId, 1);
      changed('module', { deviceId });
      bus.emit('module:changed', { deviceId, portId, moduleId: null });
      bus.emit('inventory:changed', { itemId: moduleId });
      sfx('unplug');
      return ok();
    },

    connect(a, b, cableId) {
      const no = blocked();
      if (no) return no;
      const c = checkConnect(game.site(), st(), a, b, cableId);
      if (!c.ok) return fail(c.reason, c.message);
      const cable = getCable(cableId);
      const need = cableUse(cable, c.lengthM);
      if (stock(cableId) < need) {
        return fail('no-stock', cable.unit === 'm'
          ? `That run needs ${need} m of ${cable.name}. You have ${stock(cableId)} m.`
          : `You have no ${cable.name} in the van.`);
      }
      let n = 1;
      while (st().links[`l${n}`]) n += 1;
      const linkId = `l${n}`;
      st().links[linkId] = {
        id: linkId, cable: cableId, a: { dev: a.dev, port: a.port }, b: { dev: b.dev, port: b.port },
        lengthM: c.lengthM, fault: null, fixed: false, removable: true,
      };
      addStock(cableId, -need);
      if (S().hand.pending) setPending(null);
      changed('connect', { linkId });
      bus.emit('link:added', { linkId, cable: cableId, aDev: a.dev, aPort: a.port, bDev: b.dev, bPort: b.port });
      bus.emit('inventory:changed', { itemId: cableId });
      sfx('plug');
      return ok({ linkId, lengthM: c.lengthM });
    },
    disconnect(linkId) {
      const b = blocked();
      if (b) return b;
      const l = st().links[linkId];
      if (!l) return fail('no-link', 'That cable is already gone.');
      if (!l.removable) return fail('fixed', 'That cable runs inside the wall. Use the port at either end.');
      dropLink(l);
      changed('disconnect', { linkId });
      bus.emit('link:removed', { linkId });
      bus.emit('inventory:changed', { itemId: l.cable });
      sfx('unplug');
      if (l.fault) toast('That cable was faulty, so it went in the bin.', 'info');
      return ok();
    },

    startCable(devId, port) {
      const b = blocked();
      if (b) return b;
      const h = S().hand;
      if (h.pending) {
        if (h.pending.dev === devId && h.pending.port === port) return A.cancelCable();
        return A.connect(h.pending, { dev: devId, port }, h.cable);
      }
      if (linkAt(st(), devId, port)) return fail('occupied', 'Something is already plugged in there.');
      const d = dev(devId);
      const def = d && getPort(d.model, port);
      if (!def) return fail('no-device', 'That port is not here any more.');
      const fits = game.portConnector(d, port);
      if (!fits) return fail('no-module', `${def.label} is an empty ${def.media.toUpperCase()} cage. Fit a transceiver module first.`);
      // Reach for a cable that fits and is in stock, so the player is not told off for holding the wrong drum.
      if (getCable(h.cable).connector !== fits || !stock(h.cable)) {
        const alt = Object.keys(st().inventory).find((id) => getItem(id).type === 'cable' && getItem(id).def.connector === fits);
        if (!alt) return fail('no-stock', 'You have no cable in the van that fits this port. Press B to order some.');
        h.cable = alt;
      }
      h.tool = 'cable';
      h.item = null;
      handChanged();
      setPending({ dev: devId, port });
      sfx('plug');
      return ok();
    },
    cancelCable() {
      if (S().hand.pending) { setPending(null); sfx('unplug'); }
      return ok();
    },

    replaceConfig(deviceId, config) {
      return editable(deviceId) ?? applyConfig(dev(deviceId), clone(config));
    },
    patchConfig(deviceId, partial) {
      return editable(deviceId) ?? applyConfig(dev(deviceId), deepMerge(dev(deviceId).config, partial));
    },
    renameDevice(deviceId, name) {
      const no = editable(deviceId);
      if (no) return no;
      const clean = String(name).trim().slice(0, 40);
      if (!clean) return fail('bad-name', 'Give the device a name.');
      dev(deviceId).name = clean;
      dev(deviceId).config.hostname = clean.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || deviceId;
      changed('config', { deviceId });
      bus.emit('config:changed', { deviceId });
      return ok();
    },

    answer(reqId, value) {
      const b = blocked();
      if (b) return b;
      const req = game.site().requirements.find((r) => r.id === reqId && r.type === 'diagnosis');
      if (!req) return fail('unknown-question', 'That question is not part of this job.');
      const prev = st().answers[reqId];
      if (prev?.value === value) return ok({ correct: value === req.params.answer });
      st().answers[reqId] = { value, attempts: (prev?.attempts ?? 0) + 1 };
      changed('answer');
      const correct = value === req.params.answer;
      sfx(correct ? 'pass' : 'error');
      return ok({ correct });
    },

    submitSite() {
      const b = blocked();
      if (b) return b;
      const site = game.site();
      if (site.hub) return fail('no-site', 'There is nothing to hand over here.');
      if (!game.report().passed) {
        const report = game.report();
        sfx('fail');
        toast(`Not ready yet: ${report.requiredPassed} of ${report.requiredTotal} requirements met.`, 'warn');
        return ok({ report, payout: 0 });
      }
      A.sellAllUnused();
      const report = game.report();
      const c = S().career;
      const prev = c.completed[site.id];
      const payout = Math.max(0, Math.round(report.payout) - (prev?.payout ?? 0));
      const better = !prev || report.stars > prev.stars || (report.stars === prev.stars && report.score >= prev.score);
      c.completed[site.id] = {
        ...(better ? { stars: report.stars, score: report.score, spent: report.spent, timeSec: Math.round(st().elapsed) } : prev),
        payout: (prev?.payout ?? 0) + payout,
      };
      c.cash += payout;
      st().submitted = true;
      store.touch();
      bus.emit('career:changed', {});
      sfx('pass');
      bus.emit('site:complete', { siteId: site.id, report, payout });
      return ok({ report, payout });
    },
    resetSite() {
      const s = S();
      const old = st();
      if (!old) return fail('no-site', 'There is no job open.');
      if (!old.submitted) s.career.cash += old.fromCash;
      const next = createSiteState(game.site());
      next.rev = old.rev + 1;
      s.sites[s.siteId] = next;
      s.hand = newHand();
      store.touch();
      bus.emit('career:changed', {});
      bus.emit('site:changed', { reason: 'reset' });
      bus.emit('site:enter', { siteId: s.siteId });
      return ok();
    },

    recordQuiz(questionId, correct) {
      const c = S().career;
      const q = (c.quiz[questionId] ??= { seen: 0, correct: 0 });
      const site = game.site();
      const pays = correct && !q.correct && !!c.completed[site?.id] && site.quizIds?.includes(questionId);
      q.seen += 1;
      if (correct) q.correct += 1;
      if (pays) c.cash += 25;
      store.touch();
      bus.emit('career:changed', {});
      return ok({ paid: pays ? 25 : 0 });
    },
    readCodex(entryId) {
      const c = S().career;
      if (!c.codexRead[entryId]) {
        c.codexRead[entryId] = true;
        store.touch();
        bus.emit('career:changed', {});
      }
      return ok();
    },
    setSetting(key, value) {
      if (!(key in S().settings)) return fail('unknown-setting', 'Unknown setting.');
      S().settings[key] = value;
      store.touch();
      bus.emit('settings:changed', { key });
      return ok();
    },

    openPanel(panel, params = {}) {
      S().ui = { panel, params };
      store.touch();
      bus.emit('ui:open', { panel, params });
      return ok();
    },
    closePanel() {
      const { panel } = S().ui;
      if (!panel) return ok();
      S().ui = { panel: null, params: {} };
      store.touch();
      bus.emit('ui:close', { panel });
      return ok();
    },

    setTutorialStep(n) {
      if (!st()) return ok();
      st().tutorialStep = n;
      store.touch();
      bus.emit('tutorial:target', { target: game.site().tutorial?.[n]?.target ?? null });
      return ok();
    },
    readBrief() {
      if (st() && !st().briefRead) { st().briefRead = true; store.touch(); }
      return ok();
    },
  };
  return A;
}
