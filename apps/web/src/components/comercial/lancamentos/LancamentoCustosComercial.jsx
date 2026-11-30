import React,{useState,useEffect,useCallback,useMemo}from'react';
import{Wallet,Plus,RefreshCw,Loader2,Pencil,Trash2,CheckCircle,XCircle,Search,FileSpreadsheet,FileText,Printer,SlidersHorizontal}from'lucide-react';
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
const FORM_ID='form-lancamento-custos';
const CATEGORIAS=['Mercadoria para revenda','Matéria-prima','Embalagem','Insumo','Outros'];
const hoje=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const money=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const dataBR=v=>v?new Date(`${v}T12:00:00`).toLocaleDateString('pt-BR'):'—';
const inicial=()=>({data:hoje(),produto_id:'',fornecedor_id:'',categoria:CATEGORIAS[0],quantidade:'1',valor_total:'',forma_pagamento:'',status:'pendente',observacoes:''});
const FILTROS={inicio:'',fim:'',produto:'',fornecedor:'',categoria:'',status:'',busca:''};

export default function LancamentoCustosComercial(){
 const{user}=useAuth();
 const{toast}=useToast();
 const[form,setForm]=useState(inicial);
 const[produtos,setProdutos]=useState([]);
 const[fornecedores,setFornecedores]=useState([]);
 const[rows,setRows]=useState([]);
 const[loading,setLoading]=useState(true);
 const[saving,setSaving]=useState(false);
 const[deleting,setDeleting]=useState(false);
 const[modalOpen,setModalOpen]=useState(false);
 const[editId,setEditId]=useState(null);
 const[filters,setFilters]=useState(FILTROS);
 const[aplicados,setAplicados]=useState(FILTROS);

 const alterar=(k,v)=>setForm(old=>({...old,[k]:v}));
 const quantidade=Number(String(form.quantidade).replace(',','.'))||0;
 const valor=Number(String(form.valor_total).replace(',','.'))||0;
 const unitario=quantidade>0&&valor>0?valor/quantidade:0;

 const carregar=useCallback(async()=>{
  if(!user){setProdutos([]);setFornecedores([]);setRows([]);setLoading(false);return}
  setLoading(true);
  try{
   const[p,f]=await Promise.all([
    supabase.from('comercial_produtos').select('id,nome,codigo,unidade,ativo').eq('user_id',user.id).order('nome'),
    supabase.from('comercial_fornecedores').select('id,nome,ativo').eq('user_id',user.id).order('nome')
   ]);
   if(p.error||f.error)throw p.error||f.error;
   let todas=[],inicio=0,lote=1000;
   while(true){
    const{data,error}=await supabase.from('comercial_compras_custos').select('*').eq('user_id',user.id).order('data_compra',{ascending:false}).order('created_at',{ascending:false}).range(inicio,inicio+lote-1);
    if(error)throw error;
    todas=[...todas,...(data||[])];
    if(!data||data.length<lote)break;
    inicio+=lote;
   }
   setProdutos(p.data||[]);
   setFornecedores(f.data||[]);
   setRows(todas);
  }catch(error){
   toast({title:'Erro ao carregar custos',description:error.message,variant:'destructive'});
  }finally{setLoading(false)}
 },[user,toast]);

 useEffect(()=>{carregar()},[carregar]);

 const nomeProduto=id=>{
  const p=produtos.find(x=>x.id===id);
  return p?`${p.nome}${p.codigo?` - ${p.codigo}`:''}`:'Produto não encontrado';
 };
 const nomeFornecedor=id=>fornecedores.find(x=>x.id===id)?.nome||'—';
 const statusNome=s=>s==='pago'?'Pago':s==='cancelado'?'Cancelado':'Pendente';

 const abrir=()=>{
  setEditId(null);
  setForm(inicial());
  setModalOpen(true);
 };

 const editar=r=>{
  setEditId(r.id);
  setForm({
   data:r.data_compra||hoje(),
   produto_id:r.produto_id||'',
   fornecedor_id:r.fornecedor_id||'',
   categoria:r.categoria||CATEGORIAS[0],
   quantidade:String(r.quantidade??1),
   valor_total:String(r.valor_total??''),
   forma_pagamento:r.forma_pagamento||'',
   status:r.status||'pendente',
   observacoes:r.observacoes||''
  });
  setModalOpen(true);
 };

 const fechar=()=>{
  if(saving||deleting)return;
  setModalOpen(false);
  setEditId(null);
  setForm(inicial());
 };

 const salvar=async e=>{
  e.preventDefault();
  if(!user||saving)return;
  if(!form.data||!form.produto_id||!CATEGORIAS.includes(form.categoria)||!(quantidade>0)||!(valor>0)||!['pago','pendente','cancelado'].includes(form.status)){
   toast({title:'Confira os campos',description:'Informe data, produto, categoria, quantidade e valor total válidos.',variant:'destructive'});
   return;
  }
  setSaving(true);
  try{
   const payload={
    data_compra:form.data,
    produto_id:form.produto_id,
    fornecedor_id:form.fornecedor_id||null,
    categoria:form.categoria,
    quantidade:Number(quantidade.toFixed(3)),
    valor_total:Number(valor.toFixed(2)),
    forma_pagamento:form.forma_pagamento||null,
    status:form.status,
    observacoes:form.observacoes.trim()||null
   };
   const result=editId
    ?await supabase.from('comercial_compras_custos').update(payload).eq('id',editId).eq('user_id',user.id)
    :await supabase.from('comercial_compras_custos').insert({...payload,user_id:user.id});
   if(result.error)throw result.error;
   toast({title:editId?'Compra atualizada':'Compra registrada',description:'O custo unitário foi calculado e salvo.'});
   setModalOpen(false);
   setEditId(null);
   setForm(inicial());
   await carregar();
  }catch(error){
   toast({title:'Erro ao salvar compra',description:error.message,variant:'destructive'});
  }finally{setSaving(false)}
 };

 const alterarStatus=async(r,status)=>{
  if(!user)return;
  const{error}=await supabase.from('comercial_compras_custos').update({status}).eq('id',r.id).eq('user_id',user.id);
  if(error)toast({title:'Não foi possível atualizar',description:error.message,variant:'destructive'});
  else{toast({title:'Situação atualizada'});await carregar()}
 };

 const excluir=async r=>{
  if(!user||!window.confirm('Deseja excluir esta compra? Esta ação não poderá ser desfeita.'))return;
  setDeleting(true);
  try{
   const{error}=await supabase.from('comercial_compras_custos').delete().eq('id',r.id).eq('user_id',user.id);
   if(error)throw error;
   toast({title:'Compra excluída'});
   if(editId===r.id){setModalOpen(false);setEditId(null);setForm(inicial())}
   await carregar();
  }catch(error){
   toast({title:'Erro ao excluir',description:error.message,variant:'destructive'});
  }finally{setDeleting(false)}
 };

 const filtradas=useMemo(()=>rows.filter(r=>{
  if(aplicados.inicio&&r.data_compra<aplicados.inicio)return false;
  if(aplicados.fim&&r.data_compra>aplicados.fim)return false;
  if(aplicados.produto&&r.produto_id!==aplicados.produto)return false;
  if(aplicados.fornecedor&&r.fornecedor_id!==aplicados.fornecedor)return false;
  if(aplicados.categoria&&r.categoria!==aplicados.categoria)return false;
  if(aplicados.status&&r.status!==aplicados.status)return false;
  if(aplicados.busca){
   const termo=aplicados.busca.toLocaleLowerCase('pt-BR');
   const texto=[nomeProduto(r.produto_id),nomeFornecedor(r.fornecedor_id),r.categoria,r.forma_pagamento,r.observacoes,statusNome(r.status)].join(' ').toLocaleLowerCase('pt-BR');
   if(!texto.includes(termo))return false;
  }
  return true;
 }),[rows,aplicados,produtos,fornecedores]);

 const totais=useMemo(()=>filtradas.filter(r=>r.status!=='cancelado').reduce((a,r)=>({
  total:a.total+Number(r.valor_total||0),
  pago:a.pago+(r.status==='pago'?Number(r.valor_total||0):0),
  pendente:a.pendente+(r.status==='pendente'?Number(r.valor_total||0):0)
 }),{total:0,pago:0,pendente:0}),[filtradas]);

 const dadosExportacao=filtradas.map(r=>({
  Data:dataBR(r.data_compra),
  Produto:nomeProduto(r.produto_id),
  Fornecedor:nomeFornecedor(r.fornecedor_id),
  Categoria:r.categoria,
  Quantidade:Number(r.quantidade||0),
  'Valor total':Number(r.valor_total||0),
  'Custo unitário':Number(r.custo_unitario||0),
  Situação:statusNome(r.status),
  Pagamento:r.forma_pagamento||'',
  Observações:r.observacoes||''
 }));

 const exportarExcel=()=>{
  if(!dadosExportacao.length)return toast({title:'Nenhuma compra para exportar',variant:'destructive'});
  const ws=XLSX.utils.json_to_sheet(dadosExportacao);
  ws['!cols']=[{wch:14},{wch:30},{wch:25},{wch:24},{wch:14},{wch:16},{wch:18},{wch:14},{wch:22},{wch:35}];
  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,ws,'Custos');
  XLSX.writeFile(wb,'lancamentos_custos.xlsx');
 };

 const exportarPDF=()=>{
  if(!dadosExportacao.length)return toast({title:'Nenhuma compra para exportar',variant:'destructive'});
  const doc=new jsPDF({orientation:'landscape',unit:'mm',format:'a4'});
  doc.setFontSize(16);
  doc.text('LANÇAMENTOS DE CUSTOS',14,16);
  doc.setFontSize(9);
  doc.text(`Registros: ${filtradas.length} | Total: ${money(totais.total)} | Pago: ${money(totais.pago)} | Pendente: ${money(totais.pendente)}`,14,23);
  autoTable(doc,{
   startY:29,
   head:[['Data','Produto','Fornecedor','Categoria','Qtd.','Valor total','Custo unit.','Situação','Pagamento']],
   body:dadosExportacao.map(r=>[r.Data,r.Produto,r.Fornecedor,r.Categoria,Number(r.Quantidade).toLocaleString('pt-BR'),money(r['Valor total']),money(r['Custo unitário']),r.Situação,r.Pagamento]),
   styles:{fontSize:7,cellPadding:2,overflow:'linebreak'},
   headStyles:{fillColor:[30,45,32],textColor:[255,255,255]}
  });
  doc.save('lancamentos_custos.pdf');
 };

 const imprimir=()=>{
  if(!dadosExportacao.length)return toast({title:'Nenhuma compra para imprimir',variant:'destructive'});
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
  const linhas=dadosExportacao.map(r=>`<tr><td>${esc(r.Data)}</td><td>${esc(r.Produto)}</td><td>${esc(r.Fornecedor)}</td><td>${esc(r.Categoria)}</td><td>${esc(r.Quantidade)}</td><td>${esc(money(r['Valor total']))}</td><td>${esc(money(r['Custo unitário']))}</td><td>${esc(r.Situação)}</td><td>${esc(r.Pagamento)}</td></tr>`).join('');
  const win=window.open('','_blank');
  if(!win)return toast({title:'Impressão bloqueada',description:'Permita a abertura de janelas para imprimir.',variant:'destructive'});
  win.document.write(`<html><head><title>Lançamentos de Custos</title><style>body{font-family:Arial;padding:20px;color:#222}table{width:100%;border-collapse:collapse;font-size:10px}th,td{border:1px solid #ccc;padding:7px;text-align:left}th{background:#eee}h1{font-size:20px}</style></head><body><h1>Lançamentos de Custos</h1><p>Registros: ${filtradas.length} | Total: ${esc(money(totais.total))} | Pago: ${esc(money(totais.pago))} | Pendente: ${esc(money(totais.pendente))}</p><table><thead><tr><th>Data</th><th>Produto</th><th>Fornecedor</th><th>Categoria</th><th>Qtd.</th><th>Valor total</th><th>Custo unit.</th><th>Situação</th><th>Pagamento</th></tr></thead><tbody>${linhas}</tbody></table><script>window.onload=function(){window.print()}</script></body></html>`);
  win.document.close();
 };

 const aplicarFiltros=()=>{
  if(filters.inicio&&filters.fim&&filters.inicio>filters.fim){
   toast({title:'Período inválido',description:'A data inicial não pode ser posterior à data final.',variant:'destructive'});
   return;
  }
  setAplicados({...filters});
 };
 const limparFiltros=()=>{setFilters(FILTROS);setAplicados(FILTROS)};

 return <div className="space-y-5">
  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/70 p-5">
   <div className="flex items-center gap-3">
    <div className="rounded-xl border p-3" style={{borderColor:'hsl(var(--neon-comercial)/.3)',color:GREEN}}><Wallet/></div>
    <div>
     <p className="text-xs font-semibold uppercase tracking-widest" style={{color:GREEN}}>Lançamentos</p>
     <h1 className="text-2xl font-bold text-white">Custos</h1>
     <p className="text-sm text-muted-foreground">Registre compras e acompanhe o custo unitário dos produtos.</p>
    </div>
   </div>
   <div className="flex flex-wrap gap-2">
    <Button size="sm" variant="outline" onClick={carregar} disabled={loading}><RefreshCw className="mr-1.5 h-4 w-4"/>Atualizar</Button>
    <Button size="sm" variant="outline" onClick={exportarExcel}><FileSpreadsheet className="mr-1.5 h-4 w-4"/>Excel</Button>
    <Button size="sm" variant="outline" onClick={exportarPDF}><FileText className="mr-1.5 h-4 w-4"/>PDF</Button>
    <Button size="sm" variant="outline" onClick={imprimir}><Printer className="mr-1.5 h-4 w-4"/>Imprimir</Button>
    <Button size="sm" onClick={abrir} disabled={!produtos.some(p=>p.ativo!==false)} className="font-bold text-black" style={{background:GREEN}}><Plus className="mr-1.5 h-4 w-4"/>Nova compra</Button>
   </div>
  </div>

  <Card className="border-border bg-card/80">
   <CardContent className="p-3">
    <div className="mb-3 flex items-center gap-2"><SlidersHorizontal className="h-4 w-4" style={{color:GREEN}}/><span className="text-sm font-semibold text-white">Filtros do histórico</span></div>
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4 lg:grid-cols-7">
     <div><label className="mb-1 block text-[11px] text-muted-foreground">Data inicial</label><Input type="date" className="h-9 text-xs" value={filters.inicio} onChange={e=>setFilters(o=>({...o,inicio:e.target.value}))}/></div>
     <div><label className="mb-1 block text-[11px] text-muted-foreground">Data final</label><Input type="date" className="h-9 text-xs" value={filters.fim} onChange={e=>setFilters(o=>({...o,fim:e.target.value}))}/></div>
     <div><label className="mb-1 block text-[11px] text-muted-foreground">Produto</label><select className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground" value={filters.produto} onChange={e=>setFilters(o=>({...o,produto:e.target.value}))}><option value="">Todos</option>{produtos.map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}</select></div>
     <div><label className="mb-1 block text-[11px] text-muted-foreground">Fornecedor</label><select className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground" value={filters.fornecedor} onChange={e=>setFilters(o=>({...o,fornecedor:e.target.value}))}><option value="">Todos</option>{fornecedores.map(f=><option key={f.id} value={f.id}>{f.nome}</option>)}</select></div>
     <div><label className="mb-1 block text-[11px] text-muted-foreground">Categoria</label><select className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground" value={filters.categoria} onChange={e=>setFilters(o=>({...o,categoria:e.target.value}))}><option value="">Todas</option>{CATEGORIAS.map(c=><option key={c}>{c}</option>)}</select></div>
     <div><label className="mb-1 block text-[11px] text-muted-foreground">Situação</label><select className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground" value={filters.status} onChange={e=>setFilters(o=>({...o,status:e.target.value}))}><option value="">Todas</option><option value="pago">Pago</option><option value="pendente">Pendente</option><option value="cancelado">Cancelado</option></select></div>
     <div><label className="mb-1 block text-[11px] text-muted-foreground">Pesquisar</label><Input className="h-9 text-xs" placeholder="Produto, código..." value={filters.busca} onChange={e=>setFilters(o=>({...o,busca:e.target.value}))}/></div>
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
     <Button size="sm" onClick={aplicarFiltros} disabled={loading} className="h-8 font-bold text-black" style={{background:GREEN}}><Search className="mr-1.5 h-3.5 w-3.5"/>Filtrar</Button>
     <Button size="sm" variant="outline" onClick={limparFiltros} className="h-8">Limpar</Button>
     <span className="ml-auto text-[10px] text-muted-foreground">{filtradas.length} registro(s) encontrado(s)</span>
    </div>
   </CardContent>
  </Card>

  <div className="grid gap-3 sm:grid-cols-3">
   <Card className="border-border bg-card"><CardContent className="p-3"><p className="text-xs text-muted-foreground">Total registrado</p><p className="mt-1 text-lg font-bold" style={{color:GREEN}}>{money(totais.total)}</p></CardContent></Card>
   <Card className="border-border bg-card"><CardContent className="p-3"><p className="text-xs text-muted-foreground">Total pago</p><p className="mt-1 text-lg font-bold text-emerald-400">{money(totais.pago)}</p></CardContent></Card>
   <Card className="border-border bg-card"><CardContent className="p-3"><p className="text-xs text-muted-foreground">Total pendente</p><p className="mt-1 text-lg font-bold text-amber-400">{money(totais.pendente)}</p></CardContent></Card>
  </div>

  <ModalComercialPadrao open={modalOpen} onClose={fechar} title={editId?'Editar compra':'Nova compra'} description="Registre a aquisição do produto. Este lançamento não movimenta o estoque." icon={Wallet}
   footer={<>
    <Button type="button" variant="outline" onClick={fechar} disabled={saving||deleting}>Cancelar</Button>
    <Button type="submit" form={FORM_ID} disabled={saving||deleting||!produtos.length} className="font-bold text-black" style={{background:GREEN}}>
     {saving?<Loader2 className="mr-2 h-4 w-4 animate-spin"/>:editId?<Pencil className="mr-2 h-4 w-4"/>:<Plus className="mr-2 h-4 w-4"/>}{editId?'Salvar alterações':'Salvar compra'}
    </Button>
   </>}>
   <form id={FORM_ID} onSubmit={salvar} className="grid gap-4 sm:grid-cols-2">
    <div className="space-y-2"><Label>Data da compra *</Label><Input type="date" required value={form.data} onChange={e=>alterar('data',e.target.value)}/></div>
    <div className="space-y-2"><Label>Produto *</Label><select required value={form.produto_id} onChange={e=>alterar('produto_id',e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-white"><option value="">Selecione o produto</option>{produtos.filter(p=>p.ativo!==false||p.id===form.produto_id).map(p=><option key={p.id} value={p.id}>{p.nome}{p.codigo?` - ${p.codigo}`:''}</option>)}</select>{!produtos.some(p=>p.ativo!==false)&&<p className="text-xs text-amber-400">Cadastre ou ative um produto antes de registrar uma compra.</p>}</div>
    <div className="space-y-2"><Label>Fornecedor</Label><select value={form.fornecedor_id} onChange={e=>alterar('fornecedor_id',e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-white"><option value="">Sem fornecedor</option>{fornecedores.filter(f=>f.ativo!==false||f.id===form.fornecedor_id).map(f=><option key={f.id} value={f.id}>{f.nome}</option>)}</select></div>
    <div className="space-y-2"><Label>Categoria do custo *</Label><select required value={form.categoria} onChange={e=>alterar('categoria',e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-white">{CATEGORIAS.map(c=><option key={c}>{c}</option>)}</select></div>
    <div className="space-y-2"><Label>Quantidade *</Label><Input required type="number" min="0.001" step="0.001" value={form.quantidade} onChange={e=>alterar('quantidade',e.target.value)}/></div>
    <div className="space-y-2"><Label>Valor total da compra (R$) *</Label><Input required type="number" min="0.01" step="0.01" value={form.valor_total} onChange={e=>alterar('valor_total',e.target.value)} placeholder="0.00"/></div>
    <div className="space-y-2"><Label>Forma de pagamento</Label><select value={form.forma_pagamento} onChange={e=>alterar('forma_pagamento',e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-white"><option value="">Selecione</option>{['PIX','Dinheiro','Cartão de crédito','Cartão de débito','Transferência','Boleto','Outro'].map(x=><option key={x}>{x}</option>)}</select></div>
    <div className="space-y-2"><Label>Situação</Label><select value={form.status} onChange={e=>alterar('status',e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-white"><option value="pago">Pago</option><option value="pendente">Pendente</option><option value="cancelado">Cancelado</option></select></div>
    <div className="space-y-2 sm:col-span-2"><Label>Observações</Label><Textarea rows={3} value={form.observacoes} onChange={e=>alterar('observacoes',e.target.value)} placeholder="Informações adicionais..."/></div>
    <div className="rounded-xl border border-[hsl(var(--neon-comercial)/.3)] bg-[hsl(var(--neon-comercial)/.06)] p-4 sm:col-span-2">
     <div className="grid gap-3 sm:grid-cols-2">
      <div><p className="text-sm text-gray-400">Valor total</p><p className="text-xl font-bold" style={{color:GREEN}}>{money(valor)}</p></div>
      <div><p className="text-sm text-gray-400">Custo unitário calculado</p><p className="text-xl font-bold text-emerald-400">{money(unitario)}</p></div>
     </div>
     <p className={`mt-2 text-xs font-semibold ${form.status==='pago'?'text-emerald-400':form.status==='cancelado'?'text-red-400':'text-amber-400'}`}>Situação: {statusNome(form.status)}</p>
    </div>
   </form>
  </ModalComercialPadrao>

  <Card className="border-border bg-card">
   <CardHeader className="py-3"><CardTitle style={{color:GREEN}}>Histórico de compras</CardTitle></CardHeader>
   <CardContent className="overflow-x-auto p-0">
    <table className="w-full min-w-[1150px] text-sm">
     <thead><tr className="border-y border-border bg-muted/30 text-left text-muted-foreground">
      <th className="p-3">Data</th><th className="p-3">Produto</th><th className="p-3">Fornecedor</th><th className="p-3">Categoria</th><th className="p-3 text-right">Qtd.</th><th className="p-3 text-right">Valor total</th><th className="p-3 text-right">Custo unit.</th><th className="p-3">Situação</th><th className="p-3 text-right">Ações</th>
     </tr></thead>
     <tbody>
      {loading?<tr><td colSpan={9} className="p-8 text-center"><Loader2 className="mx-auto animate-spin"/></td></tr>
      :filtradas.length?filtradas.map(r=><tr key={r.id} className={`border-b border-border ${r.status==='cancelado'?'opacity-60':''}`}>
       <td className="p-3">{dataBR(r.data_compra)}</td>
       <td className="p-3">{nomeProduto(r.produto_id)}</td>
       <td className="p-3">{nomeFornecedor(r.fornecedor_id)}</td>
       <td className="p-3">{r.categoria}</td>
       <td className="p-3 text-right">{Number(r.quantidade).toLocaleString('pt-BR')}</td>
       <td className="p-3 text-right font-semibold">{money(r.valor_total)}</td>
       <td className="p-3 text-right font-semibold text-emerald-400">{money(r.custo_unitario)}</td>
       <td className={`p-3 font-semibold ${r.status==='pago'?'text-emerald-400':r.status==='cancelado'?'text-red-400':'text-amber-400'}`}>{statusNome(r.status)}</td>
       <td className="p-3 text-right whitespace-nowrap">
        <Button size="sm" variant="ghost" onClick={()=>editar(r)} disabled={saving||deleting} className="text-emerald-400"><Pencil className="mr-1 h-4 w-4"/>Editar</Button>
        <Button size="sm" variant="ghost" onClick={()=>excluir(r)} disabled={deleting||saving} className="text-red-400"><Trash2 className="mr-1 h-4 w-4"/>Excluir</Button>
        {r.status==='pendente'&&<>
         <Button size="icon" variant="ghost" title="Marcar como pago" onClick={()=>alterarStatus(r,'pago')} className="text-emerald-400"><CheckCircle className="h-4 w-4"/></Button>
         <Button size="icon" variant="ghost" title="Cancelar compra" onClick={()=>{if(window.confirm('Cancelar esta compra?'))alterarStatus(r,'cancelado')}} className="text-red-400"><XCircle className="h-4 w-4"/></Button>
        </>}
       </td>
      </tr>)
      :<tr><td colSpan={9} className="p-8 text-center text-muted-foreground">Nenhuma compra encontrada.</td></tr>}
     </tbody>
    </table>
   </CardContent>
  </Card>
 </div>;
}
