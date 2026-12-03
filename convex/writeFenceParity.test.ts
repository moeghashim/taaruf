// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { expect, test } from 'vitest';
function files(dir:string):string[]{return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?e.name==='_generated'?[]:files(join(dir,e.name)):[join(dir,e.name)]);}
const rawNames = new Set(['mutation','internalMutation','mutationGeneric','internalMutationGeneric']);
function rawServer(value:string){return value.replace(/\.[cm]?[jt]s$/, '').endsWith('_generated/server') || value==='convex/server';}
function violationsFor(code:string,name:string){
 const violations:string[]=[];
 const allowed:Record<string,Record<string,string>>={'guardedServer.ts':{mutation:'rawMutation',internalMutation:'rawInternalMutation'},'permanentDeletion.ts':{mutation:'controllerMutation'},'deletionExecutor.ts':{internalMutation:'internalMutation'}};
 const source=ts.createSourceFile(name,code,ts.ScriptTarget.Latest,true);
 function visit(node:ts.Node){
  if(ts.isImportDeclaration(node)&&ts.isStringLiteral(node.moduleSpecifier)&&rawServer(node.moduleSpecifier.text)&&!node.importClause?.isTypeOnly){
   const bindings=node.importClause?.namedBindings;
   if(node.importClause?.name || bindings&&ts.isNamespaceImport(bindings))violations.push('namespace/default raw server');
   if(bindings&&ts.isNamedImports(bindings))for(const item of bindings.elements){const imported=(item.propertyName??item.name).text;if(!item.isTypeOnly&&rawNames.has(imported)&&allowed[name]?.[imported]!==item.name.text)violations.push(imported+' as '+item.name.text);}
  }
  if(ts.isExportDeclaration(node)&&node.moduleSpecifier&&ts.isStringLiteral(node.moduleSpecifier)&&rawServer(node.moduleSpecifier.text)&&!node.isTypeOnly){
   if(!node.exportClause||!ts.isNamedExports(node.exportClause))violations.push('raw server re-export');
   else for(const item of node.exportClause.elements)if(rawNames.has((item.propertyName??item.name).text))violations.push('raw mutation re-export');
  }
  if(ts.isCallExpression(node)&&(node.expression.kind===ts.SyntaxKind.ImportKeyword||ts.isIdentifier(node.expression)&&node.expression.text==='require')){
   const arg=node.arguments[0];if(!arg||!ts.isStringLiteral(arg)||rawServer(arg.text))violations.push('dynamic/raw server import');
  }
  ts.forEachChild(node,visit);
 }
 visit(source);return violations;
}
test('all runtime mutation imports use wrapper; narrow raw aliases only',()=>{
 const violations=files('convex').filter(p=>/\.[cm]?[jt]s$/.test(p)&&!p.endsWith('.test.ts')).flatMap(path=>violationsFor(readFileSync(path,'utf8'),relative('convex',path)).map(v=>path+': '+v));
 expect(violations).toEqual([]);
});
test('parity rejects nested dynamic, require, extensions, namespace, re-export and unauthorized controller imports',()=>{
 for(const code of ['import {mutation as bypass} from "./_generated/server.js";','import * as bypass from "./_generated/server";','export {mutation} from "./_generated/server";','export * from "./_generated/server";','async function f(){return import("./_generated/server");}','const bypass=require("convex/server");','async function f(p){return import(p);}']) expect(violationsFor(code,'newWriter.ts')).not.toEqual([]);
 expect(violationsFor('import {mutation} from "./_generated/server";','permanentDeletion.ts')).not.toEqual([]);
 expect(violationsFor('import {mutation as controllerMutation} from "./_generated/server";','permanentDeletion.ts')).toEqual([]);
});
test('every current direct provider sender has a durable reservation boundary',()=>{
 const paths=[...files('convex'),...files('src'),...files('scripts'),...files('ops')].filter(p=>(p.endsWith('.ts')||p.endsWith('.mjs')||p.endsWith('.js'))&&!p.endsWith('.test.ts'));
 const senders=paths.filter(p=>/api[.]resend[.]com|resend[.]emails[.]send|stripe[.]checkout[.]sessions[.]create/.test(readFileSync(p,'utf8')));
 expect(senders.length).toBe(9);
 expect(readFileSync('src/lib/email.ts','utf8').match(/[.]emails[.]send/g)).toHaveLength(1);
 for(const p of senders)expect(readFileSync(p,'utf8'),p).toMatch(/reserveProviderSend|providerSendFence[.:]reserveInternal|providerSendFence[.:]reserveExternal/);
});
