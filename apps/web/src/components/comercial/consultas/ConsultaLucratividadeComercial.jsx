import React,{useState,useEffect,useCallback,useMemo}from'react';
import{TrendingUp,RefreshCw,Loader2,Wallet,ShoppingCart,Package,Search,SlidersHorizontal}from'lucide-react';
import{Button}from'@/components/ui/button';
import{Input}from'@/components/ui/input';
import{Card,CardContent,CardHeader,CardTitle}from'@/components/ui/card';
import{useToast}from'@/components/ui/use-toast';
import supabase from'@/lib/customSupabaseClient';
import{useAuth}from'@/contexts/SupabaseAuthContext';

const GREEN='hsl(var(--neon-comercial))';
const money=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const dateBR=v=>v?new Date(`${v}T12:00:00`).toLocaleDateString('pt-BR'):'—';
const INITIAL={inicio:'',fim:'',produtoId:''};

export default function ConsultaLucratividadeComercial(){
 const{user}=useAuth(),{toast}=useToast();
 const[rows,setRows]=useState([]);
 const[produtos,setProdutos]=useState([]);
 const[loading,setLoading]=useState(true);
 const[filters,setFilters]=useState(INITIAL);
 const[aplicados,setAplicados]=useState(INITIAL);

 const set=(k,v)=>setFilters(old=>({...old,[k]:v}));

 const consultar=useCallback(async()=>{
  if(!user){setRows([]);setProdutos([]);setLoading(false);return}
  if(aplicados.inicio&&aplicados.fim&&aplicados.inicio>aplicados.fim){
   toast({title:'Período inválido',description:'A data inicial não pode ser posterior à data final.',variant:'destructive'});
   return;
  }
  setLoading(true);
  try{
   const[p]=await Promise.all([
    supabase.from('comercial_produtos').select('id,nome,codigo').eq('user_id',user.id).order('nome')
   ]);
   if(p.error)throw p.error;

   let todas=[],inicio=0,lote=1000;
   while(true){
    let query=supabase.from('comercial_vendas')
     .select('id,data_venda,status,cliente_id,valor_total,comercial_venda_itens(id,produto_id,descricao,quantidade,valor_unitario,subtotal,custo_unitario_aplicado)')
     .eq('user_id',user.id).neq('status','cancelado')
     .order('data_venda',{ascending:false})
     .range(inicio,inicio+lote-1);
    if(aplicados.inicio)query=query.gte('data_venda',aplicados.inicio);
    if(aplicados.fim)query=query.lte('data_venda',aplicados.fim);
    const{data,error}=await query;
    if(error)throw error;
    todas=[...todas,...(data||[])];
    if(!data||data.length<lote)break;
    inicio+=lote;
   }

   setProdutos(p.data||[]);
   setRows(todas);
  }catch(error){
   toast({title:'Erro na consulta',description:error.message,variant:'destructive'});
  }finally{setLoading(false)}
 },[user,aplicados.inicio,aplicados.fim,toast]);

 useEffect(()=>{consultar()},[consultar]);

 const nomeProduto=id=>{
  const p=produtos.find(x=>x.id===id);
  return p?`${p.nome}${p.codigo?` - ${p.codigo}`:''}`:'Produto não identificado';
 };

 const vendasFiltradas=useMemo(()=>rows.map(v=>({
  ...v,
  itens:(v.comercial_venda_itens||[]).filter(i=>!aplicados.produtoId||i.produto_id===aplicados.produtoId)
 })).filter(v=>v.itens.length>0),[rows,aplicados.produtoId]);

 const dados=useMemo(()=>{
  const porProduto={};
  let receita=0,custo=0,itensSemCusto=0;

  const vendas=vendasFiltradas.map(v=>{
   let rv=0,cv=0,semCusto=false;

   v.itens.forEach(i=>{
    const qtd=Number(i.quantidade||0);
    const venda=Number(i.subtotal??qtd*Number(i.valor_unitario||0));
    const custoUnit=i.custo_unitario_aplicado==null?null:Number(i.custo_unitario_aplicado);
    const custoItem=custoUnit==null?null:Number((qtd*custoUnit).toFixed(2));

    rv+=venda;
    receita+=venda;

    if(custoItem==null){
     semCusto=true;
     itensSemCusto++;
    }else{
     cv+=custoItem;
     custo+=custoItem;
    }

    const id=i.produto_id||`descricao-${i.descricao||'sem-produto'}`;
    if(!porProduto[id]){
     porProduto[id]={
      id,
      nome:i.produto_id?nomeProduto(i.produto_id):(i.descricao||'Produto não identificado'),
      quantidade:0,
      receita:0,
      custo:0,
      semCusto:false
     };
    }

    const p=porProduto[id];
    p.quantidade+=qtd;
    p.receita+=venda;
    if(custoItem==null)p.semCusto=true;
    else p.custo+=custoItem;
   });

   return{...v,receita:rv,custo:cv,lucro:rv-cv,semCusto};
  });

  return{
   vendas,
   produtos:Object.values(porProduto).sort((a,b)=>b.receita-a.receita),
   receita,custo,lucro:receita-custo,itensSemCusto
  };
 },[vendasFiltradas,produtos]);

 const lucroCompleto=dados.itensSemCusto===0;

 const aplicar=()=>{
  if(filters.inicio&&filters.fim&&filters.inicio>filters.fim){
   toast({title:'Período inválido',description:'A data inicial não pode ser posterior à data final.',variant:'destructive'});
   return;
  }
  setAplicados({...filters});
 };

 const limpar=()=>{setFilters(INITIAL);setAplicados(INITIAL)};
 const campo='h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground';
 const label='mb-1 block text-[11px] font-medium text-muted-foreground';

 return <div className="space-y-4">
  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/70 p-4">
   <div className="flex items-center gap-3">
    <div className="rounded-lg border p-2.5" style={{borderColor:'hsl(var(--neon-comercial)/.3)',color:GREEN}}><TrendingUp className="h-5 w-5"/></div>
    <div>
     <p className="text-[10px] font-semibold uppercase tracking-widest" style={{color:GREEN}}>Consultas</p>
     <h1 className="text-xl font-bold text-white">Custos e Lucratividade</h1>
     <p className="text-xs text-muted-foreground">Analise receita, custo e lucro bruto das vendas.</p>
    </div>
   </div>
   <Button size="sm" variant="outline" onClick={consultar} disabled={loading}>
    <RefreshCw className="mr-1.5 h-3.5 w-3.5"/>Atualizar
   </Button>
  </div>

  <Card className="border-border bg-card/80">
   <CardContent className="p-3">
    <div className="mb-3 flex items-center gap-2">
     <SlidersHorizontal className="h-4 w-4" style={{color:GREEN}}/>
     <span className="text-sm font-semibold text-white">Filtros da consulta</span>
    </div>
    <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
     <div><label className={label}>Data inicial</label><Input className="h-9 text-xs" type="date" value={filters.inicio} onChange={e=>set('inicio',e.target.value)}/></div>
     <div><label className={label}>Data final</label><Input className="h-9 text-xs" type="date" value={filters.fim} onChange={e=>set('fim',e.target.value)}/></div>
     <div className="col-span-2 md:col-span-1">
      <label className={label}>Produto</label>
      <select className={campo} value={filters.produtoId} onChange={e=>set('produtoId',e.target.value)}>
       <option value="">Todos os produtos</option>
       {produtos.map(p=><option key={p.id} value={p.id}>{p.nome}{p.codigo?` - ${p.codigo}`:''}</option>)}
      </select>
     </div>
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
     <Button size="sm" onClick={aplicar} disabled={loading} className="h-8 font-bold text-black" style={{background:GREEN}}>
      <Search className="mr-1.5 h-3.5 w-3.5"/>Consultar
     </Button>
     <Button size="sm" variant="outline" onClick={limpar} className="h-8">Limpar filtros</Button>
     <span className="ml-auto text-[10px] text-muted-foreground">Filtros aplicados somente ao consultar.</span>
    </div>
   </CardContent>
  </Card>

  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
   <Card className="border-border bg-card"><CardContent className="p-4">
    <p className="flex items-center gap-2 text-xs text-muted-foreground"><ShoppingCart className="h-4 w-4"/>Receita das vendas</p>
    <p className="mt-2 text-xl font-bold" style={{color:GREEN}}>{money(dados.receita)}</p>
   </CardContent></Card>
   <Card className="border-border bg-card"><CardContent className="p-4">
    <p className="flex items-center gap-2 text-xs text-muted-foreground"><Package className="h-4 w-4"/>Custo dos produtos</p>
    <p className="mt-2 text-xl font-bold text-amber-400">{money(dados.custo)}</p>
   </CardContent></Card>
   <Card className="border-border bg-card"><CardContent className="p-4">
    <p className="flex items-center gap-2 text-xs text-muted-foreground"><TrendingUp className="h-4 w-4"/>Lucro bruto</p>
    <p className={`mt-2 text-xl font-bold ${lucroCompleto?'text-emerald-400':'text-gray-400'}`}>{lucroCompleto?money(dados.lucro):'Incompleto'}</p>
   </CardContent></Card>
   <Card className="border-border bg-card"><CardContent className="p-4">
    <p className="flex items-center gap-2 text-xs text-muted-foreground"><Wallet className="h-4 w-4"/>Vendas analisadas</p>
    <p className="mt-2 text-xl font-bold text-white">{dados.vendas.length}</p>
   </CardContent></Card>
  </div>

  {!lucroCompleto&&<p className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-400">Existem {dados.itensSemCusto} item(ns) sem custo histórico registrado. O lucro bruto está incompleto e não deve ser considerado definitivo.</p>}

  <Card className="border-border bg-card">
   <CardHeader className="py-3"><CardTitle className="text-sm" style={{color:GREEN}}>Lucratividade por produto</CardTitle></CardHeader>
   <CardContent className="overflow-x-auto p-0">
    <table className="w-full min-w-[750px] text-sm">
     <thead><tr className="border-y border-border bg-muted/30 text-left text-muted-foreground">
      <th className="p-3">Produto</th><th className="p-3 text-right">Quantidade</th><th className="p-3 text-right">Receita</th><th className="p-3 text-right">Custo</th><th className="p-3 text-right">Lucro bruto</th>
     </tr></thead>
     <tbody>
      {loading?<tr><td colSpan={5} className="p-8 text-center"><Loader2 className="mx-auto animate-spin"/></td></tr>
      :dados.produtos.length?dados.produtos.map(p=><tr key={p.id} className="border-b border-border">
       <td className="p-3">{p.nome}</td>
       <td className="p-3 text-right">{p.quantidade.toLocaleString('pt-BR')}</td>
       <td className="p-3 text-right">{money(p.receita)}</td>
       <td className="p-3 text-right">{money(p.custo)}</td>
       <td className={`p-3 text-right font-semibold ${p.semCusto?'text-amber-400':'text-emerald-400'}`}>{p.semCusto?'Incompleto':money(p.receita-p.custo)}</td>
      </tr>)
      :<tr><td colSpan={5} className="p-8 text-center text-muted-foreground">Nenhum produto encontrado.</td></tr>}
     </tbody>
    </table>
   </CardContent>
  </Card>

  <Card className="border-border bg-card">
   <CardHeader className="py-3"><CardTitle className="text-sm" style={{color:GREEN}}>Lucratividade por venda</CardTitle></CardHeader>
   <CardContent className="overflow-x-auto p-0">
    <table className="w-full min-w-[750px] text-sm">
     <thead><tr className="border-y border-border bg-muted/30 text-left text-muted-foreground">
      <th className="p-3">Data</th><th className="p-3">Venda</th><th className="p-3 text-right">Receita</th><th className="p-3 text-right">Custo</th><th className="p-3 text-right">Lucro bruto</th>
     </tr></thead>
     <tbody>
      {loading?<tr><td colSpan={5} className="p-8 text-center"><Loader2 className="mx-auto animate-spin"/></td></tr>
      :dados.vendas.length?dados.vendas.map(v=><tr key={v.id} className="border-b border-border">
       <td className="p-3">{dateBR(v.data_venda)}</td>
       <td className="p-3">{v.id.slice(0,8).toUpperCase()}</td>
       <td className="p-3 text-right">{money(v.receita)}</td>
       <td className="p-3 text-right">{money(v.custo)}</td>
       <td className={`p-3 text-right font-semibold ${v.semCusto?'text-amber-400':'text-emerald-400'}`}>{v.semCusto?'Incompleto':money(v.lucro)}</td>
      </tr>)
      :<tr><td colSpan={5} className="p-8 text-center text-muted-foreground">Nenhuma venda encontrada.</td></tr>}
     </tbody>
    </table>
   </CardContent>
  </Card>
 </div>;
}
