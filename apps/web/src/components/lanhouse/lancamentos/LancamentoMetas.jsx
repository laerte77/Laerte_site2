import React,{useState,useEffect,useCallback,useMemo,useRef}from'react';
import{motion}from'framer-motion';
import{Plus,Edit,Trash2,Search,RotateCcw,CheckCircle,XCircle,Target,Loader2}from'lucide-react';
import{supabase}from'@/lib/customSupabaseClient';
import{useAuth}from'@/contexts/SupabaseAuthContext';
import{Button}from'@/components/ui/button';
import{Input}from'@/components/ui/input';
import{Label}from'@/components/ui/label';
import{Card,CardContent}from'@/components/ui/card';
import{Select,SelectContent,SelectItem,SelectTrigger,SelectValue}from'@/components/ui/select';
import{Table,TableBody,TableCell,TableHead,TableHeader,TableRow}from'@/components/ui/table';
import{Badge}from'@/components/ui/badge';
import{Dialog,DialogContent,DialogHeader,DialogTitle,DialogFooter}from'@/components/ui/dialog';
import{AlertDialog,AlertDialogAction,AlertDialogCancel,AlertDialogContent,AlertDialogDescription,AlertDialogFooter,AlertDialogHeader,AlertDialogTitle}from'@/components/ui/alert-dialog';
import{useToast}from'@/components/ui/use-toast';

const C='hsl(var(--neon-lanhouse))';
const BRL=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const meses=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

const hoje=()=>{
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
 return`${p.year}-${p.month}-${p.day}`;
};
const fmt=d=>{
 const v=String(d||'').slice(0,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return'—';
 const[y,m,day]=v.split('-');
 return`${day}/${m}/${y}`;
};
const dateYear=d=>Number(String(d||'').slice(0,4));
const dateMonth=d=>Number(String(d||'').slice(5,7))-1;

export default function LancamentoMetas(){
 const{user,activeOrganization}=useAuth();
 const{toast}=useToast();
 const organizationId=activeOrganization?.id;
 const mounted=useRef(true);

 const[metas,setMetas]=useState([]);
 const[loading,setLoading]=useState(true);
 const[search,setSearch]=useState('');
 const[month,setMonth]=useState(String(dateMonth(hoje())));
 const[year,setYear]=useState(String(dateYear(hoje())));
 const[dialogOpen,setDialogOpen]=useState(false);
 const[current,setCurrent]=useState(null);
 const[deleteId,setDeleteId]=useState(null);

 const initial={
  data_inicio:hoje(),
  data_fim:hoje(),
  descricao:'',
  valor_meta:'',
  valor_atingido:'',
  status:'nao_atingida'
 };
 const[form,setForm]=useState(initial);

 const fetchData=useCallback(async()=>{
  if(!organizationId){
   setMetas([]);
   setLoading(false);
   return;
  }

  setLoading(true);
  try{
   const{data,error}=await supabase
    .from('lm_lancamentos_metas')
    .select('*')
    .eq('organizacao_id',organizationId)
    .order('data_inicio',{ascending:false});

   if(error)throw error;
   if(mounted.current)setMetas(data||[]);
  }catch(e){
   if(mounted.current)toast({
    title:'Erro',
    description:e.message||'Não foi possível carregar as metas.',
    variant:'destructive'
   });
  }finally{
   if(mounted.current)setLoading(false);
  }
 },[organizationId,toast]);

 useEffect(()=>{
  mounted.current=true;
  fetchData();

  if(!organizationId)return;

  const channel=supabase.channel(`lm_metas_${organizationId}`)
   .on('postgres_changes',{
    event:'*',
    schema:'public',
    table:'lm_lancamentos_metas',
    filter:`organizacao_id=eq.${organizationId}`
   },fetchData)
   .subscribe();

  return()=>{
   mounted.current=false;
   supabase.removeChannel(channel);
  };
 },[organizationId,fetchData]);

 const years=useMemo(()=>[...new Set([
  ...metas.map(x=>dateYear(x.data_inicio)),
  dateYear(hoje())
 ].filter(Boolean))].sort((a,b)=>b-a),[metas]);

 const filtered=useMemo(()=>metas.filter(x=>{
  const texto=`${x.descricao||''} ${x.status||''}`.toLowerCase();

  return(
   (year==='all'||String(dateYear(x.data_inicio))===year)&&
   (month==='all'||String(dateMonth(x.data_inicio))===month)&&
   (!search||texto.includes(search.toLowerCase()))
  );
 }),[metas,year,month,search]);

 const totalMeta=filtered.reduce((s,x)=>s+Number(x.valor_meta||0),0);
 const totalAtingido=filtered.reduce((s,x)=>s+Number(x.valor_atingido||0),0);
 const atingidas=filtered.filter(x=>x.status==='atingida').length;

 const openDialog=item=>{
  if(item){
   setCurrent(item);
   setForm({
    data_inicio:item.data_inicio||hoje(),
    data_fim:item.data_fim||item.data_inicio||hoje(),
    descricao:item.descricao||'',
    valor_meta:item.valor_meta??'',
    valor_atingido:item.valor_atingido??0,
    status:item.status||'nao_atingida'
   });
  }else{
   setCurrent(null);
   setForm({...initial});
  }
  setDialogOpen(true);
 };

 const closeDialog=()=>{
  setDialogOpen(false);
  setCurrent(null);
  setForm({...initial});
 };

 const save=async e=>{
  e.preventDefault();

  if(!user||!organizationId){
   toast({title:'Atenção',description:'Selecione uma organização antes de salvar.',variant:'destructive'});
   return;
  }

  if(!form.data_inicio||!form.data_fim||!form.descricao.trim()||form.valor_meta===''){
   toast({title:'Atenção',description:'Preencha período, descrição e valor da meta.',variant:'destructive'});
   return;
  }

  if(form.data_fim<form.data_inicio){
   toast({title:'Período inválido',description:'A data final não pode ser anterior à data inicial.',variant:'destructive'});
   return;
  }

  if(Number(form.valor_meta)<0||Number(form.valor_atingido||0)<0){
   toast({title:'Valor inválido',description:'Os valores não podem ser negativos.',variant:'destructive'});
   return;
  }

  try{
   const payload={
    user_id:user.id,
    organizacao_id:organizationId,
    data_inicio:form.data_inicio,
    data_fim:form.data_fim,
    descricao:form.descricao.trim(),
    valor_meta:Number(form.valor_meta),
    valor_atingido:Number(form.valor_atingido||0),
    status:form.status
   };

   const q=current
    ?supabase.from('lm_lancamentos_metas')
      .update(payload)
      .eq('id',current.id)
      .eq('organizacao_id',organizationId)
    :supabase.from('lm_lancamentos_metas').insert(payload);

   const{error}=await q;
   if(error)throw error;

   toast({title:'Sucesso',description:current?'Meta atualizada.':'Meta cadastrada.'});
   await fetchData();
  }catch(e){
   toast({title:'Erro ao salvar',description:e.message||'Não foi possível salvar.',variant:'destructive'});
  }
 };

 const remove=async()=>{
  if(!deleteId||!organizationId)return;

  try{
   const{error}=await supabase
    .from('lm_lancamentos_metas')
    .delete()
    .eq('id',deleteId)
    .eq('organizacao_id',organizationId);

   if(error)throw error;

   toast({title:'Removida',description:'Meta excluída com sucesso.'});
   setDeleteId(null);
   await fetchData();
  }catch(e){
   toast({title:'Erro',description:e.message||'Não foi possível excluir.',variant:'destructive'});
  }
 };

 const clearFilters=()=>{
  setSearch('');
  setMonth(String(dateMonth(hoje())));
  setYear(String(dateYear(hoje())));
 };

 return(
  <motion.div initial={{opacity:0,y:20}} animate={{opacity:1,y:0}} className="space-y-5">

   <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
    <div>
     <p className="text-xs font-semibold uppercase tracking-[.2em]" style={{color:C}}>LM Impressões</p>
     <div className="mt-1 flex items-center gap-2">
      <Target className="h-6 w-6" style={{color:C}}/>
      <h1 className="text-2xl font-bold">Metas</h1>
     </div>
     <p className="mt-1 text-sm text-muted-foreground">Cadastre e acompanhe suas metas financeiras.</p>
    </div>
    <Button onClick={()=>openDialog()} className="text-slate-950" style={{background:C}}>
     <Plus className="mr-2 h-4 w-4"/>Nova Meta
    </Button>
   </div>

   <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    <Card><CardContent className="p-4"><p className="text-xs uppercase tracking-wider text-muted-foreground">Registros</p><p className="mt-1 text-xl font-bold" style={{color:C}}>{filtered.length}</p></CardContent></Card>
    <Card><CardContent className="p-4"><p className="text-xs uppercase tracking-wider text-muted-foreground">Valor Meta</p><p className="mt-1 text-xl font-bold" style={{color:C}}>{BRL.format(totalMeta)}</p></CardContent></Card>
    <Card><CardContent className="p-4"><p className="text-xs uppercase tracking-wider text-muted-foreground">Valor Atingido</p><p className="mt-1 text-xl font-bold text-green-400">{BRL.format(totalAtingido)}</p></CardContent></Card>
    <Card><CardContent className="p-4"><p className="text-xs uppercase tracking-wider text-muted-foreground">Atingidas</p><p className="mt-1 text-xl font-bold text-green-400">{atingidas}</p></CardContent></Card>
   </div>

   <Card>
    <CardContent className="p-4">
     <div className="flex flex-col gap-3 xl:flex-row">
      <div className="relative flex-1">
       <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
       <Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar meta ou status..." className="h-11 pl-9"/>
      </div>
      <div className="flex flex-wrap gap-2">
       <Select value={month} onValueChange={setMonth}>
        <SelectTrigger className="w-[145px]"><SelectValue/></SelectTrigger>
        <SelectContent>
         <SelectItem value="all">Todos os meses</SelectItem>
         {meses.map((m,i)=><SelectItem key={i} value={String(i)}>{m}</SelectItem>)}
        </SelectContent>
       </Select>
       <Select value={year} onValueChange={setYear}>
        <SelectTrigger className="w-[110px]"><SelectValue/></SelectTrigger>
        <SelectContent>
         <SelectItem value="all">Todos os anos</SelectItem>
         {years.map(y=><SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
        </SelectContent>
       </Select>
       <Button variant="outline" onClick={clearFilters}>
        <RotateCcw className="mr-2 h-4 w-4"/>Limpar
       </Button>
      </div>
     </div>
    </CardContent>
   </Card>

   <Card className="overflow-hidden">
    <CardContent className="p-0">
     <div className="overflow-x-auto">
      <Table>
       <TableHeader className="bg-secondary/70">
        <TableRow>
         <TableHead>Período</TableHead>
         <TableHead>Meta</TableHead>
         <TableHead className="text-right">Valor Meta</TableHead>
         <TableHead className="text-right">Atingido</TableHead>
         <TableHead className="text-center">Progresso</TableHead>
         <TableHead className="text-center">Status</TableHead>
         <TableHead className="text-right">Ações</TableHead>
        </TableRow>
       </TableHeader>
       <TableBody>
        {loading?
         <TableRow><TableCell colSpan={7} className="py-12 text-center"><Loader2 className="mx-auto h-6 w-6 animate-spin" style={{color:C}/></TableCell></TableRow>
        :!organizationId?
         <TableRow><TableCell colSpan={7} className="py-12 text-center text-muted-foreground">Selecione uma organização.</TableCell></TableRow>
        :!filtered.length?
         <TableRow><TableCell colSpan={7} className="py-12 text-center text-muted-foreground">Nenhuma meta encontrada.</TableCell></TableRow>
        :filtered.map(x=>{
         const percentual=x.valor_meta>0?Math.round(Number(x.valor_atingido||0)/Number(x.valor_meta)*100):0;
         const atingida=x.status==='atingida';

         return(
          <TableRow key={x.id} className="hover:bg-muted/40">
           <TableCell className="font-medium">
            <div>{fmt(x.data_inicio)}</div>
            <div className="text-xs text-muted-foreground">até {fmt(x.data_fim)}</div>
           </TableCell>
           <TableCell className="font-semibold">{x.descricao}</TableCell>
           <TableCell className="text-right">{BRL.format(Number(x.valor_meta)||0)}</TableCell>
           <TableCell className="text-right font-semibold">{BRL.format(Number(x.valor_atingido)||0)}</TableCell>
           <TableCell>
            <div className="flex items-center justify-center gap-2">
             <div className="h-2 w-20 overflow-hidden rounded-full bg-secondary">
              <div className="h-full" style={{width:`${Math.min(percentual,100)}%`,background:C}}/>
             </div>
             <span className="text-xs">{percentual}%</span>
            </div>
           </TableCell>
           <TableCell className="text-center">
            <Badge variant="outline" className={atingida?'border-green-500/30 bg-green-500/10 text-green-400':'border-orange-500/30 bg-orange-500/10 text-orange-400'}>
             {atingida?<CheckCircle className="mr-1 h-3 w-3"/>:<XCircle className="mr-1 h-3 w-3"/>}
             {atingida?'Atingida':'Não Atingida'}
            </Badge>
           </TableCell>
           <TableCell>
            <div className="flex justify-end gap-1">
             <Button variant="ghost" size="icon" onClick={()=>openDialog(x)} style={{color:C}}><Edit className="h-4 w-4"/></Button>
             <Button variant="ghost" size="icon" onClick={()=>setDeleteId(x.id)} className="text-red-400"><Trash2 className="h-4 w-4"/></Button>
            </div>
           </TableCell>
          </TableRow>
         );
        })}
       </TableBody>
      </Table>
     </div>
    </CardContent>
   </Card>

   <Dialog open={dialogOpen} onOpenChange={o=>o?setDialogOpen(true):closeDialog()}>
    <DialogContent className="bg-card border-border sm:max-w-[560px]" onInteractOutside={e=>e.preventDefault()}>
     <DialogHeader>
      <DialogTitle style={{color:C}}>{current?'Editar Meta':'Nova Meta'}</DialogTitle>
     </DialogHeader>
     <form onSubmit={save} className="space-y-5 py-3">
      <div className="grid gap-4 sm:grid-cols-2">
       <div className="space-y-2">
        <Label>Data Inicial *</Label>
        <Input type="date" value={form.data_inicio} onChange={e=>setForm(p=>({...p,data_inicio:e.target.value}))}/>
       </div>
       <div className="space-y-2">
        <Label>Data Final *</Label>
        <Input type="date" value={form.data_fim} onChange={e=>setForm(p=>({...p,data_fim:e.target.value}))}/>
       </div>
      </div>
      <div className="space-y-2">
       <Label>Descrição da Meta *</Label>
       <Input value={form.descricao} onChange={e=>setForm(p=>({...p,descricao:e.target.value}))} placeholder="Ex.: Faturamento mensal"/>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
       <div className="space-y-2">
        <Label>Valor da Meta *</Label>
        <Input type="number" step="0.01" min="0" value={form.valor_meta} onChange={e=>setForm(p=>({...p,valor_meta:e.target.value}))}/>
       </div>
       <div className="space-y-2">
        <Label>Valor Atingido</Label>
        <Input type="number" step="0.01" min="0" value={form.valor_atingido} onChange={e=>setForm(p=>({...p,valor_atingido:e.target.value}))}/>
       </div>
      </div>
      <div className="space-y-2">
       <Label>Status</Label>
       <Select value={form.status} onValueChange={v=>setForm(p=>({...p,status:v}))}>
        <SelectTrigger><SelectValue/></SelectTrigger>
        <SelectContent>
         <SelectItem value="atingida">Atingida</SelectItem>
         <SelectItem value="nao_atingida">Não Atingida</SelectItem>
        </SelectContent>
       </Select>
      </div>
      <DialogFooter>
       <Button type="button" variant="outline" onClick={closeDialog}>Cancelar</Button>
       <Button type="submit" className="text-slate-950" style={{background:C}}>
        {current?'Salvar Alterações':'Salvar Meta'}
       </Button>
      </DialogFooter>
     </form>
    </DialogContent>
   </Dialog>

   <AlertDialog open={!!deleteId} onOpenChange={v=>{if(!v)setDeleteId(null)}}>
    <AlertDialogContent className="bg-card border-border">
     <AlertDialogHeader>
      <AlertDialogTitle>Excluir meta?</AlertDialogTitle>
      <AlertDialogDescription>Essa ação não poderá ser desfeita.</AlertDialogDescription>
     </AlertDialogHeader>
     <AlertDialogFooter>
      <AlertDialogCancel>Cancelar</AlertDialogCancel>
      <AlertDialogAction onClick={remove} className="bg-red-600 text-white hover:bg-red-700">Excluir</AlertDialogAction>
     </AlertDialogFooter>
    </AlertDialogContent>
   </AlertDialog>
  </motion.div>
 );
}
