import React,{useState,useEffect,useCallback,useMemo}from'react';
import{Receipt,Plus,RefreshCw,Loader2,Pencil,Trash2,Search,FileSpreadsheet,FileText,Printer,SlidersHorizontal}from'lucide-react';
import{Button}from'@/components/ui/button';
import{Input}from'@/components/ui/input';
import{Label}from'@/components/ui/label';
import{Textarea}from'@/components/ui/textarea';
import{Card,CardContent,CardHeader,CardTitle}from'@/components/ui/card';
import{useToast}from'@/components/ui/use-toast';
import{supabase}from'@/lib/customSupabaseClient';
import{useAuth}from'@/contexts/SupabaseAuthContext';
import ModalComercialPadrao from'../ModalComercialPadrao';
import jsPDF from'jspdf';
import autoTable from'jspdf-autotable';
import * as XLSX from'xlsx';

const GREEN='hsl(var(--neon-comercial))';
const FORM_ID='form-nova-despesa-comercial';
const BRL=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:2,maximumFractionDigits:2});
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const money=v=>BRL.format(Number(v)||0);
const parseValor=v=>Number(String(v||'').replace(/\D/g,''))/100;
const formatValor=v=>v?money(parseValor(v)):'';
const brDate=v=>v?new Date(`${v}T12:00:00`).toLocaleDateString('pt-BR'):'—';
const initial={data:today(),valor:'',tipo_despesa_id:'',fornecedor_id:'',forma_pagamento:'',observacoes:''};
const INITIAL_FILTERS={inicio:'',fim:'',tipo:'',fornecedor:'',busca:''};

export default function LancamentoDespesasComercial(){
 const{user}=useAuth();
 const{toast}=useToast();
 const[form,setForm]=useState(initial);
 const[tipos,setTipos]=useState([]);
 const[fornecedores,setFornecedores]=useState([]);
 const[rows,setRows]=useState([]);
 const[modalOpen,setModalOpen]=useState(false);
 const[editId,setEditId]=useState(null);
 const[loading,setLoading]=useState(true);
 const[saving,setSaving]=useState(false);
 const[deleting,setDeleting]=useState(false);
 const[filters,setFilters]=useState(INITIAL_FILTERS);
 const[aplicados,setAplicados]=useState(INITIAL_FILTERS);

 const carregar=useCallback(async()=>{
  if(!user){setLoading(false);return}
  setLoading(true);
  try{
   const[t,f]=await Promise.all([
    supabase.from('comercial_tipos_despesas').select('id,nome,categoria,ativo').eq('user_id',user.id).order('nome'),
    supabase.from('comercial_fornecedores').select('id,nome,ativo').eq('user_id',user.id).order('nome')
   ]);
   if(t.error||f.error)throw t.error||f.error;
   let todas=[],inicio=0,lote=1000;
   while(true){
    const{data,error}=await supabase.from('comercial_despesas').select('*').eq('user_id',user.id).order('data_despesa',{ascending:false}).range(inicio,inicio+lote-1);
    if(error)throw error;
    todas=[...todas,...(data||[])];
    if(!data||data.length<lote)break;
    inicio+=lote;
   }
   setTipos(t.data||[]);
   setFornecedores(f.data||[]);
   setRows(todas);
  }catch(error){
   toast({title:'Erro ao carregar despesas',description:error.message,variant:'destructive'});
  }finally{setLoading(false)}
 },[user,toast]);

 useEffect(()=>{carregar()},[carregar]);

 const set=(key,value)=>setForm(old=>({...old,[key]:value}));
 const tipoSelecionado=tipos.find(t=>t.id===form.tipo_despesa_id);
 const tipoNome=id=>tipos.find(t=>t.id===id)?.nome||'Tipo não informado';
 const categoriaNome=id=>tipos.find(t=>t.id===id)?.categoria||'—';
 const fornecedorNome=id=>fornecedores.find(f=>f.id===id)?.nome||'—';

 const abrirModal=()=>{
  setEditId(null);
  setForm({...initial,data:today()});
  setModalOpen(true);
 };

 const editar=r=>{
  setEditId(r.id);
  setForm({
   data:r.data_despesa||today(),
   valor:String(Math.round(Number(r.valor||0)*100)),
   tipo_despesa_id:r.tipo_despesa_id||'',
   fornecedor_id:r.fornecedor_id||'',
   forma_pagamento:r.forma_pagamento||'',
   observacoes:r.observacoes||''
  });
  setModalOpen(true);
 };

 const alterarValor=e=>{
  const digits=e.target.value.replace(/\D/g,'').slice(0,15);
  set('valor',digits);
 };

 const salvar=async e=>{
  e.preventDefault();
  if(!user||saving)return;
  const valorNumerico=parseValor(form.valor);
  if(!form.data||!form.tipo_despesa_id||!tipoSelecionado?.categoria||!Number.isFinite(valorNumerico)||!(valorNumerico>0)||!form.forma_pagamento){
   toast({title:'Confira os campos',description:'Informe data, valor válido, tipo com categoria cadastrada e forma de pagamento.',variant:'destructive'});
   return;
  }
  setSaving(true);
  try{
   const payload={
    data_despesa:form.data,
    valor:valorNumerico,
    tipo_despesa_id:form.tipo_despesa_id,
    categoria:'fixa',
    descricao:tipoNome(form.tipo_despesa_id),
    fornecedor_id:form.fornecedor_id||null,
    forma_pagamento:form.forma_pagamento,
    observacoes:form.observacoes.trim()||null,
    status:'pago'
   };
   const result=editId
    ?await supabase.from('comercial_despesas').update(payload).eq('id',editId).eq('user_id',user.id)
    :await supabase.from('comercial_despesas').insert({...payload,user_id:user.id});
   if(result.error)throw result.error;
   toast({title:editId?'Despesa atualizada':'Despesa registrada',description:'Despesa salva com status Pago.'});
   if(!editId)setForm({...initial,data:today()});
   await carregar();
  }catch(error){
   toast({title:'Erro ao salvar despesa',description:error.message,variant:'destructive'});
  }finally{setSaving(false)}
 };

 const excluir=async r=>{
  if(!window.confirm('Deseja realmente excluir esta despesa? Esta ação não poderá ser desfeita.'))return;
  setDeleting(true);
  try{
   const{error}=await supabase.from('comercial_despesas').delete().eq('id',r.id).eq('user_id',user.id);
   if(error)throw error;
   toast({title:'Despesa excluída',description:'O registro foi removido.'});
   if(editId===r.id){setEditId(null);setModalOpen(false)}
   await carregar();
  }catch(error){
   toast({title:'Erro ao excluir despesa',description:error.message,variant:'destructive'});
  }finally{setDeleting(false)}
 };

 const rowsFiltradas=useMemo(()=>rows.filter(r=>{
  if(aplicados.inicio&&r.data_despesa<aplicados.inicio)return false;
  if(aplicados.fim&&r.data_despesa>aplicados.fim)return false;
  if(aplicados.tipo&&r.tipo_despesa_id!==aplicados.tipo)return false;
  if(aplicados.fornecedor&&r.fornecedor_id!==aplicados.fornecedor)return false;
  if(aplicados.busca){
   const termo=aplicados.busca.toLocaleLowerCase('pt-BR');
   const texto=[tipoNome(r.tipo_despesa_id),categoriaNome(r.tipo_despesa_id),fornecedorNome(r.fornecedor_id),r.descricao,r.observacoes,r.forma_pagamento].join(' ').toLocaleLowerCase('pt-BR');
   if(!texto.includes(termo))return false;
  }
  return true;
 }),[rows,aplicados,tipos,fornecedores]);

 const total=useMemo(()=>rowsFiltradas.reduce((s,r)=>s+Number(r.valor||0),0),[rowsFiltradas]);
 const dadosExportacao=rowsFiltradas.map(r=>({
  Data:brDate(r.data_despesa),
  Tipo:tipoNome(r.tipo_despesa_id)==='Tipo não informado'?r.descricao:tipoNome(r.tipo_despesa_id),
  Categoria:categoriaNome(r.tipo_despesa_id),
  Fornecedor:fornecedorNome(r.fornecedor_id),
  Pagamento:r.forma_pagamento||'',
  Status:'Pago',
  Valor:Number(r.valor||0),
  Observações:r.observacoes||''
 }));

 const exportarExcel=()=>{
  if(!dadosExportacao.length)return toast({title:'Nenhuma despesa para exportar',variant:'destructive'});
  const ws=XLSX.utils.json_to_sheet(dadosExportacao);
  ws['!cols']=[{wch:14},{wch:25},{wch:20},{wch:28},{wch:22},{wch:14},{wch:16},{wch:40}];
  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,ws,'Despesas');
  XLSX.writeFile(wb,'lancamentos_despesas.xlsx');
 };

 const exportarPDF=()=>{
  if(!dadosExportacao.length)return toast({title:'Nenhuma despesa para exportar',variant:'destructive'});
  const doc=new jsPDF({orientation:'landscape',unit:'mm',format:'a4'});
  doc.setFontSize(16);
  doc.text('LANÇAMENTOS DE DESPESAS',14,16);
  doc.setFontSize(9);
  doc.text(`Registros: ${rowsFiltradas.length} | Total: ${money(total)}`,14,23);
  autoTable(doc,{
   startY:29,
   head:[['Data','Tipo','Categoria','Fornecedor','Pagamento','Status','Valor','Observações']],
   body:dadosExportacao.map(r=>[r.Data,r.Tipo,r.Categoria,r.Fornecedor,r.Pagamento,r.Status,money(r.Valor),r.Observações]),
   styles:{fontSize:7,cellPadding:2,overflow:'linebreak'},
   headStyles:{fillColor:[30,45,32],textColor:[255,255,255]}
  });
  doc.save('lancamentos_despesas.pdf');
 };

 const imprimir=()=>{
  if(!dadosExportacao.length)return toast({title:'Nenhuma despesa para imprimir',variant:'destructive'});
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
  const linhas=dadosExportacao.map(r=>`<tr><td>${esc(r.Data)}</td><td>${esc(r.Tipo)}</td><td>${esc(r.Categoria)}</td><td>${esc(r.Fornecedor)}</td><td>${esc(r.Pagamento)}</td><td>${esc(r.Status)}</td><td>${esc(money(r.Valor))}</td><td>${esc(r.Observações)}</td></tr>`).join('');
  const win=window.open('','_blank');
  if(!win)return toast({title:'Impressão bloqueada',description:'Permita a abertura de janelas para imprimir.',variant:'destructive'});
  win.document.write(`<html><head><title>Lançamentos de Despesas</title><style>body{font-family:Arial;padding:20px;color:#222}table{width:100%;border-collapse:collapse;font-size:10px}th,td{border:1px solid #ccc;padding:7px;text-align:left}th{background:#eee}h1{font-size:20px}</style></head><body><h1>Lançamentos de Despesas</h1><p>Registros: ${rowsFiltradas.length} | Total: ${esc(money(total))}</p><table><thead><tr><th>Data</th><th>Tipo</th><th>Categoria</th><th>Fornecedor</th><th>Pagamento</th><th>Status</th><th>Valor</th><th>Observações</th></tr></thead><tbody>${linhas}</tbody></table><script>window.onload=function(){window.print()}</script></body></html>`);
  win.document.close();
 };

 const aplicarFiltros=()=>{
  if(filters.inicio&&filters.fim&&filters.inicio>filters.fim){
   toast({title:'Período inválido',description:'A data inicial não pode ser posterior à data final.',variant:'destructive'});
   return;
  }
  setAplicados({...filters});
 };
 const limparFiltros=()=>{setFilters(INITIAL_FILTERS);setAplicados(INITIAL_FILTERS)};

 return <div className="space-y-5">
  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/70 p-5">
   <div className="flex items-center gap-3">
    <div className="rounded-xl border p-3" style={{borderColor:'hsl(var(--neon-comercial)/.3)',color:GREEN}}><Receipt/></div>
    <div>
     <p className="text-xs font-semibold uppercase tracking-widest" style={{color:GREEN}}>Lançamentos</p>
     <h1 className="text-2xl font-bold text-white">Despesas</h1>
     <p className="text-sm text-muted-foreground">Registre e organize as despesas já pagas do negócio.</p>
    </div>
   </div>
   <div className="flex flex-wrap gap-2">
    <Button size="sm" variant="outline" onClick={carregar} disabled={loading}><RefreshCw className="mr-1.5 h-4 w-4"/>Atualizar</Button>
    <Button size="sm" variant="outline" onClick={exportarExcel}><FileSpreadsheet className="mr-1.5 h-4 w-4"/>Excel</Button>
    <Button size="sm" variant="outline" onClick={exportarPDF}><FileText className="mr-1.5 h-4 w-4"/>PDF</Button>
    <Button size="sm" variant="outline" onClick={imprimir}><Printer className="mr-1.5 h-4 w-4"/>Imprimir</Button>
    <Button size="sm" onClick={abrirModal} className="font-bold text-black" style={{background:GREEN}}><Plus className="mr-1.5 h-4 w-4"/>Registrar despesa</Button>
   </div>
  </div>

  <Card className="border-border bg-card/80">
   <CardContent className="p-3">
    <div className="mb-3 flex items-center gap-2"><SlidersHorizontal className="h-4 w-4" style={{color:GREEN}}/><span className="text-sm font-semibold text-white">Filtros do histórico</span></div>
    <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
     <div><label className="mb-1 block text-[11px] text-muted-foreground">Data inicial</label><Input type="date" className="h-9 text-xs" value={filters.inicio} onChange={e=>setFilters(o=>({...o,inicio:e.target.value}))}/></div>
     <div><label className="mb-1 block text-[11px] text-muted-foreground">Data final</label><Input type="date" className="h-9 text-xs" value={filters.fim} onChange={e=>setFilters(o=>({...o,fim:e.target.value}))}/></div>
     <div><label className="mb-1 block text-[11px] text-muted-foreground">Tipo</label><select className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground" value={filters.tipo} onChange={e=>setFilters(o=>({...o,tipo:e.target.value}))}><option value="">Todos</option>{tipos.map(t=><option key={t.id} value={t.id}>{t.nome}</option>)}</select></div>
     <div><label className="mb-1 block text-[11px] text-muted-foreground">Fornecedor</label><select className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground" value={filters.fornecedor} onChange={e=>setFilters(o=>({...o,fornecedor:e.target.value}))}><option value="">Todos</option>{fornecedores.map(f=><option key={f.id} value={f.id}>{f.nome}</option>)}</select></div>
     <div><label className="mb-1 block text-[11px] text-muted-foreground">Pesquisar</label><Input className="h-9 text-xs" placeholder="Tipo, fornecedor..." value={filters.busca} onChange={e=>setFilters(o=>({...o,busca:e.target.value}))}/></div>
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
     <Button size="sm" onClick={aplicarFiltros} disabled={loading} className="h-8 font-bold text-black" style={{background:GREEN}}><Search className="mr-1.5 h-3.5 w-3.5"/>Filtrar</Button>
     <Button size="sm" variant="outline" onClick={limparFiltros} className="h-8">Limpar</Button>
     <span className="ml-auto text-[10px] text-muted-foreground">{rowsFiltradas.length} registro(s) encontrado(s)</span>
    </div>
   </CardContent>
  </Card>

  <div className="grid gap-3 sm:grid-cols-2">
   <Card className="border-border bg-card"><CardContent className="p-3"><p className="text-xs text-muted-foreground">Despesas encontradas</p><p className="mt-1 text-lg font-bold" style={{color:GREEN}}>{rowsFiltradas.length}</p></CardContent></Card>
   <Card className="border-border bg-card"><CardContent className="p-3"><p className="text-xs text-muted-foreground">Total das despesas</p><p className="mt-1 text-lg font-bold">{money(total)}</p></CardContent></Card>
  </div>

  <ModalComercialPadrao open={modalOpen} onClose={()=>!saving&&!deleting&&setModalOpen(false)} title={editId?'Editar despesa':'Registrar despesa'} description="Preencha os dados da despesa já paga." icon={Receipt}
   footer={<>
    <Button type="button" variant="outline" onClick={()=>setModalOpen(false)} disabled={saving||deleting}>Cancelar</Button>
    <Button type="submit" form={FORM_ID} disabled={saving||deleting||!tipos.length} className="font-bold text-black" style={{background:GREEN}}>
     {saving?<Loader2 className="mr-2 h-4 w-4 animate-spin"/>:editId?<Pencil className="mr-2 h-4 w-4"/>:<Plus className="mr-2 h-4 w-4"/>}{editId?'Salvar alterações':'Salvar despesa'}
    </Button>
   </>}>
   <form id={FORM_ID} onSubmit={salvar} className="grid gap-4 sm:grid-cols-2">
    <div className="space-y-2"><Label>Data *</Label><Input type="date" required value={form.data} onChange={e=>set('data',e.target.value)}/></div>
    <div className="space-y-2"><Label>Valor (R$) *</Label><Input type="text" inputMode="numeric" required value={formatValor(form.valor)} onChange={alterarValor} placeholder="R$ 0,00"/></div>
    <div className="space-y-2">
     <Label>Tipo da despesa *</Label>
     <select required value={form.tipo_despesa_id} onChange={e=>set('tipo_despesa_id',e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-white">
      <option value="">Selecione o tipo</option>
      {tipos.filter(t=>t.ativo!==false||t.id===form.tipo_despesa_id).map(t=><option key={t.id} value={t.id}>{t.nome}</option>)}
     </select>
     {!tipos.length&&<p className="text-xs text-amber-400">Cadastre um tipo antes de lançar uma despesa.</p>}
    </div>
    <div className="space-y-2"><Label>Categoria</Label><Input readOnly value={tipoSelecionado?.categoria||'Preenchida automaticamente'} className="cursor-not-allowed opacity-80" tabIndex={-1}/></div>
    <div className="space-y-2">
     <Label>Fornecedor (opcional)</Label>
     <select value={form.fornecedor_id} onChange={e=>set('fornecedor_id',e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-white">
      <option value="">Sem fornecedor</option>
      {fornecedores.filter(f=>f.ativo!==false||f.id===form.fornecedor_id).map(f=><option key={f.id} value={f.id}>{f.nome}</option>)}
     </select>
    </div>
    <div className="space-y-2">
     <Label>Forma de pagamento *</Label>
     <select required value={form.forma_pagamento} onChange={e=>set('forma_pagamento',e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-white">
      <option value="">Selecione</option>
      {['PIX','Dinheiro','Cartão de crédito','Cartão de débito','Transferência','Boleto','Outro'].map(v=><option key={v} value={v}>{v}</option>)}
     </select>
    </div>
    <div className="space-y-2 sm:col-span-2"><Label>Observações (opcional)</Label><Textarea rows={3} value={form.observacoes} onChange={e=>set('observacoes',e.target.value)} placeholder="Informações adicionais..."/></div>
    <div className="rounded-xl border border-[hsl(var(--neon-comercial)/.3)] bg-[hsl(var(--neon-comercial)/.06)] p-4 sm:col-span-2">
     <p className="text-sm text-gray-400">Valor da despesa</p><p className="text-2xl font-bold" style={{color:GREEN}}>{money(parseValor(form.valor))}</p>
     <p className="mt-1 text-xs font-semibold text-emerald-400">Status: Pago</p>
    </div>
   </form>
  </ModalComercialPadrao>

  <Card className="border-border bg-card">
   <CardHeader className="py-3"><CardTitle style={{color:GREEN}}>Histórico de despesas</CardTitle></CardHeader>
   <CardContent className="overflow-x-auto p-0">
    <table className="w-full min-w-[1050px] text-sm">
     <thead><tr className="border-y border-border bg-muted/30 text-left text-muted-foreground">
      <th className="p-3">Data</th><th className="p-3">Tipo</th><th className="p-3">Categoria</th><th className="p-3">Fornecedor</th><th className="p-3">Pagamento</th><th className="p-3">Status</th><th className="p-3 text-right">Valor</th><th className="p-3 text-right">Ações</th>
     </tr></thead>
     <tbody>
      {loading?<tr><td colSpan={8} className="p-8 text-center"><Loader2 className="mx-auto animate-spin"/></td></tr>
      :rowsFiltradas.length?rowsFiltradas.map(r=><tr key={r.id} className="border-b border-border">
       <td className="p-3">{brDate(r.data_despesa)}</td>
       <td className="p-3">{tipoNome(r.tipo_despesa_id)==='Tipo não informado'?r.descricao:tipoNome(r.tipo_despesa_id)}</td>
       <td className="p-3">{categoriaNome(r.tipo_despesa_id)}</td>
       <td className="p-3">{fornecedorNome(r.fornecedor_id)}</td>
       <td className="p-3">{r.forma_pagamento||'—'}</td>
       <td className="p-3 font-semibold text-emerald-400">Pago</td>
       <td className="p-3 text-right font-semibold">{money(r.valor)}</td>
       <td className="p-3 text-right whitespace-nowrap">
        <Button size="sm" variant="ghost" onClick={()=>editar(r)} disabled={saving||deleting} className="text-emerald-400"><Pencil className="mr-1 h-4 w-4"/>Editar</Button>
        <Button size="sm" variant="ghost" onClick={()=>excluir(r)} disabled={deleting||saving} className="text-red-400"><Trash2 className="mr-1 h-4 w-4"/>Excluir</Button>
       </td>
      </tr>)
      :<tr><td colSpan={8} className="p-8 text-center text-muted-foreground">Nenhuma despesa encontrada.</td></tr>}
     </tbody>
    </table>
   </CardContent>
  </Card>
 </div>;
}
