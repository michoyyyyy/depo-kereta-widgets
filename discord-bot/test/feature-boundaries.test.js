"use strict";
const test=require("node:test");const assert=require("node:assert/strict");const fs=require("node:fs");const path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"../src/commands.js"),"utf8");
test("new bot features expose expected slash command names",()=>{for(const n of ["depo","archive","intelligence","subscribe","unsubscribe","report","integrity","system","railway","outbox-retry"])assert.ok(source.includes("setName(\""+n+"\")"),"missing command "+n);});
test("Locotrack Intelligence includes active driver breakdown",()=>{assert.ok(source.includes("setName(\"drivers\")"));const handler=fs.readFileSync(path.join(__dirname,"../src/handlers.js"),"utf8");assert.match(handler,/Locotrack Driver Intelligence/);assert.match(handler,/driver_name/);});
test("no incident-management command was added",()=>{assert.ok(!source.includes("setName(\"incident\")"));});
test("event archive and community persistence use bounded JSON files",()=>{const a=fs.readFileSync(path.join(__dirname,"../src/services/archive.js"),"utf8");const c=fs.readFileSync(path.join(__dirname,"../src/services/community.js"),"utf8");assert.match(a,/slice\(-config\.archiveMaxEvents\)/);assert.match(c,/\.tmp/);});
const websiteHealthPath=path.join(__dirname,"../../website/api/health.js");
test("website health endpoint does not serialize secret values",{skip:!fs.existsSync(websiteHealthPath)?"Website source is not included in this Discord bot package.":false},()=>{const h=fs.readFileSync(websiteHealthPath,"utf8");assert.match(h,/checkDatabase/);assert.match(h,/web_push/);assert.match(h,/push_worker/);assert.doesNotMatch(h,/SUPABASE_SECRET_KEY\s*:\s*process\.env/);assert.doesNotMatch(h,/VAPID_PRIVATE_KEY\s*:\s*process\.env/);});
