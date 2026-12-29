import { hub } from './sites/hub.js';
import { home } from './sites/home.js';
import { cafe } from './sites/cafe.js';
import { office } from './sites/office.js';
import { school } from './sites/school.js';
import { warehouse } from './sites/warehouse.js';
import { library } from './sites/library.js';
import { clinic } from './sites/clinic.js';
import { branches } from './sites/branches.js';
import { datacentre } from './sites/datacentre.js';
import { homeSolution } from './solutions/home.js';
import { cafeSolution } from './solutions/cafe.js';
import { officeSolution } from './solutions/office.js';
import { schoolSolution } from './solutions/school.js';
import { warehouseSolution } from './solutions/warehouse.js';
import { librarySolution } from './solutions/library.js';
import { clinicSolution } from './solutions/clinic.js';
import { branchesSolution } from './solutions/branches.js';
import { datacentreSolution } from './solutions/datacentre.js';

export { CODEX, OBJECTIVES } from './codex.js';
export { QUIZ } from './quiz.js';
export { TIPS } from './tips.js';

export const SITES = [hub, home, cafe, office, school, warehouse, library, clinic, branches, datacentre];
export const SOLUTIONS = Object.fromEntries([homeSolution, cafeSolution, officeSolution, schoolSolution, warehouseSolution, librarySolution, clinicSolution, branchesSolution, datacentreSolution].map((s) => [s.siteId, s]));
export const getSite = (id) => SITES.find((s) => s.id === id) ?? null;
