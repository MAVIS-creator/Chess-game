import assert from "node:assert/strict";import {Chess} from "chess.js";import {openings,openingFen,exercises,mateChoices} from "../src/hub/trainingExercises";
for(const o of openings)assert.doesNotThrow(()=>new Chess(openingFen(o.moves)));
for(const e of exercises)assert.doesNotThrow(()=>new Chess(e.fen));
const choices=mateChoices(exercises[0].fen);assert.ok(choices.some(m=>m.mate));assert.ok(choices.some(m=>!m.mate));