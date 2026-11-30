import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
export async function testDatabase(){
 const db=new PGlite();const f=JSON.parse(readFileSync(new URL('./cedar-schema-fixture.json',import.meta.url)));
 await db.exec('create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role;');
 for(const t of f.tables){const columns=t.columns.map(c=>'"'+c.name+'" '+c.type+(c.default?' default '+c.default:'')+(c.notnull?' not null':''));await db.exec('create table public."'+t.name+'"('+[...columns,...(t.constraints||[])].join(',')+')');}
 for(const fn of f.functions)await db.exec(fn);
 for(const [name,rows] of [['coach_models',f.models],['coach_plans',f.plans],['coach_global_ai_budget',f.global]])for(const row of rows){await db.query('insert into '+name+' select * from jsonb_populate_record(null::'+name+',$1::jsonb)',[JSON.stringify(row)]);}
 await db.exec(readFileSync(new URL('../supabase/migrations/20261129235827_cedar_coach_cost_voice_controls.sql',import.meta.url),'utf8'));
 return db;
}
