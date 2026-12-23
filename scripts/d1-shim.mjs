import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
export function createDB(filename=":memory:"){
 const sqlite=new DatabaseSync(filename);sqlite.exec("PRAGMA foreign_keys=ON;");
 if(!sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='accounts'").get())sqlite.exec(readFileSync(new URL("../migrations/0001_exchange.sql",import.meta.url),"utf8"));
 if(!sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='identities'").get())sqlite.exec(readFileSync(new URL("../migrations/0002_identity.sql",import.meta.url),"utf8"));
 if(!sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='discoveries'").get())sqlite.exec(readFileSync(new URL("../migrations/0003_discoveries.sql",import.meta.url),"utf8"));
 if(!sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='owner_personal_reset_20261224'").get())sqlite.exec(readFileSync(new URL("../migrations/0004_reset_admin_personal_account.sql",import.meta.url),"utf8"));
 function prepare(sql,args=[]){return {sql,args,bind(...p){return prepare(sql,p)},async first(){return sqlite.prepare(sql).get(...args)||null},async all(){return {results:sqlite.prepare(sql).all(...args)}},async run(){return {success:true,meta:sqlite.prepare(sql).run(...args)}}}}
 return {sqlite,prepare,async batch(stmts){sqlite.exec("BEGIN IMMEDIATE");try{const result=[];for(const s of stmts)result.push({success:true,meta:sqlite.prepare(s.sql).run(...s.args)});sqlite.exec("COMMIT");return result}catch(e){sqlite.exec("ROLLBACK");throw e}}}
}
