import React,{useState,useEffect,useMemo,useCallback,useRef}from'react';
import{motion,AnimatePresence}from'framer-motion';
import{FileSearch,CheckCircle,RefreshCw,CalendarDays}from'lucide-react';
import{Button}from'@/components/ui/button';
import{Card,CardContent,CardDescription,CardHeader,CardTitle}from'@/components/ui/card';
import{useToast}from'@/components/ui/use-toast';
import{supabase}from'@/lib/customSupabaseClient';
import{useAuth}from'@/contexts/SupabaseAuthContext';
import{Badge}from'@/components/ui/badge';
import{Select,SelectContent,SelectItem,SelectTrigger,SelectValue}from'@/components/ui/select';
import{Label}from'@/components/ui/label';
import{ScrollArea}from'@/components/ui/scroll-area';

const meses=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const money=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const dateKey=v=>String(v||'').slice(0,10);
const dateBR=v=>{
 const d=dateKey(v);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return'—';
 const[y,m,day]=d.split('-');
 return`${day}/${m}/${y}`;
};
const addMonths=(dateString,months)=>{
 const[y,m,d]=dateKey(dateString).split('-').map(Number);
 if(!y||!m||!d)return dateKey(dateString);
 const targetMonth=m-1+months;
 const year=y+Math.floor(targetMonth/12);
 const month=((targetMonth%12)+12)%12;
 const lastDay=new Date(Date.UTC(year,month+1,0)).getUTCDate();
 return`${year}-${String(month+1).padStart(2,'0')}-${String(Math.min(d,lastDay)).padStart(2,'0')}`;
};
const calculateDaysRemaining=dateString=>{
 const today=new Date(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())+'T00:00:00Z');
 const due=new Date(`${dateKey(dateString)}T00:00:00Z`);
 if(Number.isNaN(due.getTime()))return'—';
 const days=Math.round((due-today)/86400000);
 if(days<0)return`Vencido há ${Math.abs(days)} dias`;
 if(days===0)return'Vence hoje';
 return`Vence em ${days} dias`;
};

const RelatorioDespesasPrevistas=()=>{
 const{toast}=useToast();
 const{activeOrganization}=useAuth();
 const organizationId=activeOrganization?.id;
 const isMounted=useRef(true);

 const[despesasPrevistas,setDespesasPrevistas]=useState([]);
 const[loading,setLoading]=useState(true);
 const[filterMes,setFilterMes]=useState('todos');

 useEffect(()=>{
  isMounted.current=true;
  return()=>{isMounted.current=false};
 },[]);

 const fetchData=useCallback(async()=>{
  if(!organizationId){
   setDespesasPrevistas([]);
   setLoading(false);
   return;
  }

  setLoading(true);
  try{
   const{data,error}=await supabase
    .from('lm_despesas_previstas')
    .select('*')
    .eq('organizacao_id',organizationId)
    .order('data_vencimento',{ascending:true});

   if(error)throw error;
   if(isMounted.current)setDespesasPrevistas(data||[]);
  }catch(error){
   if(isMounted.current)toast({
    title:'Erro ao buscar dados',
    variant:'destructive',
    description:error.message||'Não foi possível carregar as despesas previstas.'
   });
  }finally{
   if(isMounted.current)setLoading(false);
  }
 },[organizationId,toast]);

 useEffect(()=>{
  fetchData();
  if(!organizationId)return;

  const channel=supabase.channel(`lm_despesas_previstas_rel_${organizationId}`)
   .on('postgres_changes',{
    event:'*',
    schema:'public',
    table:'lm_despesas_previstas',
    filter:`organizacao_id=eq.${organizationId}`
   },fetchData)
   .subscribe();

  return()=>supabase.removeChannel(channel);
 },[organizationId,fetchData]);

 const processedDespesas=useMemo(()=>{
  const allInstallments=[];

  despesasPrevistas.forEach(dp=>{
   if(dp.forma_pagamento==='CARTÃO DE CRÉDITO'&&Number(dp.parcelas)>1){
    const parcelas=Number(dp.parcelas);
    const valorParcela=Number(dp.valor||0)/parcelas;

    for(let i=0;i<parcelas;i++){
     const parcelaNum=i+1;
     const status=dp.status&&dp.status[parcelaNum]?dp.status[parcelaNum]:'PENDENTE';

     allInstallments.push({
      ...dp,
      id:`${dp.id}-${parcelaNum}`,
      valor:valorParcela,
      data_vencimento:addMonths(dp.data_vencimento,i),
      descricao:`${dp.descricao} (${parcelaNum}/${parcelas})`,
      original_id:dp.id,
      parcela_num:parcelaNum,
      status
     });
    }
   }else{
    allInstallments.push({
     ...dp,
     original_id:dp.id,
     status:dp.status==='PAGO'?'PAGO':'PENDENTE'
    });
   }
  });

  return allInstallments;
 },[despesasPrevistas]);

 const filteredDespesas=useMemo(()=>processedDespesas.filter(d=>{
  if(filterMes==='todos')return true;
  const month=Number(dateKey(d.data_vencimento).slice(5,7))-1;
  return month===Number(filterMes);
 }).sort((a,b)=>dateKey(a.data_vencimento).localeCompare(dateKey(b.data_vencimento))),[processedDespesas,filterMes]);

 const totals=useMemo(()=>({
  quantidade:filteredDespesas.length,
  total:filteredDespesas.reduce((s,x)=>s+Number(x.valor||0),0),
  pagos:filteredDespesas.filter(x=>x.status==='PAGO').length,
  pendentes:filteredDespesas.filter(x=>x.status!=='PAGO').length
 }),[filteredDespesas]);

 const toggleStatus=async item=>{
  if(!item.original_id||!organizationId)return;

  try{
   let newStatusValue;

   if(item.forma_pagamento==='CARTÃO DE CRÉDITO'&&Number(item.parcelas)>1){
    const originalItem=despesasPrevistas.find(dp=>dp.id===item.original_id);
    if(!originalItem)return;

    const newStatus={
     ...(typeof originalItem.status==='object'&&originalItem.status!==null?originalItem.status:{})
    };
    newStatus[item.parcela_num]=item.status==='PAGO'?'PENDENTE':'PAGO';
    newStatusValue={status:newStatus};
   }else{
    newStatusValue={status:item.status==='PAGO'?'PENDENTE':'PAGO'};
   }

   const{data,error}=await supabase
    .from('lm_despesas_previstas')
    .update(newStatusValue)
    .eq('id',item.original_id)
    .eq('organizacao_id',organizationId)
    .select('id');

   if(error)throw error;
   if(!data?.length)throw new Error('Nenhuma despesa foi atualizada. Verifique a organização ativa e as permissões.');

   toast({title:'Status atualizado com sucesso!'});
   await fetchData();
  }catch(error){
   toast({
    title:'Erro ao atualizar status',
    description:error.message||'Não foi possível atualizar o status.',
    variant:'destructive'
   });
  }
 };

 const getStatusBadge=status=>status==='PAGO'
  ?<Badge variant="default" className="bg-green-500 text-white hover:bg-green-600">Pago</Badge>
  :<Badge variant="destructive" className="bg-red-500/90 text-white hover:bg-red-600">Pendente</Badge>;

 const MobileCard=({item})=>(
  <motion.div
   initial={{opacity:0,y:10}}
   animate={{opacity:1,y:0}}
   className="bg-card/95 border border-border/60 rounded-xl p-4 shadow-sm mb-3"
  >
   <div className="flex justify-between items-start mb-2 gap-3">
    <div className="flex-1">
     <h4 className="font-bold text-lg text-foreground leading-tight">{item.descricao}</h4>
     <p className="text-xs text-muted-foreground mt-1">Vencimento: {dateBR(item.data_vencimento)}</p>
     {item.status!=='PAGO'&&<p className="text-xs font-medium text-orange-400 mt-0.5">{calculateDaysRemaining(item.data_vencimento)}</p>}
    </div>
    <div className="flex flex-col items-end gap-1">
     {getStatusBadge(item.status)}
     <span className="text-lg font-bold text-red-400 mt-1">{money(item.valor)}</span>
    </div>
   </div>
   <Button
    variant={item.status==='PAGO'?'outline':'default'}
    size="sm"
    onClick={()=>toggleStatus(item)}
    className={`w-full mt-2 ${item.status==='PAGO'?'border-green-500/50 text-green-500':'bg-green-600 text-white hover:bg-green-700'}`}
   >
    <CheckCircle className="w-4 h-4 mr-2"/>
    {item.status==='PAGO'?'Marcar como Pendente':'Marcar como Pago'}
   </Button>
  </motion.div>
 );

 return(
  <motion.div initial={{opacity:0,y:20}} animate={{opacity:1,y:0}} className="dark-lm-impressoes space-y-5 py-5 pb-20 md:pb-0">

   <Card className="border-cyan-500/20 bg-card/80">
    <CardContent className="flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-center">
     <div className="flex items-start gap-3">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-cyan-500/25 bg-cyan-500/10">
       <FileSearch className="h-6 w-6 text-cyan-400"/>
      </div>
      <div>
       <p className="text-xs font-semibold uppercase tracking-[.2em] text-cyan-400">Relatórios • LM Impressões</p>
       <h1 className="mt-1 text-2xl font-bold">Relatório de Despesas Previstas</h1>
       <p className="mt-1 text-sm text-muted-foreground">Acompanhe vencimentos, parcelas e contas a pagar.</p>
      </div>
     </div>
     <Button variant="outline" onClick={fetchData} disabled={loading} className="border-cyan-500/40 text-cyan-400">
      <RefreshCw className={`mr-2 h-4 w-4 ${loading?'animate-spin':''}`}/>Atualizar
     </Button>
    </CardContent>
   </Card>

   <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    <Card className="border-cyan-500/20 bg-card/80">
     <CardContent className="p-4">
      <p className="text-xs uppercase tracking-wider text-muted-foreground">Lançamentos</p>
      <p className="mt-1 text-xl font-bold text-cyan-400">{totals.quantidade}</p>
     </CardContent>
    </Card>
    <Card className="border-cyan-500/20 bg-card/80">
     <CardContent className="p-4">
      <p className="text-xs uppercase tracking-wider text-muted-foreground">Total previsto</p>
      <p className="mt-1 text-xl font-bold text-red-400">{money(totals.total)}</p>
     </CardContent>
    </Card>
    <Card className="border-cyan-500/20 bg-card/80">
     <CardContent className="p-4">
      <p className="text-xs uppercase tracking-wider text-muted-foreground">Pagos</p>
      <p className="mt-1 text-xl font-bold text-emerald-400">{totals.pagos}</p>
     </CardContent>
    </Card>
    <Card className="border-cyan-500/20 bg-card/80">
     <CardContent className="p-4">
      <p className="text-xs uppercase tracking-wider text-muted-foreground">Pendentes</p>
      <p className="mt-1 text-xl font-bold text-amber-400">{totals.pendentes}</p>
     </CardContent>
    </Card>
   </div>

   <Card className="border-cyan-500/20 bg-card/80">
    <CardHeader>
     <CardTitle className="flex items-center gap-2 text-base">
      <CalendarDays className="h-5 w-5 text-cyan-400"/>Filtros
     </CardTitle>
     <CardDescription>Filtre as despesas pelo mês de vencimento.</CardDescription>
    </CardHeader>
    <CardContent>
     <div className="w-full md:w-1/2 lg:w-1/3 space-y-2">
      <Label>Mês de vencimento</Label>
      <Select value={filterMes} onValueChange={setFilterMes}>
       <SelectTrigger className="h-11"><SelectValue/></SelectTrigger>
       <SelectContent>
        <ScrollArea className="h-48">
         <SelectItem value="todos">Todos os meses</SelectItem>
         {meses.map((m,i)=><SelectItem key={i} value={String(i)}>{m}</SelectItem>)}
        </ScrollArea>
       </SelectContent>
      </Select>
     </div>
    </CardContent>
   </Card>

   <Card className="overflow-hidden border-cyan-500/20 bg-card/80">
    <CardHeader className="border-b border-cyan-500/10">
     <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
       <CardTitle className="text-lg">Resultados</CardTitle>
       <CardDescription>Despesas previstas organizadas pela data de vencimento.</CardDescription>
      </div>
      <Badge variant="outline" className="border-cyan-500/30 text-cyan-400">{filteredDespesas.length} registro(s)</Badge>
     </div>
    </CardHeader>

    <CardContent className="p-0">
     <div className="md:hidden p-3">
      {loading?
       <div className="p-8 text-center text-muted-foreground">Carregando...</div>
      :!organizationId?
       <div className="p-8 text-center text-muted-foreground">Selecione uma organização para consultar as despesas.</div>
      :!filteredDespesas.length?
       <div className="p-8 text-center text-muted-foreground flex flex-col items-center">
        <FileSearch className="w-10 h-10 mb-2 opacity-50"/>
        Nenhuma despesa prevista encontrada.
       </div>
      :
       <AnimatePresence>
        {filteredDespesas.map(item=><MobileCard key={item.id} item={item}/>)}
       </AnimatePresence>
      }
     </div>

     <div className="hidden md:block overflow-x-auto">
      <table className="w-full text-sm">
       <thead className="bg-secondary/70">
        <tr className="border-b border-border">
         <th className="p-4 text-left text-muted-foreground">Descrição</th>
         <th className="p-4 text-left text-muted-foreground">Vencimento</th>
         <th className="p-4 text-left text-muted-foreground">Dias restantes</th>
         <th className="p-4 text-left text-muted-foreground">Status</th>
         <th className="p-4 text-right text-muted-foreground">Valor</th>
         <th className="p-4 text-center text-muted-foreground">Ação</th>
        </tr>
       </thead>
       <tbody>
        {loading?
         <tr><td colSpan="6" className="p-8 text-center text-muted-foreground">Carregando...</td></tr>
        :!organizationId?
         <tr><td colSpan="6" className="p-8 text-center text-muted-foreground">Selecione uma organização para consultar as despesas.</td></tr>
        :!filteredDespesas.length?
         <tr>
          <td colSpan="6" className="p-8 text-center text-muted-foreground">
           <div className="flex flex-col items-center">
            <FileSearch className="w-10 h-10 mb-2 opacity-50"/>
            Nenhuma despesa encontrada.
           </div>
          </td>
         </tr>
        :
         filteredDespesas.map(item=>(
          <tr key={item.id} className="border-b border-border last:border-b-0 hover:bg-cyan-500/5 text-foreground">
           <td className="p-4">{item.descricao}</td>
           <td className="p-4 whitespace-nowrap">{dateBR(item.data_vencimento)}</td>
           <td className="p-4">{item.status!=='PAGO'?calculateDaysRemaining(item.data_vencimento):'—'}</td>
           <td className="p-4">{getStatusBadge(item.status)}</td>
           <td className="p-4 text-right font-semibold text-red-400 whitespace-nowrap">{money(item.valor)}</td>
           <td className="p-4 text-center">
            <Button size="sm" variant="ghost" onClick={()=>toggleStatus(item)} className="text-green-400 hover:text-green-300 hover:bg-green-500/10">
             <CheckCircle className="w-4 h-4 mr-2"/>
             {item.status==='PAGO'?'Marcar Pendente':'Marcar Pago'}
            </Button>
           </td>
          </tr>
         ))
        }
       </tbody>
      </table>
     </div>
    </CardContent>
   </Card>
  </motion.div>
 );
};

export default RelatorioDespesasPrevistas;
