import assert from 'node:assert/strict';
import { mock } from 'node:test';
const A='6Ba7yenKXHuauCn451XN8UotWgKtZyvxPMFwcPZza2Kz', B='11111111111111111111111111111112';
let account=A, captured:string|null=null, selected:string|undefined;
const stopped=new Error('offline stop before planning or signing');
const wallet={get accounts(){return [{address:account}]},features:{'solana:signAndSendTransaction':{signAndSendTransaction:async (req:any)=>{selected=req.account.address;throw stopped;}}}};
mock.module(new URL('../src/create/facade.ts',import.meta.url).href,{namedExports:{typed:(e:unknown)=>{throw e;}}});
mock.module(new URL('../src/session/run.ts',import.meta.url).href,{namedExports:{startSession:async (host:any)=>{captured=host.wallet.address();throw stopped;}}});
const {Mimir}=await import('../src/mimir.js');
const {memorySessionStore}=await import('../src/session/store.js');
const {normaliseWallet}=await import('../src/wallet.js');
const m=new Mimir({wallet,rpc:'http://127.0.0.1:1',sessionStore:memorySessionStore()});
let failed=0;
const creation=m.createFeed({mint:'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',via:'session'}).catch(e=>{assert.equal(e,stopped)});
account=B;await creation;
try{assert.equal(captured,A,'owner selected after wrapper awaits must remain click owner A')}catch(e){failed++;console.log('FAIL W06 SDK wrapper late owner:',(e as Error).message)}
account=A;const signer=normaliseWallet(wallet);assert.equal(signer.address(),A);account=B;
await signer.legacy!(new Uint8Array()).catch(e=>{assert.equal(e.cause,stopped)});
try{assert.equal(selected,A,'legacy signer must not select live account B after owner A was captured')}catch(e){failed++;console.log('FAIL W06 legacy adapter live account:',(e as Error).message)}
assert.equal(failed,0,`${failed} owner binding checks failed`);
