import { attachSolver } from './worker-client.mjs';
import { solveSheet } from './solve-sheet.mjs';

attachSolver(self, solveSheet);
