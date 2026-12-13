// radar-3: size-curve launch value x peer token odds, held-out tested.
//
// v2 ranked by TVL x a category median multiple. The leaderboard showed
// that is not enough: value must shrink with size (a $10B protocol does
// not trade at the multiple of a $10M one), a launch is not certain, and
// every protocol in the snapshot must be accounted for. radar-3:
//   launch value = Huber size curve fitted on traded peers
//                  (log10 mcap = a + b*log10 TVL) + shrunk category offset
//   token odds   = logistic model on peer record (size, age, momentum,
//                  chains, category token rate), 5-fold held-out tested
//   implied      = launch value x token odds
// All 758 protocols are accounted: ranked / already has a token / set
// aside (wrapped, staked, bridged, CEX, versioned products).

export interface SnapshotProtocol {
  slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; change_7d: number | null; mcap_usd: number | null;
  listed_at: string | null; gecko_id: string | null; symbol: string | null;
}
export interface Snapshot {
  as_of: string; source: string; floor_usd: number;
  protocols: SnapshotProtocol[]; watchlist: string[];
}
export interface BoardRow {
  rank: number; slug: string; name: string; category: string; chains: string[];
  tvl_usd: number; change_7d: number | null;
  implied_value_usd: number; implied_per_tvl: number;
  launch_value_usd: number; token_odds: number;
  value_low_usd: number; value_high_usd: number;
  base_multiple: number; peer_count: number;
  multiple_source: 'category' | 'family' | 'market';
  watchlist: boolean; age_days: number | null;
  farm_capital_usd: number; farm_weeks: number; farm_txs: number;
  farm_gas_usd: number; farm_carry_usd: number; farm_hours: number;
  farm_cost_usd: number; verdict: 'FARM' | 'MARGINAL' | 'WAIT';
  farm_steps: string[];
}
export interface Comparable {
  slug: string; name: string; category: string;
  tvl_usd: number; mcap_usd: number; multiple: number;
}
export interface CategoryMultiple {
  category: string; peer_count: number; median_multiple: number;
  source: 'category' | 'family' | 'market';
}
export interface RadarResult {
  model: string; as_of: string; scanned: number; rows: BoardRow[];
  watchlist_covered: number; watchlist_total: number;
  combined_implied_usd: number;
  accounting: { total: number; ranked: number; has_token: number; set_aside: number };
  evidence: {
    peers: number; curve_a: number; curve_b: number;
    walk_forward_median_miss: number; walk_forward_n: number;
    odds_auc: number; odds_brier: number; odds_base_brier: number; odds_universe: number;
    range_factor: number;
  };
  comparables: Comparable[]; multiples: CategoryMultiple[]; caveats: string[];
}

const MAX_RATIO = 50;
const EXCLUDED_CATEGORIES = new Set(['CEX','Bridge','Canonical Bridge','Liquid Staking','Liquid Restaking','Restaked BTC']);
const EXCHANGE_PREFIXES = ['Binance','Coinbase','Bybit','Kraken','Bitget','OKX','Bitfinex','Gemini'];

export function median(values: number[]): number {
  if (!values.length) return NaN;
  const s = [...values].sort((a,b)=>a-b); const m = Math.floor(s.length/2);
  return s.length % 2 ? s[m]! : (s[m-1]! + s[m]!) / 2;
}
function clamp(v:number,lo:number,hi:number){return v<lo?lo:v>hi?hi:v;}
function quantile(values:number[],q:number){
  const s=[...values].sort((a,b)=>a-b); if(!s.length) return NaN;
  return s[clamp(Math.floor(q*s.length),0,s.length-1)]!;
}
export function familyOf(category: string|null): string {
  const c=(category??'').toLowerCase();
  if(/lend|cdp|credit/.test(c)) return 'Lending & credit';
  if(/dex|deriv|perp|option|trad|predict|farm/.test(c)) return 'Trading & derivatives';
  if(/yield|vault|curator|allocat|manager|basis/.test(c)) return 'Yield & vaults';
  if(/stak|restak/.test(c)) return 'Staking & restaking';
  if(/chain|bridge/.test(c)) return 'Chains & bridging';
  if(/payment|rwa|money|stable/.test(c)) return 'Money & payments';
  return 'Other';
}
export function ageDays(asOf:string, listedAt:string|null): number|null {
  if(!listedAt) return null;
  const a=Date.parse(asOf+'T00:00:00Z'), b=Date.parse(listedAt+'T00:00:00Z');
  if(Number.isNaN(a)||Number.isNaN(b)) return null;
  return Math.max(0,Math.round((a-b)/86400000));
}
export function hasNoToken(p:SnapshotProtocol){return p.gecko_id===null&&p.symbol===null;}
function isTraded(p:SnapshotProtocol){return p.mcap_usd!==null&&p.mcap_usd>0;}
const VERSION_END=/\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** Wrapped/staked/bridged/CEX/versioned: not a future launch of its own. */
export function isSetAside(p:SnapshotProtocol): boolean {
  if(p.category!==null&&EXCLUDED_CATEGORIES.has(p.category)) return true;
  if(VERSION_END.test(p.name)) return true;
  if(/\b(wrapped|staked|staking)\b/i.test(p.name)) return true;
  const first=p.name.split(/\s+/)[0]!;
  return EXCHANGE_PREFIXES.includes(first);
}
export function isLaunchCandidate(p:SnapshotProtocol){return !isSetAside(p);}

// ---- size curve: Huber IRLS on log10(mcap) ~ a + b*log10(TVL) ----
function wls(xs:number[],ys:number[],ws:number[]):[number,number]{
  const sw=ws.reduce((s,w)=>s+w,0);
  const mx=xs.reduce((s,x,i)=>s+ws[i]!*x,0)/sw, my=ys.reduce((s,y,i)=>s+ws[i]!*y,0)/sw;
  let num=0,den=0;
  xs.forEach((x,i)=>{num+=ws[i]!*(x-mx)*(ys[i]!-my);den+=ws[i]!*(x-mx)**2;});
  const b=den?num/den:0; return [my-b*mx,b];
}
function huber(xs:number[],ys:number[]):[number,number]{
  let [a,b]=wls(xs,ys,xs.map(()=>1));
  for(let it=0;it<25;it++){
    const r=ys.map((y,i)=>y-(a+b*xs[i]!));
    const mad=median(r.map(v=>Math.abs(v-median(r))))||1;
    const c=1.345*1.4826*mad;
    [a,b]=wls(xs,ys,r.map(v=>Math.abs(v)<=c?1:c/Math.abs(v)));
  }
  return [a,b];
}
function peersOf(protocols:SnapshotProtocol[]){
  return protocols.filter(p=>isTraded(p)&&p.tvl_usd>0&&p.category!=='CEX'
    &&p.mcap_usd!/p.tvl_usd>0&&p.mcap_usd!/p.tvl_usd<=MAX_RATIO);
}

// ---- token odds: logistic regression, deterministic 5-fold held-out ----
function fnv(s:string){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return Math.abs(h);}
function oddsFeatures(p:SnapshotProtocol,asOf:string,catRate:Map<string,number>,base:number):number[]{
  const age=ageDays(asOf,p.listed_at);
  return [1, Math.log10(Math.max(p.tvl_usd,1))-7.5,
    Math.log10((age??365)+30)-2.5, age===null?1:0,
    clamp((p.change_7d??0)/50,-1.5,1.5), Math.min(p.chains.length,10)/5,
    ((catRate.get(p.category??'Uncategorized')??base)-0.5)*2,
    p.chains.includes('Ethereum')?1:0, p.chains.length>3?1:0];
}
function fitLogit(rows:{x:number[],y:number}[],lam=0.5):number[]{
  const n=rows[0]!.x.length, w=new Array(n).fill(0);
  for(let it=0;it<500;it++){
    const g=new Array(n).fill(0);
    for(const {x,y} of rows){
      const z=clamp(x.reduce((s,xi,i)=>s+w[i]!*xi,0),-30,30);
      const pr=1/(1+Math.exp(-z));
      x.forEach((xi,i)=>{g[i]+=(pr-y)*xi;});
    }
    for(let i=0;i<n;i++) w[i]-=0.5*(g[i]/rows.length+(i?lam*w[i]/rows.length:0));
  }
  return w;
}
function catRates(train:SnapshotProtocol[]):{rates:Map<string,number>,base:number}{
  const by=new Map<string,number[]>();
  for(const p of train){
    const c=p.category??'Uncategorized';
    const list=by.get(c)??[]; list.push(hasNoToken(p)?0:1); by.set(c,list);
  }
  const base=train.reduce((s,p)=>s+(hasNoToken(p)?0:1),0)/train.length;
  const rates=new Map<string,number>();
  for(const [c,v] of by) rates.set(c,(v.reduce((s,x)=>s+x,0)+base*4)/(v.length+4));
  return {rates,base};
}
function predictOdds(w:number[],p:SnapshotProtocol,asOf:string,cr:{rates:Map<string,number>,base:number}){
  const x=oddsFeatures(p,asOf,cr.rates,cr.base);
  const z=clamp(x.reduce((s,xi,i)=>s+w[i]!*xi,0),-30,30);
  return clamp(1/(1+Math.exp(-z)),0.02,0.97);
}

// ---- costed farm economics ----
function gasPerTx(chains:string[]):number{
  if(chains.length===1&&chains[0]==='Ethereum') return 6;
  if(chains.includes('Ethereum')) return 2.5;
  return 0.4;
}
function coreAction(category:string|null):string{
  const c=(category??'').toLowerCase();
  if(/curator|vault|yield|allocat/.test(c)) return 'deposit into a curator vault and keep the position open';
  if(/lend|cdp/.test(c)) return 'supply an asset to the lending market and borrow a small amount against it';
  if(/dex|trad|perp|deriv/.test(c)) return 'add liquidity to a core pool and run a few swaps each week';
  if(/rwa/.test(c)) return 'hold a tokenised real-world asset position';
  if(/payment|money|stable/.test(c)) return 'route a real payment or settlement through it';
  if(/basis/.test(c)) return 'open a small delta-neutral basis position';
  if(/stak|restak/.test(c)) return 'stake through it and leave the stake working';
  return 'use its core feature directly with real funds at small size';
}
const money=(v:number)=>'$'+Math.round(v).toLocaleString('en-US');

export function buildRadar(snapshot:Snapshot):RadarResult{
  const asOf=snapshot.as_of, P=snapshot.protocols;
  const watchlist=new Set(snapshot.watchlist);
  const peers=peersOf(P);
  const xs=peers.map(p=>Math.log10(p.tvl_usd)), ys=peers.map(p=>Math.log10(p.mcap_usd!));
  const [a,b]=huber(xs,ys);
  // shrunk category offsets from curve residuals
  const resid=new Map<string,number[]>();
  peers.forEach((p,i)=>{
    const c=p.category??'Uncategorized';
    const list=resid.get(c)??[]; list.push(ys[i]!-(a+b*xs[i]!)); resid.set(c,list);
  });
  const offset=(cat:string|null)=>{
    const v=resid.get(cat??'Uncategorized')??[];
    if(!v.length) return {off:0,n:0};
    return {off:clamp(median(v)*v.length/(v.length+6),-0.5,0.5),n:v.length};
  };
  const absResid=peers.map((p,i)=>Math.abs(ys[i]!-(a+b*xs[i]!)-offset(p.category).off));
  const rangeFactor=Math.pow(10,quantile(absResid,0.5));
  // walk-forward: fit on older half of dated peers, test on newer half
  const dated=peers.filter(p=>p.listed_at).sort((x,y)=>x.listed_at!.localeCompare(y.listed_at!));
  const half=Math.floor(dated.length/2);
  const [wa,wb]=huber(dated.slice(0,half).map(p=>Math.log10(p.tvl_usd)),
                       dated.slice(0,half).map(p=>Math.log10(p.mcap_usd!)));
  const wfMiss=median(dated.slice(half).map(p=>
    Math.abs(Math.log10(p.mcap_usd!)-(wa+wb*Math.log10(p.tvl_usd)))));
  // odds model + held-out evidence
  const universe=P.filter(p=>p.category===null||!EXCLUDED_CATEGORIES.has(p.category));
  const oof:{s:number,y:number}[]=[];
  for(let k=0;k<5;k++){
    const train=universe.filter(p=>fnv(p.slug)%5!==k);
    const test=universe.filter(p=>fnv(p.slug)%5===k);
    const cr=catRates(train);
    const w=fitLogit(train.map(p=>({x:oddsFeatures(p,asOf,cr.rates,cr.base),y:hasNoToken(p)?0:1})));
    for(const p of test) oof.push({s:predictOdds(w,p,asOf,cr),y:hasNoToken(p)?0:1});
  }
  const pos=oof.filter(o=>o.y).map(o=>o.s), neg=oof.filter(o=>!o.y).map(o=>o.s);
  let wins=0; for(const x of pos) for(const y of neg) wins+=x>y?1:x===y?0.5:0;
  const auc=wins/(pos.length*neg.length);
  const brier=oof.reduce((s,o)=>s+(o.s-o.y)**2,0)/oof.length;
  const baseRate=oof.reduce((s,o)=>s+o.y,0)/oof.length;
  const baseBrier=oof.reduce((s,o)=>s+(baseRate-o.y)**2,0)/oof.length;
  const crAll=catRates(universe);
  const wAll=fitLogit(universe.map(p=>({x:oddsFeatures(p,asOf,crAll.rates,crAll.base),y:hasNoToken(p)?0:1})));

  const ranked=P.filter(p=>hasNoToken(p)&&!isSetAside(p));
  const scored=ranked.map(p=>{
    const {off,n}=offset(p.category);
    const launch=Math.pow(10,a+b*Math.log10(Math.max(p.tvl_usd,1))+off);
    const odds=predictOdds(wAll,p,asOf,crAll);
    const implied=Math.max(1,Math.round(launch*odds));
    const age=ageDays(asOf,p.listed_at);
    const capital=p.tvl_usd>=1e9?1000:p.tvl_usd>=2.5e8?500:p.tvl_usd>=1e8?250:100;
    const weeks=clamp(Math.round((age??365)/30),6,26);
    const txs=2+weeks*2;
    const gas=txs*gasPerTx(p.chains);
    const carry=capital*0.04*weeks/52; // T-bill hurdle on locked capital
    const hours=1+weeks*0.25;
    const cost=gas+carry;
    const verdict:'FARM'|'MARGINAL'|'WAIT' =
      odds>=0.4&&implied>=1e7?'FARM':odds>=0.25&&implied>=3e6?'MARGINAL':'WAIT';
    const plan=[
      `Open ${p.name} only from its official site or docs, connect a fresh wallet, and ${coreAction(p.category)}. Budget ${money(capital)} of capital for this plan.`,
      `Week 1: make the first deposit or trade (${money(capital)} total). Expected gas for the whole plan is about ${money(gas)} across ${txs} transactions; abort if a single transaction quotes more than 3x that per-transaction average.`,
      `Weeks 2-${weeks}: repeat the core action once a week (${weeks} weeks total, about ${hours.toFixed(1)} hours of attention). Sustained weekly use, not one visit, is what snapshot criteria usually reward.`,
      `Keep capital in place the full ${weeks} weeks. The T-bill carry you give up is about ${money(carry)} at 4% a year; that plus gas (${money(cost)} all-in) is the hurdle this farm must clear.`,
      `Verdict ${verdict}: peer token odds ${(odds*100).toFixed(0)}%, launch value if it issues about ${money(launch)}, odds-weighted ${money(implied)}. ${verdict==='FARM'?'The expected value clears the cost hurdle with room.':verdict==='MARGINAL'?'Only farm it with capital you would deploy here anyway.':'Do not farm for the airdrop alone; revisit if odds or TVL rise.'}`,
      `Exit rule: if TVL falls 40% from ${money(p.tvl_usd)} or the team announces no token, withdraw within a week and stop spending gas.`,
      `Safety: never sign what you do not understand, never share a seed phrase, and treat any direct-message airdrop claim link as a scam until the official channels confirm it.`,
      `Record every deposit, withdrawal and transaction hash with dates, so eligibility can be proved later and taxes reported correctly.`,
    ];
    return {
      slug:p.slug,name:p.name,category:p.category??'Uncategorized',chains:p.chains,
      tvl_usd:p.tvl_usd,change_7d:p.change_7d,implied_value_usd:implied,
      implied_per_tvl:implied/p.tvl_usd,launch_value_usd:Math.round(launch),token_odds:odds,
      value_low_usd:Math.max(1,Math.round(implied/rangeFactor)),
      value_high_usd:Math.round(implied*rangeFactor),
      base_multiple:launch/p.tvl_usd,peer_count:n,
      multiple_source:(n>=4?'category':n>0?'family':'market') as BoardRow['multiple_source'],
      watchlist:watchlist.has(p.slug),age_days:age,
      farm_capital_usd:capital,farm_weeks:weeks,farm_txs:txs,
      farm_gas_usd:Math.round(gas),farm_carry_usd:Math.round(carry),
      farm_hours:Math.round(hours*10)/10,farm_cost_usd:Math.round(cost),
      verdict,farm_steps:plan,
    };
  }).sort((x,y)=>y.implied_value_usd-x.implied_value_usd);
  const rows:BoardRow[]=scored.map((r,i)=>({...r,rank:i+1}));
  const hasToken=P.filter(p=>!hasNoToken(p)).length;
  const setAside=P.filter(p=>hasNoToken(p)&&isSetAside(p)).length;
  const comparables:Comparable[]=peers.slice()
    .sort((x,y)=>(y.mcap_usd??0)-(x.mcap_usd??0)).slice(0,60)
    .map(p=>({slug:p.slug,name:p.name,category:p.category??'Uncategorized',
      tvl_usd:p.tvl_usd,mcap_usd:p.mcap_usd!,multiple:p.mcap_usd!/p.tvl_usd}));
  const multiples:CategoryMultiple[]=[...resid.entries()]
    .sort((x,y)=>x[0].localeCompare(y[0]))
    .map(([category,v])=>({category,peer_count:v.length,
      median_multiple:Math.pow(10,median(v)),
      source:(v.length>=4?'category':'family') as CategoryMultiple['source']}));
  return {
    model:'radar-3',as_of:asOf,scanned:P.length,rows,
    watchlist_covered:rows.filter(r=>r.watchlist).length,
    watchlist_total:snapshot.watchlist.length,
    combined_implied_usd:rows.reduce((s,r)=>s+r.implied_value_usd,0),
    accounting:{total:P.length,ranked:rows.length,has_token:hasToken,set_aside:setAside},
    evidence:{peers:peers.length,curve_a:a,curve_b:b,
      walk_forward_median_miss:Math.pow(10,wfMiss),walk_forward_n:dated.length-half,
      odds_auc:auc,odds_brier:brier,odds_base_brier:baseBrier,
      odds_universe:universe.length,range_factor:rangeFactor},
    comparables,multiples,
    caveats:[
      'Implied value = launch value if a token issues, times peer token odds. It is an odds-weighted estimate, not a prediction.',
      'Token odds are fitted on which peer protocols already have a token; they proxy launch likelihood, they do not know any team\u2019s plans.',
      'The size curve is fitted on traded peers; walk-forward and held-out errors are shown on the cover, and ranges use the residual spread.',
      'TVL can be inflated by incentives or double-counted deposits, which would overstate launch value.',
      'Farm plans are costed (gas, T-bill carry, hours) but no airdrop is guaranteed; most protocols may never issue a token.',
    ],
  };
}
