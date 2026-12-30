import React,{useCallback,useEffect,useRef,useState}from'react';
import{Wallet,Users,ArrowUp,ArrowDown,ShoppingCart,CreditCard,CalendarClock,AlertTriangle,CheckCircle2,Printer,Activity,TrendingUp,RefreshCw,Receipt}from'lucide-react';
import{useAuth}from'@/contexts/SupabaseAuthContext';
import{supabase}from'@/lib/customSupabaseClient';
import{getAccessibleDataQuery}from'@/lib/dataAccessUtils';
import KPICard from'@/components/ui/KPICard';
import NeonCard from'@/components/ui/NeonCard';
import{Select,SelectContent,SelectItem,SelectTrigger,SelectValue}from'@/components/ui/select';
import{Button}from'@/components/ui/button';
import{BarChart,Bar,XAxis,YAxis,CartesianGrid,Tooltip,ResponsiveContainer}from'recharts';

const months=['JAN','FEV','MAR','ABR','MAI','JUN','JUL','AGO','SET','OUT','NOV','DEZ'];
const monthNames=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const years=Array.from({length:5},(_,i)=>new Date().getFullYear()-i);
const fmt=v=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(v||0));
const keyDate=(y,m,d)=>`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
const monthIndex=d=>Number(String(d||'').slice(5,7))-1;
const norm=s=>String(s||'').trim().toLocaleUpperCase('pt-BR');
const pending=['DEVENDO','PENDENTE','PARCIAL'];
const CACHE_TTL=60000;
const dashboardCache=new Map();
const empty={saldoGeral:0,entradas:0,despesas:0,saldo:0,clientes:0,pedidos:0,debitos:0,aReceber:0,previstas:0,realizadas:0,diferenca:0,topClientes:[],topServicos:[],entradasChart:[],despesasChart:[],alertas:[]};

export default function DashboardHome(){
 const{user,isAdmin,activeOrganization,organizationLoading}=useAuth();
 const now=new Date();
 const[filters,setFilters]=useState({year:now.getFullYear(),month:now.getMonth()});
 const[data,setData]=useState(empty),[loading,setLoading]=useState(true),[refreshing,setRefreshing]=useState(false),[error,setError]=useState(null);
 const requestRef=useRef(0);
 const orgId=activeOrganization?.id;
 const cacheKey=orgId?`${orgId}:${filters.year}:${filters.month}`:null;

 const fetchData=useCallback(async(force=false)=>{
  if(!user?.id||organizationLoading||!orgId)return;
  const id=++requestRef.current;
  const cached=dashboardCache.get(cacheKey);
  if(cached&&!force){
   setData(cached.data);setLoading(false);
   if(Date.now()-cached.time<CACHE_TTL)return;
  }
  if(cached)setRefreshing(true);else setLoading(true);
  setError(null);
  try{
   const{year,month}=filters;
   const start=keyDate(year,month==='all'?1:Number(month)+1,1);
   const end=month==='all'?keyDate(year,12,31):keyDate(year,Number(month)+1,new Date(year,Number(month)+1,0).getDate());
   const yearStart=keyDate(year,1,1),yearEnd=keyDate(year,12,31);
   const org=(table,columns)=>getAccessibleDataQuery(user.id,isAdmin,table,columns,orgId);
   const pages=async factory=>{
    const rows=[],size=1000;let from=0;
    while(true){
     const{data,error}=await factory().range(from,from+size-1);
     if(error)throw error;
     rows.push(...(data||[]));
     if(!data||data.length<size)break;
     from+=size;
    }
    return rows;
   };

   const[
    servicesAll,expensesPeriod,expensesYear,expensesAll,
    clientsPeriod,ordersPeriod,debts,planned,receipts,oldPaid,dizimos,grouped
   ]=await Promise.all([
    pages(()=>org('lm_lanc_servicos','id,data,valor,status_financeiro,cliente,cliente_id,lancamento_id,lm_clientes(nome),lm_servicos(servico)').is('lancamento_id',null).order('id')),
    pages(()=>org('lm_lanc_despesas','id,data,valor').gte('data',start).lte('data',end).order('id')),
    pages(()=>org('lm_lanc_despesas','id,data,valor').gte('data',yearStart).lte('data',yearEnd).order('id')),
    pages(()=>org('lm_lanc_despesas','id,valor').order('id')),
    pages(()=>org('lm_lanc_servicos','id,cliente,cliente_id,lancamento_id,lm_clientes(nome)').gte('data',start).lte('data',end).order('id')),
    pages(()=>org('lm_pedidos','id,data_pedido').gte('data_pedido',start).lte('data_pedido',end).order('id')),
    pages(()=>org('lm_clientes_debito','id,cliente,status,valor').order('id')),
    pages(()=>org('lm_despesas_previstas','id,data_vencimento,valor,status').gte('data_vencimento',start).lte('data_vencimento',end).order('id')),
    pages(()=>org('lm_recebimentos','id,lanc_servico_id,debito_id,lancamento_servico_id,data,valor').order('id')),
    pages(()=>org('lm_lanc_servicos','id,data,valor,lancamento_id').is('lancamento_id',null).eq('status_financeiro','PAGO').order('id')),
    pages(()=>org('lm_dizimos_ofertas','id,valor').order('id')),
    pages(()=>org('lm_lancamentos_servicos','id,data,cliente,cliente_id,valor_total,status_financeiro').order('id'))
   ]);

   if(id!==requestRef.current)return;
   const sum=arr=>arr.reduce((t,x)=>t+Number(x.valor||0),0);
   const receivedServices=new Map(),receivedDebts=new Map(),receivedGrouped=new Map();
   receipts.forEach(r=>{
    if(r.lanc_servico_id)receivedServices.set(r.lanc_servico_id,(receivedServices.get(r.lanc_servico_id)||0)+Number(r.valor||0));
    if(r.debito_id)receivedDebts.set(r.debito_id,(receivedDebts.get(r.debito_id)||0)+Number(r.valor||0));
    if(r.lancamento_servico_id)receivedGrouped.set(r.lancamento_servico_id,(receivedGrouped.get(r.lancamento_servico_id)||0)+Number(r.valor||0));
   });

   const debitBalances=debts.map(d=>({item:d,balance:Math.max(0,Number(d.valor||0)-(receivedDebts.get(d.id)||0))}));
   const serviceBalances=servicesAll.map(s=>({item:s,balance:Math.max(0,Number(s.valor||0)-(receivedServices.get(s.id)||0))}));
   const groupedBalances=grouped.map(g=>({item:g,balance:Math.max(0,Number(g.valor_total||0)-(receivedGrouped.get(g.id)||0))}));

   const debitPending=debitBalances.filter(x=>x.balance>0.009).reduce((t,x)=>t+x.balance,0);
   const servicePending=serviceBalances.filter(x=>pending.includes(norm(x.item.status_financeiro))&&x.balance>0.009).reduce((t,x)=>t+x.balance,0);
   const groupedPending=groupedBalances.filter(x=>pending.includes(norm(x.item.status_financeiro))&&x.balance>0.009).reduce((t,x)=>t+x.balance,0);
   const aReceber=debitPending+servicePending+groupedPending;

   const uniqueClients=new Set();
   clientsPeriod.forEach(s=>{
    const idClient=s.cliente_id||s.lm_clientes?.nome||s.cliente;
    if(idClient)uniqueClients.add(String(idClient).trim().toLocaleUpperCase('pt-BR'));
   });

   const debtClients=new Set();
   debitBalances.filter(x=>x.balance>0.009).forEach(({item})=>{if(item.cliente)debtClients.add(norm(item.cliente))});
   serviceBalances.filter(x=>pending.includes(norm(x.item.status_financeiro))&&x.balance>0.009).forEach(({item})=>{
    const name=item.lm_clientes?.nome||item.cliente;
    if(name)debtClients.add(norm(name));
   });
   groupedBalances.filter(x=>pending.includes(norm(x.item.status_financeiro))&&x.balance>0.009).forEach(({item})=>{
    if(item.cliente)debtClients.add(norm(item.cliente));
   });

   const receiptsPeriod=receipts.filter(r=>r.data>=start&&r.data<=end);
   const receiptsYear=receipts.filter(r=>r.data>=yearStart&&r.data<=yearEnd);
   const paidWithoutReceipt=oldPaid.filter(s=>!receivedServices.has(s.id));
   const legacyPeriod=paidWithoutReceipt.filter(s=>s.data>=start&&s.data<=end);
   const legacyYear=paidWithoutReceipt.filter(s=>s.data>=yearStart&&s.data<=yearEnd);

   const serviceById=new Map(servicesAll.map(s=>[s.id,s]));
   const groupedById=new Map(grouped.map(g=>[g.id,g]));
   const clientTotals=new Map(),serviceTotals=new Map();

   receiptsPeriod.forEach(r=>{
    if(r.lanc_servico_id){
     const s=serviceById.get(r.lanc_servico_id);
     if(!s)return;
     const client=String(s.lm_clientes?.nome||s.cliente||'Outros').trim()||'Outros';
     const service=String(s.lm_servicos?.servico||'Outros').trim()||'Outros';
     clientTotals.set(client,(clientTotals.get(client)||0)+Number(r.valor||0));
     serviceTotals.set(service,(serviceTotals.get(service)||0)+Number(r.valor||0));
    }else if(r.lancamento_servico_id){
     const g=groupedById.get(r.lancamento_servico_id);
     if(!g)return;
     const client=String(g.cliente||'Outros').trim()||'Outros';
     clientTotals.set(client,(clientTotals.get(client)||0)+Number(r.valor||0));
    }
   });

   const topClients=[...clientTotals].sort((a,b)=>b[1]-a[1]).slice(0,5);
   const topServices=[...serviceTotals].sort((a,b)=>b[1]-a[1]).slice(0,5);
   const incomeChart=months.map(name=>({name,Entradas:0}));
   const expenseChart=months.map(name=>({name,Despesas:0}));

   receiptsYear.forEach(r=>{
    if(!r.lanc_servico_id&&!r.lancamento_servico_id)return;
    const m=monthIndex(r.data);
    if(m>=0&&m<12)incomeChart[m].Entradas+=Number(r.valor||0);
   });
   legacyYear.forEach(s=>{
    const m=monthIndex(s.data);
    if(m>=0&&m<12)incomeChart[m].Entradas+=Number(s.valor||0);
   });
   expensesYear.forEach(e=>{
    const m=monthIndex(e.data);
    if(m>=0&&m<12)expenseChart[m].Despesas+=Number(e.valor||0);
   });

   const entradas=receiptsPeriod.filter(r=>r.lanc_servico_id||r.lancamento_servico_id).reduce((t,r)=>t+Number(r.valor||0),0)+sum(legacyPeriod);
   const despesas=sum(expensesPeriod);
   const previstas=sum(planned);
   const realizadas=despesas;
   const diferenca=previstas-realizadas;
   const saldoGeral=receipts.filter(r=>r.lanc_servico_id||r.lancamento_servico_id).reduce((t,r)=>t+Number(r.valor||0),0)-sum(expensesAll)-sum(dizimos);
   const saldo=entradas-despesas;

   const alerts=[];
   if(debtClients.size)alerts.push({icon:CreditCard,title:`${debtClients.size} cliente(s) com débito`,description:`Saldo pendente de ${fmt(aReceber)} no histórico.`});
   if(diferenca<0)alerts.push({icon:AlertTriangle,title:'Despesas acima do previsto',description:`Você gastou ${fmt(Math.abs(diferenca))} além do orçamento.`});
   if(planned.some(p=>norm(p.status)==='PENDENTE'&&p.data_vencimento<keyDate(now.getFullYear(),now.getMonth()+1,now.getDate())))alerts.push({icon:CalendarClock,title:'Despesas previstas pendentes',description:'Existem despesas previstas ainda não resolvidas.'});
   if(!alerts.length)alerts.push({icon:CheckCircle2,title:'Controle financeiro',description:'Nenhum alerta financeiro relevante identificado neste período.'});

   const result={
    saldoGeral,entradas,despesas,saldo,clientes:uniqueClients.size,pedidos:ordersPeriod.length,
    debitos:debtClients.size,aReceber,previstas,realizadas,diferenca,topClientes,
    topServicos,entradasChart:incomeChart,despesasChart:expenseChart,alertas:alerts
   };
   dashboardCache.set(cacheKey,{data:result,time:Date.now()});
   if(id===requestRef.current)setData(result);
  }catch(e){
   if(id!==requestRef.current)return;
   console.error('Dashboard LM:',e);
   setError(e.message||'Não foi possível carregar o Dashboard.');
  }finally{
   if(id===requestRef.current){setLoading(false);setRefreshing(false)}
  }
 },[user?.id,isAdmin,orgId,organizationLoading,filters,cacheKey]);

 useEffect(()=>{
  fetchData();
  return()=>{requestRef.current++};
 },[fetchData]);

 useEffect(()=>{
  if(!user?.id||!orgId||organizationLoading)return;
  const tables=['lm_lanc_servicos','lm_lancamentos_servicos','lm_lanc_despesas','lm_clientes_debito','lm_despesas_previstas','lm_recebimentos','lm_pedidos','lm_dizimos_ofertas'];
  const channel=supabase.channel('lm_dashboard_'+orgId);
  tables.forEach(table=>channel.on('postgres_changes',{event:'*',schema:'public',table,filter:'organizacao_id=eq.'+orgId},()=>fetchData(true)));
  channel.subscribe();
  return()=>{supabase.removeChannel(channel)};
 },[user?.id,orgId,organizationLoading,fetchData]);

 const forceRefresh=()=>fetchData(true);
 const alerts=data.alertas||[];
 const percent=data.entradas>0?Math.min(data.despesas/data.entradas*100,100):0;

 if(loading||organizationLoading)return <div className="flex min-h-[60vh] flex-col items-center justify-center"><Activity className="mb-3 h-10 w-10 animate-pulse text-[hsl(var(--neon-lanhouse))]"/><p className="text-muted-foreground">Carregando LM Impressões...</p></div>;
 if(error)return <div className="mx-auto max-w-7xl p-4"><NeonCard colorScheme="lanhouse" className="p-8 text-center"><AlertTriangle className="mx-auto mb-3 h-10 w-10 text-destructive"/><p className="font-semibold text-destructive">Erro ao carregar o painel</p><p className="mt-2 text-sm text-muted-foreground">{error}</p><Button onClick={forceRefresh} className="mt-4">Tentar novamente</Button></NeonCard></div>;

 return <div className="relative mx-auto w-full max-w-[1400px] space-y-5 p-2 md:space-y-6 md:p-3">
  <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-[hsl(var(--neon-lanhouse)/.10)] blur-3xl"/>
  <div className="relative flex flex-col gap-5 rounded-2xl border border-[hsl(var(--neon-lanhouse)/.20)] bg-card/55 p-5 backdrop-blur-md lg:flex-row lg:items-center lg:justify-between">
   <div className="flex items-center gap-4"><div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[hsl(var(--neon-lanhouse)/.30)] bg-[hsl(var(--neon-lanhouse)/.08)]"><Printer className="h-6 w-6 text-[hsl(var(--neon-lanhouse))]"/></div><div><p className="text-[10px] font-semibold uppercase tracking-[.25em] text-[hsl(var(--neon-lanhouse))]">Gestão Inteligente</p><h1 className="text-2xl font-black md:text-3xl">LM Impressões</h1><p className="mt-1 text-sm text-muted-foreground">Visão financeira e operacional do negócio</p></div></div>
   <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-background/40 p-2">
    <Select value={String(filters.month)} onValueChange={v=>setFilters(p=>({...p,month:v==='all'?'all':Number(v)}))}><SelectTrigger className="w-[145px]"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">Todos os meses</SelectItem>{monthNames.map((m,i)=><SelectItem key={m} value={String(i)}>{m}</SelectItem>)}</SelectContent></Select>
    <Select value={String(filters.year)} onValueChange={v=>setFilters(p=>({...p,year:Number(v)}))}><SelectTrigger className="w-[95px]"><SelectValue/></SelectTrigger><SelectContent>{years.map(y=><SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent></Select>
    <Button variant="outline" size="icon" onClick={forceRefresh} disabled={refreshing} title="Atualizar dados"><RefreshCw className={`h-4 w-4 ${refreshing?'animate-spin':''}`}/></Button>
   </div>
  </div>

  <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.35fr_1fr_1fr]">
   <NeonCard colorScheme="lanhouse" className="p-6"><div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground"><Wallet className="h-4 w-4 text-[hsl(var(--neon-lanhouse))]"/>Saldo Geral</div><div className={`mt-3 text-3xl font-black ${data.saldoGeral>=0?'text-[hsl(var(--neon-lanhouse))]':'text-destructive'}`}>{fmt(data.saldoGeral)}</div><p className="mt-2 text-xs text-muted-foreground">Acumulado histórico</p></NeonCard>
   <KPICard colorScheme="lanhouse" icon={ArrowUp} label="Entradas • Período" value={data.entradas} isCurrency iconColor="lanhouse" className="w-full"/>
   <KPICard colorScheme="lanhouse" icon={ArrowDown} label="Despesas • Período" value={data.despesas} isCurrency iconColor="orange" className="w-full"/>
  </div>

  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
   <KPICard colorScheme="lanhouse" icon={TrendingUp} label="Saldo • Período" value={data.saldo} isCurrency iconColor="lanhouse" className="w-full"/>
   <KPICard colorScheme="lanhouse" icon={Users} label="Clientes" value={data.clientes} iconColor="lanhouse" className="w-full"/>
   <KPICard colorScheme="lanhouse" icon={ShoppingCart} label="Pedidos" value={data.pedidos} iconColor="lanhouse" className="w-full"/>
   <KPICard colorScheme="lanhouse" icon={CreditCard} label="Clientes com Débito" value={data.debitos} iconColor="orange" className="w-full"/>
   <KPICard colorScheme="lanhouse" icon={Wallet} label="Valores a Receber" value={data.aReceber} isCurrency iconColor="lanhouse" className="w-full"/>
  </div>

  <NeonCard colorScheme="lanhouse" className="p-5">
   <div className="flex justify-between gap-4"><div><p className="text-xs uppercase tracking-wider text-muted-foreground">Resumo Financeiro</p><h3 className="mt-1 text-lg font-semibold">Composição do período</h3></div><div className="text-right"><p className="text-xs text-muted-foreground">Despesas consomem</p><p className="text-2xl font-black text-[hsl(var(--neon-lanhouse))]">{percent.toFixed(1)}%</p></div></div>
   <div className="mt-5 h-3 overflow-hidden rounded-full bg-border"><div className="h-full rounded-full bg-[hsl(var(--neon-lanhouse))]" style={{width:`${percent}%`}}/></div>
   <div className="mt-3 flex flex-wrap justify-between gap-3 text-xs text-muted-foreground"><span>Entradas <b className="text-foreground">{fmt(data.entradas)}</b></span><span>Despesas <b className="text-foreground">{fmt(data.despesas)}</b></span></div>
  </NeonCard>

  <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
   {[{title:'Top 5 Clientes',items:data.topClientes,color:'text-[hsl(var(--neon-lanhouse))]'},{title:'Top 5 Serviços',items:data.topServicos,color:'text-cyan-300'}].map((g,i)=><NeonCard key={g.title} colorScheme="lanhouse" className="p-5"><h3 className="mb-4 text-lg font-semibold">{g.title}</h3>{g.items.length?g.items.map(([name,value],n)=><div key={name} className="mb-4"><div className="mb-1 flex justify-between gap-3 text-sm"><span className="truncate">{String(n+1).padStart(2,'0')} • {name}</span><b className={g.color}>{fmt(value)}</b></div><div className="h-2 overflow-hidden rounded-full bg-border"><div className={`h-full rounded-full ${i?'bg-cyan-300':'bg-[hsl(var(--neon-lanhouse))]'}`} style={{width:`${Math.max(value/(g.items[0][1]||1)*100,8)}%`}}/></div></div>):<p className="py-8 text-center text-sm text-muted-foreground">Nenhum recebimento registrado no período.</p>}</NeonCard>)}
  </div>

  <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
   <NeonCard colorScheme="lanhouse" className="h-[340px] p-5"><h3 className="mb-1 text-lg font-semibold">Entradas Mês a Mês</h3><p className="mb-3 text-xs text-muted-foreground">Ano {filters.year} • recebimentos de serviços</p><ResponsiveContainer width="100%" height="82%"><BarChart data={data.entradasChart}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))"/><XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={11}/><YAxis tickLine={false} axisLine={false} fontSize={11}/><Tooltip formatter={fmt}/><Bar dataKey="Entradas" fill="hsl(var(--neon-lanhouse))" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer></NeonCard>
   <NeonCard colorScheme="lanhouse" className="h-[340px] p-5"><h3 className="mb-1 text-lg font-semibold">Despesas Mês a Mês</h3><p className="mb-3 text-xs text-muted-foreground">Ano {filters.year}</p><ResponsiveContainer width="100%" height="82%"><BarChart data={data.despesasChart}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))"/><XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={11}/><YAxis tickLine={false} axisLine={false} fontSize={11}/><Tooltip formatter={fmt}/><Bar dataKey="Despesas" fill="hsl(var(--destructive))" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer></NeonCard>
  </div>

  <NeonCard colorScheme="lanhouse" className="p-5">
   <div className="flex items-center gap-2"><Receipt className="h-5 w-5" style={{color:'hsl(var(--neon-lanhouse))'}}/><h3 className="text-lg font-semibold">Despesas Previstas x Realizadas</h3></div>
   <p className="mt-1 text-xs text-muted-foreground">Inclui despesas previstas e imprevistas efetivamente lançadas.</p>
   <div className="mt-5 grid gap-4 sm:grid-cols-3">
    <div><p className="text-xs text-muted-foreground">Previsto</p><p className="mt-1 text-xl font-bold">{fmt(data.previstas)}</p></div>
    <div><p className="text-xs text-muted-foreground">Realizado</p><p className="mt-1 text-xl font-bold">{fmt(data.realizadas)}</p></div>
    <div><p className="text-xs text-muted-foreground">Diferença</p><p className={`mt-1 text-xl font-bold ${data.diferenca>0?'text-green-400':data.diferenca<0?'text-red-400':'text-foreground'}`}>{fmt(Math.abs(data.diferenca))} {data.diferenca>0?'economizados':data.diferenca<0?'acima do previsto':'sem diferença'}</p></div>
   </div>
  </NeonCard>

  <NeonCard colorScheme="lanhouse" className="p-5"><h3 className="mb-4 text-lg font-semibold">Atenção do LM Impressões</h3>{alerts.map((a,i)=><div key={i} className="mb-3 flex gap-3 rounded-xl border border-orange-400/15 bg-orange-400/5 p-4"><a.icon className="mt-0.5 h-5 w-5 shrink-0 text-orange-300"/><div><p className="font-semibold">{a.title}</p><p className="mt-1 text-xs text-muted-foreground">{a.description}</p></div></div>)}</NeonCard>
 </div>;
}
