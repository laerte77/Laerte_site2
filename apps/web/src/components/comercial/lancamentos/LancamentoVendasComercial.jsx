import React,{useCallback,useEffect,useMemo,useState}from'react';
import{Plus,Trash2,ShoppingCart,RefreshCw,Loader2,XCircle,Pencil,Search,FileSpreadsheet,FileText,Printer,SlidersHorizontal}from'lucide-react';
import{Button}from'@/components/ui/button';
import{Input}from'@/components/ui/input';
import{Label}from'@/components/ui/label';
import{Textarea}from'@/components/ui/textarea';
import{Card,CardContent,CardHeader,CardTitle}from'@/components/ui/card';
import{useToast}from'@/components/ui/use-toast';
import supabase from'@/lib/customSupabaseClient';
import{useAuth}from'@/contexts/SupabaseAuthContext';
import ModalComercialPadrao from'../ModalComercialPadrao';
import jsPDF from'jspdf';
import autoTable from'jspdf-autotable';
import * as XLSX from'xlsx';

const GREEN='hsl(var(--neon-comercial))';
const FORM_ID='form-nova-venda';
const money=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const hoje=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const formatDate=v=>v?new Date(`${v}T00:00:00`).toLocaleDateString('pt-BR'):'—';
const subtotalItem=i=>Number((Math.max(0,Number(i.quantidade)||0)*Math.max(0,Number(i.valor_unitario)||0)).toFixed(2));
const newItem=()=>({produto_id:'',quantidade:'1',valor_unitario:'',custo_unitario_aplicado:null});
const numero=v=>Number(String(v??'').replace(',','.'))||0;
const INITIAL={inicio:'',fim:'',cliente:'',status:'',busca:''};

export default function LancamentoVendasComercial(){
 const{user}=useAuth(),{toast}=useToast();
 const[clientes,setClientes]=useState([]),[produtos,setProdutos]=useState([]),[vendas,setVendas]=useState([]),[custos,setCustos]=useState({});
 const[modalOpen,setModalOpen]=useState(false),[editId,setEditId]=useState(null),[editVenda,setEditVenda]=useState(null);
 const[dataVenda,setDataVenda]=useState(hoje),[clienteId,setClienteId]=useState(''),[forma,setForma]=useState('PIX'),[observacoes,setObservacoes]=useState('');
 const[itens,setItens]=useState([newItem()]),[statusPagamento,setStatusPagamento]=useState('pendente'),[valorPago,setValorPago]=useState('0.00');
 const[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[deleting,setDeleting]=useState(false);
 const[filters,setFilters]=useState(INITIAL),[aplicados,setAplicados]=useState(INITIAL);

 const setFiltro=(k,v)=>setFilters(old=>({...old,[k]:v}));

 const carregar=useCallback(async()=>{
  if(!user){setClientes([]);setProdutos([]);setVendas([]);setCustos({});setLoading(false);return}
  setLoading(true);
  try{
   const[c,p]=await Promise.all([
    supabase.from('comercial_clientes').select('id,nome,ativo').eq('user_id',user.id).order('nome'),
    supabase.from('comercial_produtos').select('id,nome,codigo,unidade,ativo').eq('user_id',user.id).order('nome')
   ]);
   if(c.error||p.error)throw c.error||p.error;

   let todasCompras=[],inicioCustos=0,loteCustos=1000;
   while(true){
    const{data,error}=await supabase.from('comercial_compras_custos')
     .select('produto_id,custo_unitario,data_compra,created_at,status')
     .eq('user_id',user.id)
     .neq('status','cancelado')
     .order('data_compra',{ascending:false})
     .order('created_at',{ascending:false})
     .range(inicioCustos,inicioCustos+loteCustos-1);
    if(error)throw error;
    todasCompras=[...todasCompras,...(data||[])];
    if(!data||data.length<loteCustos)break;
    inicioCustos+=loteCustos;
   }

   let todasVendas=[],inicioVendas=0,loteVendas=1000;
   while(true){
    const{data,error}=await supabase.from('comercial_vendas')
     .select('id,data_venda,status,forma_pagamento,observacoes,valor_total,valor_recebido,data_recebimento,cliente_id,comercial_venda_itens(id,descricao,quantidade,valor_unitario,subtotal,produto_id,custo_unitario_aplicado)')
     .eq('user_id',user.id)
     .order('data_venda',{ascending:false})
     .range(inicioVendas,inicioVendas+loteVendas-1);
    if(error)throw error;
    todasVendas=[...todasVendas,...(data||[])];
    if(!data||data.length<loteVendas)break;
    inicioVendas+=loteVendas;
   }

   const mapa={};
   todasCompras.forEach(r=>{
    if(mapa[r.produto_id]===undefined)mapa[r.produto_id]=Number(r.custo_unitario);
   });

   setClientes(c.data||[]);
   setProdutos(p.data||[]);
   setVendas(todasVendas);
   setCustos(mapa);
  }catch(error){
   toast({title:'Erro ao carregar vendas e custos',description:error.message,variant:'destructive'});
  }finally{setLoading(false)}
 },[user,toast]);

 useEffect(()=>{carregar()},[carregar]);

 const limparFormulario=()=>{
  setEditId(null);setEditVenda(null);setDataVenda(hoje());setClienteId('');setForma('PIX');
  setObservacoes('');setItens([newItem()]);setStatusPagamento('pendente');setValorPago('0.00');
 };
 const abrirModal=()=>{limparFormulario();setModalOpen(true)};

 const editar=v=>{
  if(v.status==='cancelado')return;
  setEditId(v.id);setEditVenda(v);setDataVenda(v.data_venda||hoje());
  setClienteId(v.cliente_id||'');setForma(v.forma_pagamento||'PIX');setObservacoes(v.observacoes||'');
  setItens((v.comercial_venda_itens||[]).map(i=>({
   id:i.id,produto_id:i.produto_id||'',quantidade:String(i.quantidade),
   valor_unitario:String(i.valor_unitario),
   custo_unitario_aplicado:i.custo_unitario_aplicado==null?null:Number(i.custo_unitario_aplicado)
  })));
  setStatusPagamento(v.status==='recebido'?'recebido':v.status==='parcial'?'parcial':'pendente');
  setValorPago(String(Number(v.valor_recebido||0).toFixed(2)));setModalOpen(true);
 };

 const alterarItem=(index,field,value)=>setItens(old=>old.map((item,i)=>i===index?{...item,[field]:value}:item));
 const total=useMemo(()=>Number(itens.reduce((sum,item)=>sum+subtotalItem(item),0).toFixed(2)),[itens]);
 const pagoCalculado=statusPagamento==='recebido'?total:statusPagamento==='pendente'?0:numero(valorPago);
 const restante=Math.max(0,Number((total-pagoCalculado).toFixed(2)));

 const custoDoItem=i=>{
  if(i.id){
   const original=(editVenda?.comercial_venda_itens||[]).find(x=>x.id===i.id);
   if(original&&original.produto_id===i.produto_id)return original.custo_unitario_aplicado==null?null:Number(original.custo_unitario_aplicado);
  }
  return custos[i.produto_id]??null;
 };
 const lucroDoItem=i=>{
  const custo=custoDoItem(i);
  return custo==null?null:Number((subtotalItem(i)-custo*Number(i.quantidade||0)).toFixed(2));
 };
 const lucroTotal=itens.reduce((s,i)=>s+(lucroDoItem(i)??0),0);
 const custoIncompleto=itens.some(i=>i.produto_id&&custoDoItem(i)==null);

 const salvar=async e=>{
  e.preventDefault();
  if(!user||saving)return;
  const validos=itens.filter(i=>i.produto_id&&Number(i.quantidade)>0&&String(i.valor_unitario).trim()!==''&&Number(i.valor_unitario)>=0);
  if(!dataVenda||validos.length!==itens.length||!validos.length){
   toast({title:'Confira os dados da venda',description:'Informe a data, selecione os produtos e preencha quantidades e preços válidos.',variant:'destructive'});return;
  }
  if(statusPagamento==='parcial'&&!(pagoCalculado>0&&pagoCalculado<total)){
   toast({title:'Valor pago inválido',description:'O valor pago precisa ser maior que zero e menor que o total da venda.',variant:'destructive'});return;
  }
  if(statusPagamento==='recebido'&&total<=0){
   toast({title:'Total inválido',description:'Adicione produtos com valores válidos.',variant:'destructive'});return;
  }
  if(pagoCalculado>total){
   toast({title:'Valor pago inválido',description:'O valor recebido não pode ultrapassar o total da venda.',variant:'destructive'});return;
  }

  setSaving(true);
  let vendaId=editId;
  try{
   const cabecalho={cliente_id:clienteId||null,data_venda:dataVenda,forma_pagamento:forma,observacoes:observacoes.trim()||null};

   if(editId){
    if(editVenda?.status==='cancelado')throw new Error('Uma venda cancelada não pode ser editada.');
    const{error:headerError}=await supabase.from('comercial_vendas').update(cabecalho).eq('id',editId).eq('user_id',user.id);
    if(headerError)throw headerError;

    const idsAtuais=itens.filter(i=>i.id).map(i=>i.id);
    const idsOriginais=(editVenda.comercial_venda_itens||[]).map(i=>i.id);
    const removidos=idsOriginais.filter(id=>!idsAtuais.includes(id));
    if(removidos.length){
     const{error}=await supabase.from('comercial_venda_itens').delete().in('id',removidos).eq('venda_id',editId).eq('user_id',user.id);
     if(error)throw error;
    }

    for(const i of validos.filter(x=>x.id)){
     const produto=produtos.find(p=>p.id===i.produto_id),quantidade=Number(i.quantidade),valorUnitario=Number(i.valor_unitario);
     const custo=custoDoItem(i);
     const{error}=await supabase.from('comercial_venda_itens').update({
      produto_id:i.produto_id,descricao:produto?.nome||'Produto',quantidade,valor_unitario:valorUnitario,
      subtotal:Number((quantidade*valorUnitario).toFixed(2)),custo_unitario_aplicado:custo
     }).eq('id',i.id).eq('venda_id',editId).eq('user_id',user.id);
     if(error)throw error;
    }

    const novos=validos.filter(i=>!i.id).map(i=>{
     const produto=produtos.find(p=>p.id===i.produto_id),quantidade=Number(i.quantidade),valorUnitario=Number(i.valor_unitario);
     return{user_id:user.id,venda_id:editId,produto_id:i.produto_id,descricao:produto?.nome||'Produto',quantidade,valor_unitario:valorUnitario,subtotal:Number((quantidade*valorUnitario).toFixed(2)),custo_unitario_aplicado:custoDoItem(i)};
    });
    if(novos.length){
     const{error}=await supabase.from('comercial_venda_itens').insert(novos);
     if(error)throw error;
    }

    const{error:paymentError}=await supabase.from('comercial_vendas').update({
     valor_recebido:pagoCalculado,status:statusPagamento,data_recebimento:pagoCalculado>0?hoje():null
    }).eq('id',editId).eq('user_id',user.id);
    if(paymentError)throw paymentError;
    toast({title:'Venda atualizada',description:'Os dados, pagamentos e custos históricos foram atualizados.'});
   }else{
    const{data:venda,error:vendaError}=await supabase.from('comercial_vendas').insert({
     user_id:user.id,...cabecalho,valor_total:0,valor_recebido:0,status:'pendente'
    }).select('id').single();
    if(vendaError)throw vendaError;
    vendaId=venda.id;

    const itensBanco=validos.map(i=>{
     const produto=produtos.find(p=>p.id===i.produto_id),quantidade=Number(i.quantidade),valorUnitario=Number(i.valor_unitario);
     return{user_id:user.id,venda_id:vendaId,produto_id:i.produto_id,descricao:produto?.nome||'Produto',quantidade,valor_unitario:valorUnitario,subtotal:Number((quantidade*valorUnitario).toFixed(2)),custo_unitario_aplicado:custoDoItem(i)};
    });
    const{error:itemError}=await supabase.from('comercial_venda_itens').insert(itensBanco);
    if(itemError)throw itemError;

    const{error:paymentError}=await supabase.from('comercial_vendas').update({
     valor_recebido:pagoCalculado,status:statusPagamento,data_recebimento:pagoCalculado>0?hoje():null
    }).eq('id',vendaId).eq('user_id',user.id);
    if(paymentError)throw paymentError;
    toast({title:'Venda registrada!',description:'A venda foi salva com o custo histórico de cada produto.'});
    limparFormulario();
   }
   await carregar();
  }catch(error){
   toast({title:editId?'Erro ao atualizar venda':'Não foi possível registrar a venda',description:error.message,variant:'destructive'});
   await carregar();
  }finally{setSaving(false)}
 };

 const excluir=async venda=>{
  if(!user||deleting||saving)return;
  if(!window.confirm('Deseja realmente excluir esta venda? Os itens e as movimentações de estoque relacionadas também serão removidos.'))return;
  setDeleting(true);
  try{
   const{error}=await supabase.rpc('comercial_excluir_venda',{p_venda_id:venda.id});
   if(error)throw error;
   toast({title:'Venda excluída',description:'A venda, os itens e as movimentações relacionadas foram removidos.'});
   if(editId===venda.id){limparFormulario();setModalOpen(false)}
   await carregar();
  }catch(error){
   toast({title:'Erro ao excluir venda',description:error.message,variant:'destructive'});
  }finally{setDeleting(false)}
 };

 const cancelar=async venda=>{
  if(!user||deleting||saving||venda.status==='cancelado')return;
  if(!window.confirm('Deseja cancelar esta venda? O estoque dos produtos será estornado automaticamente.'))return;
  try{
   const{error}=await supabase.from('comercial_vendas').update({status:'cancelado'}).eq('id',venda.id).eq('user_id',user.id);
   if(error)throw error;
   toast({title:'Venda cancelada',description:'O banco processou o estorno do estoque.'});
   await carregar();
  }catch(error){
   toast({title:'Erro ao cancelar venda',description:error.message,variant:'destructive'});
  }
 };

 const produtoNome=id=>produtos.find(p=>p.id===id)?.nome||'Produto';
 const clienteNome=id=>clientes.find(c=>c.id===id)?.nome||'Consumidor não identificado';
 const statusInfo={
  pendente:{texto:'Devendo',cor:'text-amber-400'},
  parcial:{texto:'Pago parcialmente',cor:'text-blue-400'},
  recebido:{texto:'Pago',cor:'text-emerald-400'},
  cancelado:{texto:'Cancelado',cor:'text-red-400'}
 };

 const vendasFiltradas=useMemo(()=>vendas.filter(v=>{
  if(aplicados.inicio&&v.data_venda<aplicados.inicio)return false;
  if(aplicados.fim&&v.data_venda>aplicados.fim)return false;
  if(aplicados.cliente&&v.cliente_id!==aplicados.cliente)return false;
  if(aplicados.status&&v.status!==aplicados.status)return false;
  if(aplicados.busca){
   const termo=aplicados.busca.toLocaleLowerCase('pt-BR');
   const nome=clienteNome(v.cliente_id).toLocaleLowerCase('pt-BR');
   const id=v.id.toLowerCase();
   const itensTexto=(v.comercial_venda_itens||[]).map(i=>`${i.descricao||produtoNome(i.produto_id)} ${i.quantidade}`).join(' ').toLocaleLowerCase('pt-BR');
   if(!nome.includes(termo)&&!id.includes(termo)&&!itensTexto.includes(termo))return false;
  }
  return true;
 }),[vendas,aplicados,clientes,produtos]);

 const totalFiltrado=useMemo(()=>vendasFiltradas.reduce((s,v)=>s+Number(v.valor_total||0),0),[vendasFiltradas]);
 const pagoFiltrado=useMemo(()=>vendasFiltradas.reduce((s,v)=>s+Number(v.valor_recebido||0),0),[vendasFiltradas]);
 const restanteFiltrado=useMemo(()=>vendasFiltradas.reduce((s,v)=>s+Math.max(0,Number(v.valor_total||0)-Number(v.valor_recebido||0)),0),[vendasFiltradas]);

 const dadosExportacao=vendasFiltradas.map(v=>({
  Data:formatDate(v.data_venda),
  Cliente:clienteNome(v.cliente_id),
  Itens:(v.comercial_venda_itens||[]).map(i=>`${i.descricao||produtoNome(i.produto_id)} (${i.quantidade})`).join(', '),
  Pagamento:v.forma_pagamento||'',
  Total:Number(v.valor_total||0),
  Pago:Number(v.valor_recebido||0),
  Restante:Math.max(0,Number(v.valor_total||0)-Number(v.valor_recebido||0)),
  Situação:statusInfo[v.status]?.texto||v.status
 }));

 const exportarExcel=()=>{
  if(!dadosExportacao.length)return toast({title:'Nenhuma venda para exportar',variant:'destructive'});
  const ws=XLSX.utils.json_to_sheet(dadosExportacao);
  ws['!cols']=[{wch:14},{wch:25},{wch:45},{wch:22},{wch:16},{wch:16},{wch:16},{wch:22}];
  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,ws,'Vendas');
  XLSX.writeFile(wb,'lancamentos_vendas.xlsx');
 };

 const exportarPDF=()=>{
  if(!dadosExportacao.length)return toast({title:'Nenhuma venda para exportar',variant:'destructive'});
  const doc=new jsPDF({orientation:'landscape',unit:'mm',format:'a4'});
  doc.setFontSize(16);doc.text('LANÇAMENTOS DE VENDAS',14,16);
  doc.setFontSize(9);doc.text(`Registros: ${vendasFiltradas.length} | Total: ${money(totalFiltrado)} | Pago: ${money(pagoFiltrado)} | Restante: ${money(restanteFiltrado)}`,14,23);
  autoTable(doc,{
   startY:29,
   head:[['Data','Cliente','Itens','Pagamento','Total','Pago','Restante','Situação']],
   body:dadosExportacao.map(r=>[r.Data,r.Cliente,r.Itens,r.Pagamento,money(r.Total),money(r.Pago),money(r.Restante),r.Situação]),
   styles:{fontSize:7,cellPadding:2,overflow:'linebreak'},
   headStyles:{fillColor:[30,45,32],textColor:[255,255,255]}
  });
  doc.save('lancamentos_vendas.pdf');
 };

 const imprimir=()=>{
  if(!dadosExportacao.length)return toast({title:'Nenhuma venda para imprimir',variant:'destructive'});
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
  const linhas=dadosExportacao.map(r=>`<tr><td>${esc(r.Data)}</td><td>${esc(r.Cliente)}</td><td>${esc(r.Itens)}</td><td>${esc(r.Pagamento)}</td><td>${esc(money(r.Total))}</td><td>${esc(money(r.Pago))}</td><td>${esc(money(r.Restante))}</td><td>${esc(r.Situação)}</td></tr>`).join('');
  const win=window.open('','_blank');
  if(!win)return toast({title:'Impressão bloqueada',description:'Permita a abertura de janelas para imprimir.',variant:'destructive'});
  win.document.write(`<html><head><title>Lançamentos de Vendas</title><style>body{font-family:Arial;padding:20px;color:#222}table{width:100%;border-collapse:collapse;font-size:10px}th,td{border:1px solid #ccc;padding:7px;text-align:left}th{background:#eee}h1{font-size:20px}</style></head><body><h1>Lançamentos de Vendas</h1><p>Registros: ${vendasFiltradas.length} | Total: ${esc(money(totalFiltrado))} | Pago: ${esc(money(pagoFiltrado))} | Restante: ${esc(money(restanteFiltrado))}</p><table><thead><tr><th>Data</th><th>Cliente</th><th>Itens</th><th>Pagamento</th><th>Total</th><th>Pago</th><th>Restante</th><th>Situação</th></tr></thead><tbody>${linhas}</tbody></table><script>window.onload=function(){window.print()}</script></body></html>`);
  win.document.close();
 };

 const aplicarFiltros=()=>{
  if(filters.inicio&&filters.fim&&filters.inicio>filters.fim)return toast({title:'Período inválido',description:'A data inicial não pode ser posterior à data final.',variant:'destructive'});
  setAplicados({...filters});
 };
 const limparFiltros=()=>{setFilters(INITIAL);setAplicados(INITIAL)};

 return <div className="space-y-5">
  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/70 p-5">
   <div className="flex items-center gap-3">
    <div className="rounded-xl border p-3" style={{borderColor:'hsl(var(--neon-comercial)/.3)',color:GREEN}}><ShoppingCart/></div>
    <div><p className="text-xs font-semibold uppercase tracking-widest" style={{color:GREEN}}>Lançamentos</p><h1 className="text-2xl font-bold text-white">Vendas</h1><p className="text-sm text-muted-foreground">Registre vendas e acompanhe os lançamentos.</p></div>
   </div>
   <div className="flex flex-wrap gap-2">
    <Button size="sm" variant="outline" onClick={carregar} disabled={loading||deleting||saving}><RefreshCw className="mr-1.5 h-4 w-4"/>Atualizar</Button>
    <Button size="sm" variant="outline" onClick={exportarExcel}><FileSpreadsheet className="mr-1.5 h-4 w-4"/>Excel</Button>
    <Button size="sm" variant="outline" onClick={exportarPDF}><FileText className="mr-1.5 h-4 w-4"/>PDF</Button>
    <Button size="sm" variant="outline" onClick={imprimir}><Printer className="mr-1.5 h-4 w-4"/>Imprimir</Button>
    <Button size="sm" onClick={abrirModal} disabled={deleting||saving} className="font-bold text-black" style={{background:GREEN}}><Plus className="mr-1.5 h-4 w-4"/>Nova venda</Button>
   </div>
  </div>

  <Card className="border-border bg-card/80">
   <CardContent className="p-3">
    <div className="mb-3 flex items-center gap-2"><SlidersHorizontal className="h-4 w-4" style={{color:GREEN}}/><span className="text-sm font-semibold text-white">Filtros do histórico</span></div>
    <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
     <div><label className="mb-1 block text-[11px] text-muted-foreground">Data inicial</label><Input type="date" className="h-9 text-xs" value={filters.inicio} onChange={e=>setFiltro('inicio',e.target.value)}/></div>
     <div><label className="mb-1 block text-[11px] text-muted-foreground">Data final</label><Input type="date" className="h-9 text-xs" value={filters.fim} onChange={e=>setFiltro('fim',e.target.value)}/></div>
     <div><label className="mb-1 block text-[11px] text-muted-foreground">Cliente</label><select className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground" value={filters.cliente} onChange={e=>setFiltro('cliente',e.target.value)}><option value="">Todos</option>{clientes.map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}</select></div>
     <div><label className="mb-1 block text-[11px] text-muted-foreground">Situação</label><select className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground" value={filters.status} onChange={e=>setFiltro('status',e.target.value)}><option value="">Todas</option><option value="recebido">Pago</option><option value="pendente">Devendo</option><option value="parcial">Pago parcialmente</option><option value="cancelado">Cancelado</option></select></div>
     <div><label className="mb-1 block text-[11px] text-muted-foreground">Pesquisar</label><Input className="h-9 text-xs" placeholder="Cliente, produto ou código..." value={filters.busca} onChange={e=>setFiltro('busca',e.target.value)}/></div>
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
     <Button size="sm" onClick={aplicarFiltros} disabled={loading} className="h-8 font-bold text-black" style={{background:GREEN}}><Search className="mr-1.5 h-3.5 w-3.5"/>Filtrar</Button>
     <Button size="sm" variant="outline" onClick={limparFiltros} className="h-8">Limpar</Button>
     <span className="ml-auto text-[10px] text-muted-foreground">{vendasFiltradas.length} registro(s) encontrado(s)</span>
    </div>
   </CardContent>
  </Card>

  <div className="grid gap-3 sm:grid-cols-3">
   <Card className="border-border bg-card"><CardContent className="p-3"><p className="text-xs text-muted-foreground">Total das vendas</p><p className="mt-1 text-lg font-bold" style={{color:GREEN}}>{money(totalFiltrado)}</p></CardContent></Card>
   <Card className="border-border bg-card"><CardContent className="p-3"><p className="text-xs text-muted-foreground">Valor recebido</p><p className="mt-1 text-lg font-bold text-emerald-400">{money(pagoFiltrado)}</p></CardContent></Card>
   <Card className="border-border bg-card"><CardContent className="p-3"><p className="text-xs text-muted-foreground">Valor restante</p><p className="mt-1 text-lg font-bold text-amber-400">{money(restanteFiltrado)}</p></CardContent></Card>
  </div>

  <ModalComercialPadrao open={modalOpen} onClose={()=>!saving&&!deleting&&setModalOpen(false)}
   title={editId?'Editar venda':'Nova venda'} description="Informe os dados da venda, os produtos e a situação do pagamento." icon={ShoppingCart}
   footer={<>
    <Button type="button" variant="outline" onClick={()=>setModalOpen(false)} disabled={saving||deleting}>Fechar</Button>
    <Button type="submit" form={FORM_ID} disabled={saving||deleting||!produtos.some(p=>p.ativo)} className="font-bold text-black" style={{background:GREEN}}>
     {saving?<Loader2 className="mr-2 h-4 w-4 animate-spin"/>:editId?<Pencil className="mr-2 h-4 w-4"/>:<Plus className="mr-2 h-4 w-4"/>}{editId?'Salvar alterações':'Salvar venda'}
    </Button>
   </>}>
   <form id={FORM_ID} onSubmit={salvar} className="space-y-5">
    <div className="grid gap-4 sm:grid-cols-2">
     <div className="space-y-2"><Label>Data da venda</Label><Input type="date" required value={dataVenda} onChange={e=>setDataVenda(e.target.value)}/></div>
     <div className="space-y-2"><Label>Cliente</Label><select value={clienteId} onChange={e=>setClienteId(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-white"><option value="">Consumidor não identificado</option>{clientes.filter(c=>c.ativo||c.id===clienteId).map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}</select></div>
     <div className="space-y-2 sm:col-span-2"><Label>Forma de pagamento</Label><select value={forma} onChange={e=>setForma(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-white">{['PIX','DINHEIRO','CARTÃO DE CRÉDITO','CARTÃO DE DÉBITO','TRANSFERÊNCIA','A PRAZO','OUTRO'].map(x=><option key={x}>{x}</option>)}</select></div>
    </div>

    <div className="space-y-3">
     <div className="flex flex-wrap items-center justify-between gap-2"><Label>Produtos da venda</Label><Button type="button" size="sm" variant="outline" onClick={()=>setItens(v=>[...v,newItem()])}><Plus className="mr-1 h-4 w-4"/>Adicionar produto</Button></div>
     {itens.map((item,index)=>{
      const custo=custoDoItem(item),lucro=lucroDoItem(item);
      return <div key={item.id||`novo-${index}`} className="space-y-3 rounded-xl border border-border p-3">
       <div className="flex items-center justify-between"><span className="text-sm font-semibold text-gray-300">Produto {index+1}</span><Button type="button" variant="ghost" size="icon" disabled={itens.length===1} onClick={()=>setItens(v=>v.filter((_,i)=>i!==index))} className="text-red-400"><Trash2 className="h-4 w-4"/></Button></div>
       <div className="space-y-2"><Label>Produto</Label><select required value={item.produto_id} onChange={e=>alterarItem(index,'produto_id',e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-white"><option value="">Selecione um produto</option>{produtos.filter(p=>p.ativo||p.id===item.produto_id).map(p=><option key={p.id} value={p.id}>{p.nome}{p.codigo?` (${p.codigo})`:''}</option>)}</select></div>
       <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-2"><Label>Quantidade</Label><Input required type="number" min="0.001" step="0.001" value={item.quantidade} onChange={e=>alterarItem(index,'quantidade',e.target.value)}/></div>
        <div className="space-y-2"><Label>Preço unitário (R$)</Label><Input required type="number" min="0" step="0.01" value={item.valor_unitario} onChange={e=>alterarItem(index,'valor_unitario',e.target.value)}/></div>
        <div className="space-y-2"><Label>Subtotal (R$)</Label><Input readOnly value={money(subtotalItem(item))} className="font-semibold"/></div>
       </div>
       <div className="grid gap-3 rounded-lg bg-muted/20 p-3 sm:grid-cols-2">
        <div><p className="text-xs text-muted-foreground">Custo unitário aplicado</p><p className="font-semibold text-gray-200">{custo==null?'Sem custo cadastrado':money(custo)}</p></div>
        <div><p className="text-xs text-muted-foreground">Lucro bruto do item</p><p className={`font-semibold ${lucro==null?'text-gray-400':lucro>=0?'text-emerald-400':'text-red-400'}`}>{lucro==null?'Indisponível':money(lucro)}</p></div>
       </div>
      </div>
     })}
    </div>

    <div className="space-y-2"><Label>Observações</Label><Textarea rows={2} value={observacoes} onChange={e=>setObservacoes(e.target.value)} placeholder="Informações adicionais..."/></div>

    <div className="space-y-4 rounded-xl border border-[hsl(var(--neon-comercial)/.3)] bg-[hsl(var(--neon-comercial)/.05)] p-4">
     <div className="grid gap-3 sm:grid-cols-2">
      <div><p className="text-sm text-gray-400">Total da venda</p><p className="text-2xl font-bold" style={{color:GREEN}}>{money(total)}</p></div>
      <div><p className="text-sm text-gray-400">Lucro bruto estimado</p><p className={`text-2xl font-bold ${custoIncompleto?'text-gray-400':'text-emerald-400'}`}>{custoIncompleto?'Parcial':money(lucroTotal)}</p></div>
     </div>
     {custoIncompleto&&<p className="text-xs text-amber-400">Há produtos sem histórico de compra. O lucro exibido não inclui esses itens.</p>}
     <div className="space-y-2"><Label>Status do pagamento</Label><select value={statusPagamento} onChange={e=>{const value=e.target.value;setStatusPagamento(value);if(value==='recebido')setValorPago(total.toFixed(2));if(value==='pendente')setValorPago('0.00')}} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-white"><option value="recebido">Pago</option><option value="pendente">Devendo</option><option value="parcial">Pago parcialmente</option></select></div>
     {statusPagamento==='parcial'?<div className="grid gap-3 sm:grid-cols-2"><div className="space-y-2"><Label>Valor pago (R$)</Label><Input type="number" min="0.01" max={Math.max(0,total-0.01)} step="0.01" value={valorPago} onChange={e=>setValorPago(e.target.value)}/></div><div className="space-y-2"><Label>Valor restante (R$)</Label><Input readOnly value={money(restante)} className="font-semibold"/></div></div>:<div className="grid gap-3 sm:grid-cols-2"><div><p className="text-xs text-muted-foreground">Valor pago</p><p className="font-semibold text-emerald-400">{money(pagoCalculado)}</p></div><div><p className="text-xs text-muted-foreground">Valor restante</p><p className="font-semibold text-amber-400">{money(restante)}</p></div></div>}
    </div>
   </form>
  </ModalComercialPadrao>

  <Card className="border-border bg-card">
   <CardHeader className="py-3"><CardTitle style={{color:GREEN}}>Histórico de vendas</CardTitle></CardHeader>
   <CardContent className="overflow-x-auto p-0">
    <table className="w-full min-w-[1150px] text-sm">
     <thead><tr className="border-y border-border bg-muted/30 text-left text-muted-foreground"><th className="p-3">Data</th><th className="p-3">Cliente</th><th className="p-3">Itens</th><th className="p-3">Pagamento</th><th className="p-3 text-right">Total</th><th className="p-3 text-right">Pago</th><th className="p-3 text-right">Restante</th><th className="p-3">Situação</th><th className="p-3 text-right">Ações</th></tr></thead>
     <tbody>
      {loading?<tr><td colSpan={9} className="p-8 text-center"><Loader2 className="mx-auto animate-spin"/></td></tr>:vendasFiltradas.length?vendasFiltradas.map(v=>{
       const status=statusInfo[v.status]||{texto:v.status,cor:'text-gray-400'};
       const restanteVenda=Math.max(0,Number((Number(v.valor_total||0)-Number(v.valor_recebido||0)).toFixed(2)));
       const lucroVenda=(v.comercial_venda_itens||[]).reduce((s,i)=>s+(i.custo_unitario_aplicado==null?0:(Number(i.subtotal||0)-Number(i.custo_unitario_aplicado)*Number(i.quantidade))),0);
       const semCusto=(v.comercial_venda_itens||[]).some(i=>i.custo_unitario_aplicado==null);
       return <tr key={v.id} className="border-b border-border">
        <td className="p-3">{formatDate(v.data_venda)}</td><td className="p-3">{clienteNome(v.cliente_id)}</td>
        <td className="max-w-[240px] p-3">{(v.comercial_venda_itens||[]).map(i=>`${i.descricao||produtoNome(i.produto_id)} (${i.quantidade})`).join(', ')||'—'}</td>
        <td className="p-3">{v.forma_pagamento||'—'}</td><td className="p-3 text-right font-semibold">{money(v.valor_total)}</td>
        <td className="p-3 text-right text-emerald-400">{money(v.valor_recebido)}</td><td className="p-3 text-right text-amber-400">{money(restanteVenda)}</td>
        <td className={`p-3 ${status.cor}`}>{status.texto}</td>
        <td className="p-3 text-right whitespace-nowrap">
         {v.status!=='cancelado'&&<><Button size="sm" variant="ghost" onClick={()=>editar(v)} disabled={deleting||saving} className="text-emerald-400"><Pencil className="mr-1 h-4 w-4"/>Editar</Button><Button size="sm" variant="ghost" onClick={()=>cancelar(v)} disabled={deleting||saving} className="text-orange-400"><XCircle className="mr-1 h-4 w-4"/>Cancelar</Button></>}
         <Button size="sm" variant="ghost" onClick={()=>excluir(v)} disabled={deleting||saving} className="text-red-400">{deleting?<Loader2 className="mr-1 h-4 w-4 animate-spin"/>:<Trash2 className="mr-1 h-4 w-4"/>}Excluir</Button>
         <p className="mt-1 text-xs text-muted-foreground">Lucro: {semCusto?'Incompleto':money(lucroVenda)}</p>
        </td>
       </tr>;
      }):<tr><td colSpan={9} className="p-8 text-center text-muted-foreground">Nenhuma venda encontrada.</td></tr>}
     </tbody>
    </table>
   </CardContent>
  </Card>
 </div>;
}
