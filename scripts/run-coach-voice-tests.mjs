import {build} from 'esbuild';
const output=await build({entryPoints:['tests/coach-live-voice.spec.ts'],bundle:true,platform:'node',target:'node22',format:'esm',write:false});
await import('data:text/javascript;base64,'+Buffer.from(output.outputFiles[0].text).toString('base64'));
const lessons=await build({entryPoints:['tests/coach-guided-lesson.spec.ts'],bundle:true,platform:'node',target:'node22',format:'esm',write:false});
try{await import('data:text/javascript;base64,'+Buffer.from(lessons.outputFiles[0].text).toString('base64'));}catch(error){console.error('Guided lesson test failed:',error?.message||String(error));process.exitCode=1;}

const learnerTests=await build({entryPoints:['tests/coach-learner.spec.ts'],bundle:true,platform:'node',target:'node22',format:'esm',write:false});
await import('data:text/javascript;base64,'+Buffer.from(learnerTests.outputFiles[0].text).toString('base64'));

const presentationTests=await build({entryPoints:['tests/coach-presentation.spec.ts'],bundle:true,platform:'node',target:'node22',format:'esm',write:false});
await import('data:text/javascript;base64,'+Buffer.from(presentationTests.outputFiles[0].text).toString('base64'));

const tournamentTests=await build({entryPoints:['tests/coach-tournament-lab.spec.ts'],bundle:true,platform:'node',target:'node22',format:'esm',write:false});
try{await import('data:text/javascript;base64,'+Buffer.from(tournamentTests.outputFiles[0].text).toString('base64'));}catch(error){console.error('Tournament Lab tests failed:',error?.message||String(error));process.exitCode=1;}
