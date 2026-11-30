import React,{useState,useEffect,useCallback,useMemo}from'react';
import{Receipt,Search,RefreshCw,FileSpreadsheet,FileText,Printer,Loader2,SlidersHorizontal,ChevronDown}from'lucide-react';
import{Button}from'@/components/ui/button';
import{Input}from'@/components/ui/input';
import{Card,CardContent,CardHeader,CardTitle}from'@/components/ui/card';
import{useToast}from'@/components/ui/use-toast';
import{supabase}from'@/lib/customSupabaseClient';
import{useAuth}from'@/contexts/SupabaseAuthContext';
import jsPDF from'jspdf';
import autoTable from'jspdf-autotable';
import * as XLSX from'xlsx';

const GREEN='hsl(var(--neon-comercial))';
const CATEGORIAS=['Fixa','Variável','Operacional','Custo','Investimento','Administrativa','Manutenção','Outras'];
const MESES=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const money=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const brDate=v=>v?new Date(`${v}T12:00:00`).toLocaleDateString('pt-BR'):'—';
const INITIAL={inicio:'',fim:'',mes:'',ano:'',fornecedor:'',tipo:'',categoria:''};

export default function ConsultaDespesasComercial(){
 const{user}=useAuth();
 const{toast}=useToast();
 const[rows,setRows]=useState([]);
 const[tipos,setTipos]=useState([]);
 const[fornecedores,setFornecedores]=useState([]);
 const[loading,setLoading]=useState(true);
 const[avancados,setAvancados]=useState(false);
 const[filters,setFilters]=useState(INITIAL);
 const[aplicados,setAplicados]=useState(INITIAL);

 const set=(k,v)=>setFilters(old=>({...old,[k]:v}));
 const anos=useMemo(()=>Array.from({length:8},(_,i)=>String(new Date().getFullYear()-5+i)),[]);

 const carregar=useCallback(async()=>{
  if(!user){setRows([]);setTipos([]);setFornecedores([]);setLoading(false);return}
  setLoading(true);
  const[t,f]=await Promise.all([
   supabase.from('comercial_tipos_despesas').select('id,nome,categoria').eq('user_id',user.id).order('nome'),
   supabase.from('comercial_fornecedores').select('id,nome').eq('user_id',user.id).order('nome')
  ]);
  if(t.error||f.error){
   toast({title:'Erro ao carregar filtros',description:(t.error||f.error).message,variant:'destructive'});
   setLoading(false);
   return;
  }
  setTipos(t.data||[]);
  setFornecedores(f.data||[]);
  setLoading(false);
 },[user,toast]);

 const consultar=useCallback(async()=>{
  if(!user){setRows([]);setLoading(false);return}
  if(aplicados.inicio&&aplicados.fim&&aplicados.inicio>aplicados.fim){
   toast({title:'Período inválido',description:'A data inicial não pode ser posterior à data final.',variant:'destructive'});
   return;
  }
  if(!aplicados.inicio&&!aplicados.fim&&aplicados.mes&&!aplicados.ano){
   toast({title:'Selecione o ano',description:'Para consultar um mês específico, informe também o ano.',variant:'destructive'});
   return;
  }
  setLoading(true);
  let q=supabase.from('comercial_despesas').select('*').eq('user_id',user.id).order('data_despesa',{ascending:false}).limit(2000);
  if(aplicados.fornecedor)q=q.eq('fornecedor_id',aplicados.fornecedor);
  if(aplicados.tipo)q=q.eq('tipo_despesa_id',aplicados.tipo);
  if(aplicados.inicio)q=q.gte('data_despesa',aplicados.inicio);
  if(aplicados.fim)q=q.lte('data_despesa',aplicados.fim);
  if(!aplicados.inicio&&!aplicados.fim&&aplicados.mes&&aplicados.ano){
   const ultimo=new Date(Number(aplicados.ano),Number(aplicados.mes),0).getDate();
   q=q.gte('data_despesa',`${aplicados.ano}-${aplicados.mes}-01`).lte('data_despesa',`${aplicados.ano}-${aplicados.mes}-${String(ultimo).padStart(2,'0')}`);
  }else if(!aplicados.inicio&&!aplicados.fim&&aplicados.ano){
   q=q.gte('data_despesa',`${aplicados.ano}-01-01`).lte('data_despesa',`${aplicados.ano}-12-31`);
  }
  const{data,error}=await q;
  if(error){
   toast({title:'Erro na consulta',description:error.message,variant:'destructive'});
   setLoading(false);
   return;
  }
  const lista=data||[];
  const filtrados=aplicados.categoria?lista.filter(r=>tipos.find(t=>t.id===r.tipo_despesa_id)?.categoria===aplicados.categoria):lista;
  setRows(filtrados);
  setLoading(false);
 },[user,aplicados,tipos,toast]);

 useEffect(()=>{carregar()},[carregar]);
 useEffect(()=>{if(user)consultar()},[user]);

 const tipoPorId=id=>tipos.find(t=>t.id===id);
 const tipoNome=id=>tipoPorId(id)?.nome||'Não informado';
 const categoriaNome=id=>tipoPorId(id)?.categoria||'—';
 const fornecedorNome=id=>fornecedores.find(f=>f.id===id)?.nome||'—';
 const total=useMemo(()=>rows.reduce((s,r)=>s+Number(r.valor||0),0),[rows]);

 const exportData=rows.map(r=>({
  Data:brDate(r.data_despesa),
  Valor:Number(r.valor||0),
  Tipo:tipoNome(r.tipo_despesa_id)==='Não informado'?r.descricao:tipoNome(r.tipo_despesa_id),
  Categoria:categoriaNome(r.tipo_despesa_id),
  Fornecedor:fornecedorNome(r.fornecedor_id),
  'Forma de pagamento':r.forma_pagamento||'',
  Status:'Pago',
  Observações:r.observacoes||''
 }));

 const exportExcel=()=>{
  if(!rows.length)return toast({title:'Sem dados para exportar',variant:'destructive'});
  const ws=XLSX.utils.json_to_sheet(exportData);
  ws['!cols']=[{wch:14},{wch:16},{wch:24},{wch:20},{wch:26},{wch:22},{wch:16},{wch:40}];
  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,ws,'Despesas');
  XLSX.writeFile(wb,'consulta_de_despesas.xlsx');
 };

 const exportPDF=()=>{
  if(!rows.length)return toast({title:'Sem dados para exportar',variant:'destructive'});
  const doc=new jsPDF({orientation:'landscape',unit:'mm',format:'a4'});
  doc.setFontSize(17);
  doc.text('CONSULTA DE DESPESAS',14,17);
  doc.setFontSize(9);
  doc.text(`Registros: ${rows.length} | Total: ${money(total)}`,14,24);
  autoTable(doc,{
   startY:30,
   head:[['Data','Valor','Tipo','Categoria','Fornecedor','Pagamento','Status','Observações']],
   body:exportData.map(r=>[r.Data,money(r.Valor),r.Tipo,r.Categoria,r.Fornecedor,r['Forma de pagamento'],r.Status,r.Observações]),
   styles:{fontSize:7,cellPadding:2,overflow:'linebreak'},
   headStyles:{fillColor:[30,45,32],textColor:[255,255,255]}
  });
  doc.save('consulta_de_despesas.pdf');
 };

 const imprimir=()=>{
  if(!rows.length)return toast({title:'Sem dados para imprimir',variant:'destructive'});
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
  const htmlRows=exportData.map(r=>`<tr><td>${esc(r.Data)}</td><td>${esc(money(r.Valor))}</td><td>${esc(r.Tipo)}</td><td>${esc(r.Categoria)}</td><td>${esc(r.Fornecedor)}</td><td>${esc(r['Forma de pagamento'])}</td><td>${esc(r.Status)}</td><td>${esc(r.Observações)}</td></tr>`).join('');
  const win=window.open('','_blank');
  if(!win)return toast({title:'Impressão bloqueada',description:'Permita a abertura de janelas para imprimir.',variant:'destructive'});
  win.document.write(`<html><head><title>Consulta de Despesas</title><style>body{font-family:Arial;padding:20px;color:#222}table{width:100%;border-collapse:collapse;font-size:10px}th,td{border:1px solid #ccc;padding:7px;text-align:left}th{background:#eee}h1{font-size:20px}</style></head><body><h1>Consulta de Despesas</h1><p>Registros: ${rows.length} | Total: ${esc(money(total))}</p><table><thead><tr><th>Data</th><th>Valor</th><th>Tipo</th><th>Categoria</th><th>Fornecedor</th><th>Pagamento</th><th>Status</th><th>Observações</th></tr></thead><tbody>${htmlRows}</tbody></table><script>window.onload=function(){window.print()}</script></body></html>`);
  win.document.close();
 };

 const aplicar=()=>setAplicados({...filters});
 const limpar=()=>{setFilters(INITIAL);setAplicados(INITIAL)};
 const campo='h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground';
 const label='mb-1 block text-[11px] font-medium text-muted-foreground';

 return <div className="space-y-4">
  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/70 p-4">
   <div className="flex items-center gap-3">
    <div className="rounded-lg border p-2.5" style={{borderColor:'hsl(var(--neon-comercial)/.3)',color:GREEN}}><Receipt className="h-5 w-5"/></div>
    <div>
     <p className="text-[10px] font-semibold uppercase tracking-widest" style={{color:GREEN}}>Consultas</p>
     <h1 className="text-xl font-bold text-white">Despesas</h1>
     <p className="text-xs text-muted-foreground">Consulte e exporte suas despesas pagas.</p>
    </div>
   </div>
   <div className="flex flex-wrap gap-2">
    <Button size="sm" variant="outline" onClick={consultar} disabled={loading}><RefreshCw className="mr-1.5 h-3.5 w-3.5"/>Atualizar</Button>
    <Button size="sm" variant="outline" onClick={exportExcel}><FileSpreadsheet className="mr-1.5 h-3.5 w-3.5"/>Excel</Button>
    <Button size="sm" variant="outline" onClick={exportPDF}><FileText className="mr-1.5 h-3.5 w-3.5"/>PDF</Button>
    <Button size="sm" variant="outline" onClick={imprimir}><Printer className="mr-1.5 h-3.5 w-3.5"/>Imprimir</Button>
   </div>
  </div>

  <Card className="border-border bg-card/80">
   <CardContent className="p-3">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
     <div className="flex items-center gap-2">
      <SlidersHorizontal className="h-4 w-4" style={{color:GREEN}}/>
      <span className="text-sm font-semibold text-white">Filtros</span>
      <span className="text-[11px] text-muted-foreground">Consulta de despesas</span>
     </div>
     <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={()=>setAvancados(v=>!v)}>
      <ChevronDown className={`mr-1 h-3.5 w-3.5 transition-transform ${avancados?'rotate-180':''}`}/>
      {avancados?'Ocultar avançados':'Filtros avançados'}
     </Button>
    </div>

    <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
     <div><label className={label}>Data inicial</label><Input className="h-9 text-xs" type="date" value={filters.inicio} onChange={e=>set('inicio',e.target.value)}/></div>
     <div><label className={label}>Data final</label><Input className="h-9 text-xs" type="date" value={filters.fim} onChange={e=>set('fim',e.target.value)}/></div>
     <div><label className={label}>Fornecedor</label><select className={campo} value={filters.fornecedor} onChange={e=>set('fornecedor',e.target.value)}><option value="">Todos</option>{fornecedores.map(f=><option key={f.id} value={f.id}>{f.nome}</option>)}</select></div>
    </div>

    {avancados&&<div className="mt-3 border-t border-border pt-3">
     <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
      <div><label className={label}>Mês</label><select className={campo} value={filters.mes} onChange={e=>set('mes',e.target.value)}><option value="">Todos</option>{MESES.map((m,i)=><option key={i} value={String(i+1).padStart(2,'0')}>{m}</option>)}</select></div>
      <div><label className={label}>Ano</label><select className={campo} value={filters.ano} onChange={e=>set('ano',e.target.value)}><option value="">Todos</option>{anos.map(a=><option key={a} value={a}>{a}</option>)}</select></div>
      <div><label className={label}>Tipo de despesa</label><select className={campo} value={filters.tipo} onChange={e=>set('tipo',e.target.value)}><option value="">Todos</option>{tipos.map(t=><option key={t.id} value={t.id}>{t.nome}</option>)}</select></div>
      <div><label className={label}>Categoria</label><select className={campo} value={filters.categoria} onChange={e=>set('categoria',e.target.value)}><option value="">Todas</option>{CATEGORIAS.map(c=><option key={c} value={c}>{c}</option>)}</select></div>
     </div>
     <p className="mt-2 text-[10px] text-muted-foreground">Quando informar um período inicial ou final, mês e ano serão desconsiderados.</p>
    </div>}

    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
     <Button size="sm" onClick={aplicar} disabled={loading} className="h-8 font-bold text-black" style={{background:GREEN}}><Search className="mr-1.5 h-3.5 w-3.5"/>Consultar</Button>
     <Button size="sm" variant="outline" onClick={limpar} className="h-8">Limpar filtros</Button>
     <span className="ml-auto text-[10px] text-muted-foreground">O período considera a data da despesa.</span>
    </div>
   </CardContent>
  </Card>

  <div className="grid gap-3 sm:grid-cols-2">
   <Card className="border-border bg-card"><CardHeader className="pb-2 pt-3"><CardTitle className="text-xs text-muted-foreground">Despesas encontradas</CardTitle></CardHeader><CardContent className="pb-3 pt-0"><p className="text-xl font-bold" style={{color:GREEN}}>{rows.length}</p></CardContent></Card>
   <Card className="border-border bg-card"><CardHeader className="pb-2 pt-3"><CardTitle className="text-xs text-muted-foreground">Valor total</CardTitle></CardHeader><CardContent className="pb-3 pt-0"><p className="text-xl font-bold">{money(total)}</p></CardContent></Card>
  </div>

  <Card className="border-border bg-card">
   <CardHeader className="py-3"><CardTitle className="text-sm" style={{color:GREEN}}>Resultado da consulta</CardTitle></CardHeader>
   <CardContent className="overflow-x-auto p-0">
    <table className="w-full min-w-[1050px] text-sm">
     <thead><tr className="border-y border-border bg-muted/30 text-left text-muted-foreground">
      <th className="p-3">Data</th><th className="p-3">Tipo</th><th className="p-3">Categoria</th><th className="p-3">Fornecedor</th><th className="p-3">Pagamento</th><th className="p-3">Status</th><th className="p-3 text-right">Valor</th>
     </tr></thead>
     <tbody>
      {loading?<tr><td colSpan={7} className="p-8 text-center"><Loader2 className="mx-auto animate-spin"/></td></tr>
      :rows.length?rows.map(r=><tr key={r.id} className="border-b border-border">
       <td className="p-3">{brDate(r.data_despesa)}</td>
       <td className="p-3">{tipoNome(r.tipo_despesa_id)==='Não informado'?r.descricao:tipoNome(r.tipo_despesa_id)}</td>
       <td className="p-3">{categoriaNome(r.tipo_despesa_id)}</td>
       <td className="p-3">{fornecedorNome(r.fornecedor_id)}</td>
       <td className="p-3">{r.forma_pagamento||'—'}</td>
       <td className="p-3 font-semibold text-emerald-400">Pago</td>
       <td className="p-3 text-right font-semibold">{money(r.valor)}</td>
      </tr>)
      :<tr><td colSpan={7} className="p-8 text-center text-muted-foreground">Nenhuma despesa encontrada.</td></tr>}
     </tbody>
    </table>
   </CardContent>
  </Card>
 </div>;
}

