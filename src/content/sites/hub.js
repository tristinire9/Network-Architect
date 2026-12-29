import { E, N, S, W, door, lamp, person, prop, shell, sign, wall, win } from '../kit.js';

export const hub = {
  id: 'hub', order: 0, hub: true, name: 'The Workshop', client: 'Your firm',
  contact: person('Bev Marlow', 3.2, 3.2, S, { shirt: '#1F5A4C', trousers: '#3A4144', skin: '#C98F6B', hair: '#5A4636', hat: '#F4C21B' }),
  tagline: 'One van, one toolbox and a board full of jobs.', difficulty: 1, unlockAfter: null,
  budget: 0, targetSpend: 0, fee: 0,
  brief: {
    intro: 'Morning. I take the calls, you do the clever part. Every job on the board is a real building with a real problem.',
    needs: [
      'Pick a job sheet from the board, or walk up to the van.',
      'On site, talk to the client first. Then walk round before you buy anything.',
    ],
    constraints: [
      'Each job has a budget. Go over it and the rest comes out of your own pocket.',
      'Anything you do not use goes back to the supplier for a full refund.',
    ],
    notes: [
      'There is more than one right answer. If the network does what the client needs, it passes.',
      'Press K for the codex if a term is new to you. The jobs follow the CompTIA Network+ N10-009 objectives.',
    ],
  },
  addressPlan: [], objectives: [],
  layout: {
    sky: '#BFD8D6', ground: 'asphalt', sun: { color: '#FFF1D0', intensity: 1.6, dir: [0.5, 1, 0.65] }, ambient: 0.75, fog: null,
    bounds: { min: [-3, -1], max: [13, 15] },
    spawn: { pos: [5, 6.6], yaw: 0 },
    van: { pos: [5, 11.8], yaw: E },
    trayY: 2.9,
    zones: [{ id: 'main', name: 'Workshop', rect: [0, 0, 10, 8], duct: null }],
    zoneRuns: [],
    floors: [{ rect: [0, 0, 10, 8], mat: 'concrete' }, { rect: [-3, 8, 13, 15], mat: 'asphalt' }, { rect: [-3, -1, 0, 8], mat: 'grass' }, { rect: [10, -1, 13, 8], mat: 'grass' }],
    ceilings: [{ rect: [0, 0, 10, 8], y: 3.2 }],
    walls: [
      ...shell(0, 0, 10, 8, 'brick', { s: [{ at: 5, w: 5, h: 2.8, sill: 0, type: 'gap' }], w: [win(4)], e: [win(5.6)] }, 3.2),
      wall(7.2, 0, 7.2, 3, 'drywall', [door(1.9)], 3.2), wall(7.2, 3, 10, 3, 'drywall', [], 3.2),
    ],
    props: [
      prop('job-board', 5, 0.25, S), prop('workbench', 0.65, 3.2, E), prop('tool-chest', 0.45, 5.4, E),
      prop('shelf-low', 1.2, 0.4, S), prop('box-stack', 2.4, 0.6, S), prop('box-stack', 9.3, 6.9, W), prop('crate', 9.2, 5.7, W),
      prop('stool', 1.5, 2.6, E), prop('desk', 9.5, 1.4, W), prop('monitor', 9.6, 1.4, W, { y: 0.74 }), prop('filing', 7.65, 0.5, S),
      prop('plant', 7, 3.6, S), prop('rug', 5, 2.4, S), prop('lamp', 9.6, 2.6, W), prop('whiteboard', 0.12, 5.6, E, { y: 1.8 }),
      prop('tree', -2, 2, S), prop('bush', -1.4, 6.2, S), prop('bush', 11.4, 2.4, S), prop('tree', 12, 6, S),
      prop('fence', 11.4, -0.4, S), prop('street-lamp', 11.8, 10, S), prop('bollard', 1.6, 9, N), prop('bollard', 8.4, 9, N),
    ],
    lights: [lamp(2.5, 2.9, 3.5, '#FFE2B0', 1, 8), lamp(6, 2.9, 4, '#FFE2B0', 1, 8), lamp(8.6, 2.8, 1.5, '#FFE2B0', 0.8, 5)],
    mounts: [], rf: [],
    labels: [sign('Jobs', 5, 2.5, 0.1, S, 0.3), sign('Office', 7.1, 2.4, 1.9, W, 0.2)],
  },
  devices: [], links: [], publicDns: {}, requirements: [], hints: [], quizIds: [],
  debrief: { summary: '', realWorld: [] },
};
