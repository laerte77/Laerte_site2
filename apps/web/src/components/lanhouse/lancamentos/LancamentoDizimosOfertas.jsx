import React,{useState,useEffect,useCallback,useMemo,useRef}from'react';
import{Plus,Edit,Trash2,Search,Download,RotateCcw,DollarSign}from'lucide-react';
import{getMonth,getYear}from'date-fns';
import{Button}from'@/components/ui/button';
import{Input}from'@/components/ui/input';
import{Label}from'@/components/ui/label';
import{Card,CardContent}from'@/components/ui/card';
import{Select,SelectContent,SelectItem,SelectTrigger,SelectValue}from'@/components/ui/select';
import{Table,TableBody,TableCell,TableHead,TableHeader,TableRow}from'@/components/ui/table';
import{ScrollArea}from'@/components/ui/scroll-area';
import{Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter}from'@/components/ui/dialog';
import{AlertDialog,AlertDialogAction,AlertDialogCancel,AlertDialogContent,AlertDialogDescription,AlertDialogFooter,AlertDialogHeader,AlertDialogTitle,AlertDialogTrigger}from'@/components/ui/alert-dialog';
import{supabase}from'@/lib/customSupabaseClient';
import{useAuth}from'@/contexts/SupabaseAuthContext';
import{getAccessibleDataQuery}from'@/lib/dataAccessUtils';
import{useToast}from'@/components/ui/use-toast';
import*as XLSX from'xlsx';

const meses=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const C='hsl(var(--neon-lanhouse))';
const BRL=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:2});
const tipos=['DÍZIMO','OFERTA','VOTO'];
const hojeSP=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));return`${p.year}-${p.month}-${p.day}`};
const dataCivil=v=>String(v||'').slice(0,10);
const dataBR=v=>{const p=dataCivil(v).split('-');return p.length===3?`${p[2]}/${p[1]}/${p[0]}`:'—'};

export default function LancamentoDizimosOfertas(){
 const{toast}=useToast();
 const{user,isAdmin,activeOrganization,organizationLoading}=useAuth();
 const organizationId=activeOrganization?.id||null;
 const mounted=useRef(true);
 const[lancamentos,setLancamentos]=useState([]);
 const[loading,setLoading]=useState(true);
 const[search,setSearch]=useState('');
 const[month,setMonth]=useState(String(new Date().toLocaleString('en-US',{timeZone:'America/Sao_Paulo',month:'numeric'})-1));
 const[year,setYear]=useState(String(Number(hojeSP().slice(0,4))));
 const[dialogOpen,setDialogOpen]=useState(false);
 const[exportOpen,setExportOpen]=useState(false);
 const[current,setCurrent]=useState(null);
 const[exportFilters,setExportFilters]=useState({month:Number(month),year:Number(year)});
 const initial={data:hojeSP(),valor:'',tipo_movimento:''};
 const[form,setForm]=useState(initial);

 const fetchData=useCallback(async()=>{
  if(organizationLoading)return;
  if(!user?.id||!organizationId){if(mounted.current){setLancamentos([]);setLoading(false)}return}
  setLoading(true);
  try{
   const{data,error}=await getAccessibleDataQuery(user.id,isAdmin,'lm_dizimos_ofertas','*',organizationId).order('data',{ascending:false});
   if(error)throw error;
   if(mounted.current)setLancamentos(data||[]);
  }catch(e){
   if(mounted.current)toast({title:'Erro',description:e.message||'Não foi possível carregar os lançamentos.',variant:'destructive'});
  }finally{if(mounted.current)setLoading(false)}
 },[user?.id,isAdmin,organizationId,organizationLoading,toast]);

 useEffect(()=>{
  mounted.current=true;
  fetchData();
  if(!user?.id||!organizationId||organizationLoading)return;
  const ch=supabase.channel('lm_dizimos_ofertas_'+organizationId).on('postgres_changes',{event:'*',schema:'public',table:'lm_dizimos_ofertas',filter:'organizacao_id=eq.'+organizationId},fetchData).subscribe();
  return()=>{mounted.current=false;supabase.removeChannel(ch)};
 },[user?.id,organizationId,organizationLoading,fetchData]);

 const years=useMemo(()=>[...new Set([...lancamentos.map(x=>Number(dataCivil(x.data).slice(0,4))).filter(Boolean),Number(hojeSP().slice(0,4))])].sort((a,b)=>b-a),[lancamentos]);

 const filtered=useMemo(()=>lancamentos.filter(x=>
  (year==='all'||String(Number(dataCivil(x.data).slice(0,4)))===year)&&
  (month==='all'||String(Number(dataCivil(x.data).slice(5,7))-1)===month)&&
  (!search||String(x.tipo_movimento||'').toLowerCase().includes(search.toLowerCase()))
 ),[lancamentos,year,month,search]);

 const total=filtered.reduce((s,x)=>s+Number(x.valor||0),0);

 const openDialog=item=>{
  if(organizationLoading||!organizationId){toast({title:'Organização não disponível',description:'Aguarde o carregamento ou selecione uma organização.',variant:'destructive'});return}
  if(item){
   if(item.organizacao_id!==organizationId){toast({title:'Registro de outra organização',description:'Não é possível editar este lançamento.',variant:'destructive'});return}
   setCurrent(item);
   setForm({data:dataCivil(item.data),valor:item.valor??'',tipo_movimento:item.tipo_movimento||''});
  }else{setCurrent(null);setForm({...initial,data:hojeSP()})}
  setDialogOpen(true);
 };

 const closeDialog=()=>{
  setDialogOpen(false);setCurrent(null);setForm({...initial,data:hojeSP()});
 };

 const save=async e=>{
  e.preventDefault();
  if(!user?.id||!organizationId||organizationLoading){toast({title:'Organização não disponível',description:'Aguarde a seleção da organização.',variant:'destructive'});return}
  if(!form.data||!Number.isFinite(Number(form.valor))||Number(form.valor)<=0||!form.tipo_movimento){toast({title:'Atenção',description:'Preencha todos os campos.',variant:'destructive'});return}
  try{
   const payload={data:form.data,valor:Number(form.valor),tipo_movimento:form.tipo_movimento,user_id:user.id,organizacao_id:organizationId};
   let q;
   if(current){
    if(current.organizacao_id!==organizationId)throw new Error('O lançamento não pertence à organização ativa.');
    q=supabase.from('lm_dizimos_ofertas').update(payload).eq('id',current.id).eq('organizacao_id',organizationId);
   }else q=supabase.from('lm_dizimos_ofertas').insert(payload);
   const{error}=await q;
   if(error)throw error;
   toast({title:'Sucesso',description:current?'Lançamento atualizado.':'Lançamento registrado.'});
   closeDialog();
   await fetchData();
  }catch(e){toast({title:'Erro ao salvar',description:e.message||'Não foi possível salvar.',variant:'destructive'})}
 };

 const remove=async id=>{
  if(!user?.id||!organizationId||organizationLoading)return;
  try{
   const{error}=await supabase.from('lm_dizimos_ofertas').delete().eq('id',id).eq('organizacao_id',organizationId);
   if(error)throw error;
   toast({title:'Removido',description:'Lançamento excluído com sucesso.'});
   await fetchData();
  }catch(e){toast({title:'Erro',description:e.message||'Não foi possível excluir.',variant:'destructive'})}
 };

 const exportar=()=>{
  const dados=lancamentos.filter(x=>{const d=dataCivil(x.data);return Number(d.slice(5,7))-1===exportFilters.month&&Number(d.slice(0,4))===exportFilters.year});
  if(!dados.length){toast({title:'Sem dados',description:'Não há registros para o período.',variant:'destructive'});return}
  const data=dados.map(x=>({DATA:dataBR(x.data),TIPO:x.tipo_movimento,VALOR:Number(x.valor||0)}));
  const ws=XLSX.utils.json_to_sheet(data),wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,ws,'Dízimos e Ofertas');
  XLSX.writeFile(wb,`Dizimos_Ofertas_LM_${meses[exportFilters.month]}_${exportFilters.year}.xlsx`);
  setExportOpen(false);
 };

 return(
  <motion.div initial={{opacity:0,y:20}} animate={{opacity:1,y:0}} className="space-y-5">
   <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
    <div><p className="text-xs font-semibold uppercase tracking-[.2em]" style={{color:C}}>LM Impressões</p><h1 className="mt-1 text-2xl font-bold">Dízimos e Ofertas</h1><p className="text-sm text-muted-foreground">Registre e acompanhe as contribuições.</p></div>
    <div className="flex flex-wrap gap-2">
     <Button variant="outline" onClick={()=>setExportOpen(true)}><Download className="mr-2 h-4 w-4"/>Exportar</Button>
     <Button onClick={()=>openDialog()} disabled={organizationLoading||!organizationId} className="text-white" style={{background:C}}><Plus className="mr-2 h-4 w-4"/>Novo Lançamento</Button>
    </div>
   </div>

   <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
    {[{l:'Registros',v:filtered.length},{l:'Total Filtrado',v:BRL.format(total)},{l:'Média',v:BRL.format(filtered.length?total/filtered.length:0)}].map(x=><Card key={x.l} className="border-border bg-card"><CardContent className="flex items-center justify-between p-4"><div><p className="text-xs uppercase tracking-wider text-muted-foreground">{x.l}</p><p className="mt-1 text-xl font-bold" style={{color:C}}>{x.v}</p></div><DollarSign className="h-5 w-5" style={{color:C}}/></CardContent></Card>)}
   </div>

   <Card className="border-border bg-card"><CardContent className="p-4">
    <div className="flex flex-col gap-3 xl:flex-row">
     <div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/><Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar por tipo..." className="h-10 pl-9"/></div>
     <div className="flex flex-wrap gap-2">
      <Select value={month} onValueChange={setMonth}><SelectTrigger className="w-[140px]"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">Todos os meses</SelectItem>{meses.map((m,i)=><SelectItem key={i} value={String(i)}>{m}</SelectItem>)}</SelectContent></Select>
      <Select value={year} onValueChange={setYear}><SelectTrigger className="w-[110px]"><SelectValue/></SelectTrigger><SelectContent>{years.map(y=><SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent></Select>
      <Button variant="outline" onClick={()=>{setSearch('');setMonth(String(Number(hojeSP().slice(5,7))-1));setYear(hojeSP().slice(0,4))}}><RotateCcw className="mr-2 h-4 w-4"/>Limpar</Button>
     </div>
    </div>
   </CardContent></Card>

   <Dialog open={exportOpen} onOpenChange={setExportOpen}>
    <DialogContent className="border-border bg-card sm:max-w-[430px]">
     <DialogHeader><DialogTitle>Exportar Dízimos e Ofertas</DialogTitle><DialogDescription>Selecione o período.</DialogDescription></DialogHeader>
     <div className="grid grid-cols-2 gap-4 py-4">
      <div><Label>Mês</Label><Select value={String(exportFilters.month)} onValueChange={v=>setExportFilters(p=>({...p,month:Number(v)}))}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{meses.map((m,i)=><SelectItem key={i} value={String(i)}>{m}</SelectItem>)}</SelectContent></Select></div>
      <div><Label>Ano</Label><Select value={String(exportFilters.year)} onValueChange={v=>setExportFilters(p=>({...p,year:Number(v)}))}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{years.map(y=><SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent></Select></div>
     </div>
     <DialogFooter><Button variant="outline" onClick={()=>setExportOpen(false)}>Cancelar</Button><Button onClick={exportar} className="text-white" style={{background:C}}>Exportar</Button></DialogFooter>
    </DialogContent>
   </Dialog>

   <Dialog open={dialogOpen} onOpenChange={o=>o?setDialogOpen(true):closeDialog()}>
    <DialogContent className="border-border bg-card sm:max-w-[500px]">
     <DialogHeader><DialogTitle style={{color:C}}>{current?'Editar':'Novo'} Lançamento</DialogTitle></DialogHeader>
     <form onSubmit={save} className="space-y-5 py-3">
      <div className="grid grid-cols-2 gap-4">
       <div><Label>Data</Label><Input type="date" value={form.data} onChange={e=>setForm(p=>({...p,data:e.target.value}))}/></div>
       <div><Label>Valor</Label><Input type="number" step="0.01" min="0" value={form.valor} onChange={e=>setForm(p=>({...p,valor:e.target.value}))}/></div>
      </div>
      <div><Label>Tipo</Label><Select value={form.tipo_movimento} onValueChange={v=>setForm(p=>({...p,tipo_movimento:v}))}><SelectTrigger><SelectValue placeholder="Selecione"/></SelectTrigger><SelectContent>{tipos.map(t=><SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent></Select></div>
      <DialogFooter><Button type="button" variant="outline" onClick={closeDialog}>Cancelar</Button><Button type="submit" className="text-white" style={{background:C}}>Salvar</Button></DialogFooter>
     </form>
    </DialogContent>
   </Dialog>

   <Card className="border-border bg-card"><CardContent className="p-0">
    <ScrollArea className="h-[500px]"><Table>
     <TableHeader className="sticky top-0 z-10 bg-secondary/70"><TableRow><TableHead>Data</TableHead><TableHead>Tipo</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-center">Ações</TableHead></TableRow></TableHeader>
     <TableBody>
      {loading?<TableRow><TableCell colSpan={4} className="py-12 text-center">Carregando...</TableCell></TableRow>:!filtered.length?<TableRow><TableCell colSpan={4} className="py-12 text-center text-muted-foreground"><DollarSign className="mx-auto mb-2 h-8 w-8"/>Nenhum lançamento encontrado.</TableCell></TableRow>:filtered.map(x=><TableRow key={x.id} className="hover:bg-muted/40">
       <TableCell>{dataBR(x.data)}</TableCell><TableCell className="font-medium">{x.tipo_movimento}</TableCell><TableCell className="text-right font-bold" style={{color:C}}>{BRL.format(Number(x.valor)||0)}</TableCell>
       <TableCell><div className="flex justify-center"><Button variant="ghost" size="icon" onClick={()=>openDialog(x)} style={{color:C}}><Edit className="h-4 w-4"/></Button>
        <AlertDialog><AlertDialogTrigger asChild><Button variant="ghost" size="icon" className="text-red-500"><Trash2 className="h-4 w-4"/></Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Excluir lançamento?</AlertDialogTitle><AlertDialogDescription>Essa ação não poderá ser desfeita.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={()=>remove(x.id)} className="bg-red-600">Excluir</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
       </div></TableCell>
      </TableRow>)}
     </TableBody>
    </Table></ScrollArea>
   </CardContent></Card>
  </motion.div>
 );
}

