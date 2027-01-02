import React,{useState,useEffect,useMemo,useCallback}from'react';
import{motion}from'framer-motion';
import{FileSearch,Filter,Download,RefreshCw,Receipt,RotateCcw,Loader2,TrendingUp,Calculator}from'lucide-react';
import{Button}from'@/components/ui/button';
import{Input}from'@/components/ui/input';
import{Label}from'@/components/ui/label';
import{Select,SelectContent,SelectItem,SelectTrigger,SelectValue}from'@/components/ui/select';
import{Card,CardContent,CardDescription,CardHeader,CardTitle}from'@/components/ui/card';
import{Table,TableBody,TableCell,TableHead,TableHeader,TableRow}from'@/components/ui/table';
import{Badge}from'@/components/ui/badge';
import{ScrollArea}from'@/components/ui/scroll-area';
import{useToast}from'@/components/ui/use-toast';
import{supabase}from'@/lib/customSupabaseClient';
import{useAuth}from'@/contexts/SupabaseAuthContext';

const money=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const dateKey=v=>String(v||'').slice(0,10);
const dateBR=v=>{
 const d=dateKey(v);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return'—';
 const[y,m,day]=d.split('-');
 return`${day}/${m}/${y}`;
};
const todaySP=()=>{
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
 return`${p.year}-${p.month}-${p.day}`;
};
const csvCell=v=>`"${String(v??'').replace(/"/g,'""')}"`;

export default function RelatorioServicos(){
 const{toast}=useToast();
 const{activeOrganization}=useAuth();
 const organizationId=activeOrganization?.id;

 const[data,setData]=useState([]);
 const[servicos,setServicos]=useState([]);
 const[loading,setLoading]=useState(true);
 const[filters,setFilters]=useState({dataInicio:'',dataFim:'',servico_id:'todos'});

 const invalidPeriod=!!(filters.dataInicio&&filters.dataFim&&filters.dataInicio>filters.dataFim);

 const fetchData=useCallback(async()=>{
  if(!organizationId){
   setData([]);
   setServicos([]);
   setLoading(false);
   return;
  }

  setLoading(true);
  try{
   const[a,b]=await Promise.all([
    supabase.from('lm_lanc_servicos')
     .select('*,lm_servicos(servico)')
     .eq('organizacao_id',organizationId),
    supabase.from('lm_servicos')
     .select('id,servico')
     .eq('organizacao_id',organizationId)
     .order('servico',{ascending:true})
   ]);

   if(a.error)throw a.error;
   if(b.error)throw b.error;

   const sorted=(a.data||[]).sort((x,y)=>{
    const dateCompare=dateKey(y.data).localeCompare(dateKey(x.data));
    return dateCompare||String(x.lm_servicos?.servico||'').localeCompare(String(y.lm_servicos?.servico||''));
   });

   setData(sorted);
   setServicos(b.data||[]);
  }catch(e){
   console.error('Erro no relatório de serviços:',e);
   toast({
    title:'Erro ao carregar relatório',
    description:e.message||'Não foi possível buscar os serviços.',
    variant:'destructive'
   });
  }finally{
   setLoading(false);
  }
 },[organizationId,toast]);

 useEffect(()=>{
  fetchData();
  if(!organizationId)return;

  const channel=supabase.channel(`relatorio_servicos_${organizationId}`)
   .on('postgres_changes',{
    event:'*',
    schema:'public',
    table:'lm_lanc_servicos',
    filter:`organizacao_id=eq.${organizationId}`
   },fetchData)
   .subscribe();

  return()=>supabase.removeChannel(channel);
 },[organizationId,fetchData]);

 const filtered=useMemo(()=>{
  if(invalidPeriod)return[];

  return data.filter(x=>{
   const d=dateKey(x.data);

   if(filters.dataInicio&&(!d||d<filters.dataInicio))return false;
   if(filters.dataFim&&(!d||d>filters.dataFim))return false;
   if(filters.servico_id!=='todos'&&String(x.servico_id)!==String(filters.servico_id))return false;

   return true;
  });
 },[data,filters,invalidPeriod]);

 const totals=useMemo(()=>{
  const total=filtered.reduce((s,x)=>s+Number(x.valor||0),0);
  return{
   quantidade:filtered.length,
   total,
   media:filtered.length?total/filtered.length:0
  };
 },[filtered]);

 const setFilter=(key,value)=>setFilters(p=>({...p,[key]:value}));
 const clear=()=>setFilters({dataInicio:'',dataFim:'',servico_id:'todos'});

 const exportData=()=>{
  if(!filtered.length){
   toast({title:'Sem dados',description:'Não há serviços para exportar com os filtros atuais.',variant:'destructive'});
   return;
  }

  const rows=[
   ['Serviço','Data','Valor'],
   ...filtered.map(x=>[
    x.lm_servicos?.servico||'Não informado',
    dateBR(x.data),
    Number(x.valor||0).toFixed(2).replace('.',',')
   ])
  ];

  const csv='\uFEFF'+rows.map(row=>row.map(csvCell).join(';')).join('\r\n');
  const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'});
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;
  link.download=`Relatorio_Servicos_${todaySP()}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);

  toast({title:'Exportação concluída',description:`${filtered.length} lançamento(s) exportado(s).`});
 };

 const Stat=({title,value,Icon,color,isMoney=false})=>(
  <Card className="border-cyan-500/20 bg-card/80">
   <CardContent className="flex items-center justify-between gap-3 p-4">
    <div>
     <p className="text-xs uppercase tracking-wider text-muted-foreground">{title}</p>
     <p className={`mt-1 text-xl font-bold ${color}`}>{isMoney?money(value):value}</p>
    </div>
    <Icon className={`h-6 w-6 ${color}`}/>
   </CardContent>
  </Card>
 );

 return(
  <motion.div initial={{opacity:0,y:16}} animate={{opacity:1,y:0}} className="dark-lm-impressoes space-y-5 py-5">

   <Card className="border-cyan-500/20 bg-card/80">
    <CardContent className="flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-center">
     <div className="flex items-start gap-3">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-cyan-500/25 bg-cyan-500/10">
       <FileSearch className="h-6 w-6 text-cyan-400"/>
      </div>
      <div>
       <p className="text-xs font-semibold uppercase tracking-[.2em] text-cyan-400">Relatórios • LM Impressões</p>
       <h1 className="mt-1 text-2xl font-bold">Relatório de Serviços</h1>
       <p className="mt-1 text-sm text-muted-foreground">Consulte, filtre e exporte os serviços lançados.</p>
      </div>
     </div>

     <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={fetchData} disabled={loading} className="border-cyan-500/40 text-cyan-400">
       <RefreshCw className={`mr-2 h-4 w-4 ${loading?'animate-spin':''}`}/>Atualizar
      </Button>
      <Button variant="outline" onClick={exportData} disabled={loading||!filtered.length||invalidPeriod} className="border-cyan-500/40 text-cyan-400">
       <Download className="mr-2 h-4 w-4"/>Exportar CSV
      </Button>
     </div>
    </CardContent>
   </Card>

   <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
    <Stat title="Serviços lançados" value={totals.quantidade} Icon={Receipt} color="text-cyan-400"/>
    <Stat title="Valor médio" value={totals.media} Icon={Calculator} color="text-amber-400" isMoney/>
    <Stat title="Total de serviços" value={totals.total} Icon={TrendingUp} color="text-emerald-400" isMoney/>
   </div>

   <Card className="border-cyan-500/20 bg-card/80">
    <CardHeader>
     <CardTitle className="flex items-center gap-2 text-base">
      <Filter className="h-5 w-5 text-cyan-400"/>Filtros
     </CardTitle>
     <CardDescription>Os resultados e os totais acompanham os filtros selecionados.</CardDescription>
    </CardHeader>
    <CardContent>
     <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className="space-y-2">
       <Label>Data inicial</Label>
       <Input type="date" value={filters.dataInicio} onChange={e=>setFilter('dataInicio',e.target.value)}/>
      </div>
      <div className="space-y-2">
       <Label>Data final</Label>
       <Input type="date" value={filters.dataFim} onChange={e=>setFilter('dataFim',e.target.value)}/>
      </div>
      <div className="space-y-2">
       <Label>Tipo de serviço</Label>
       <Select value={filters.servico_id} onValueChange={v=>setFilter('servico_id',v)}>
        <SelectTrigger><SelectValue placeholder="Todos os serviços"/></SelectTrigger>
        <SelectContent>
         <ScrollArea className="h-48">
          <SelectItem value="todos">Todos os serviços</SelectItem>
          {servicos.map(x=><SelectItem key={x.id} value={String(x.id)}>{x.servico}</SelectItem>)}
         </ScrollArea>
        </SelectContent>
       </Select>
      </div>
      <div className="flex items-end">
       <Button variant="outline" onClick={clear} className="w-full">
        <RotateCcw className="mr-2 h-4 w-4"/>Limpar filtros
       </Button>
      </div>
     </div>
     {invalidPeriod&&<p className="mt-3 text-sm text-red-400">A data inicial deve ser anterior ou igual à data final.</p>}
    </CardContent>
   </Card>

   <Card className="overflow-hidden border-cyan-500/20 bg-card/80">
    <CardHeader className="border-b border-cyan-500/10">
     <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
       <CardTitle className="text-lg">Resultados</CardTitle>
       <CardDescription>Serviços lançados, organizados por data mais recente.</CardDescription>
      </div>
      <Badge variant="outline" className="border-cyan-500/30 text-cyan-400">{filtered.length} registro(s)</Badge>
     </div>
    </CardHeader>

    <CardContent className="p-0">
     <ScrollArea className="w-full">
      <div className="overflow-x-auto">
       <Table>
        <TableHeader className="bg-secondary/70">
         <TableRow>
          <TableHead>Serviço</TableHead>
          <TableHead>Data</TableHead>
          <TableHead className="text-right">Valor</TableHead>
         </TableRow>
        </TableHeader>
        <TableBody>
         {loading?
          <TableRow>
           <TableCell colSpan={3} className="py-12 text-center text-muted-foreground">
            <Loader2 className="mx-auto mb-2 h-6 w-6 animate-spin text-cyan-400"/>Carregando serviços...
           </TableCell>
          </TableRow>
         :!organizationId?
          <TableRow>
           <TableCell colSpan={3} className="py-12 text-center text-muted-foreground">Selecione uma organização para consultar os serviços.</TableCell>
          </TableRow>
         :invalidPeriod?
          <TableRow>
           <TableCell colSpan={3} className="py-10 text-center text-red-400">Corrija o período selecionado.</TableCell>
          </TableRow>
         :!filtered.length?
          <TableRow>
           <TableCell colSpan={3} className="py-12 text-center text-muted-foreground">
            <FileSearch className="mx-auto mb-2 h-10 w-10 opacity-50"/>Nenhum serviço encontrado para os filtros aplicados.
           </TableCell>
          </TableRow>
         :filtered.map(x=>(
          <TableRow key={x.id} className="hover:bg-cyan-500/5">
           <TableCell className="font-medium">{x.lm_servicos?.servico||'Não informado'}</TableCell>
           <TableCell className="whitespace-nowrap">{dateBR(x.data)}</TableCell>
           <TableCell className="whitespace-nowrap text-right font-semibold text-emerald-400">{money(x.valor)}</TableCell>
          </TableRow>
         ))}
         {!loading&&!invalidPeriod&&filtered.length>0&&(
          <TableRow className="bg-muted/30 font-bold">
           <TableCell colSpan={2} className="text-right">Total:</TableCell>
           <TableCell className="whitespace-nowrap text-right text-emerald-400">{money(totals.total)}</TableCell>
          </TableRow>
         )}
        </TableBody>
       </Table>
      </div>
     </ScrollArea>
    </CardContent>
   </Card>
  </motion.div>
 );
}
