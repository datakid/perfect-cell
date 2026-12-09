import { build as buildModel } from './model/build.js';
import { solve as solveModel } from './solve.js';
import { toJSON as encodeResult, fromJSON as decodeResult, ENGINE_VERSION } from './result.js';
import { EX } from '../data/examples.js';
import { SPEC } from '../data/spec.js';

export const build = buildModel;
export const solve = solveModel;
export const toJSON = encodeResult;
export const fromJSON = decodeResult;
export const version = ENGINE_VERSION;
export const examples = EX;
export const spec = SPEC;
