import React,{useState,useEffect,useCallback,useMemo}from'react';
import{TrendingUp,RefreshCw,Loader2,Wallet,ShoppingCart,Package}from'lucide-react';
import{Button}from'@/components/ui/button';
import{Input}from'@/components/ui/input';
import{Label}from'@/components/ui/label';
import{Card,CardContent,CardHeader,CardTitle}from'@/components/ui/card';
import{useToast}from'@/components/ui/use-toast';
import supabase from'@/lib/customSupabaseClient';
import{useAuth}from'@/contexts/SupabaseAuthContext';

const GREEN='hsl(var(--neon-comercial))';
const money=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const dateBR=v=>v?new Date(`${v}T12:00:00`).toLocaleDateString('pt-BR'):'—';

export default function ConsultaLucratividadeComercial(){
 const{user}=useAuth(),{toast}=useToast();
 const[rows,setRows]=useState([]),[produtos,setProdutos]=useState([]);
 const[loading,setLoading]=useState(true);
 const[inicio,setInicio]=useState('');
 const[fim,setFim]=useState('');
 const[produtoId,setProdutoId]=useState('');

 const consultar=useCallback(async()=>{
  if(!user){setRows([]);setLoading(false);return}
  if(inicio&&fim&&inicio>fim){
   toast({title:'Período inválido',description:'A data inicial não pode ser posterior à data final.',variant:'destructive'});
   return;
  }
  setLoading(true);
  let query=supabase.from('comercial_vendas')
   .select('id,data_venda,status,cliente_id,valor_total,comercial_venda_itens(id,produto_id,descricao,quantidade,valor_unitario,subtotal,custo_unitario_aplicado)')
   .eq('user_id',user.id).neq('status','cancelado')
   .order('data_venda',{ascending:false}).limit(5000);
  if(inicio)query=query.gte('data_venda',inicio);
  if(fim)query=query.lte('data_venda',fim);

  const[p,v]=await Promise.all([
   supabase.from('comercial_produtos').select('id,nome,codigo').eq('user_id',user.id).order('nome'),
   query
  ]);
  if(p.error||v.error){
   toast({title:'Erro na consulta',description:(p.error||v.error).message,variant:'destructive'});
   setLoading(false);return;
  }
  setProdutos(p.data||[]);setRows(v.data||[]);setLoading(false);
 },[user,inicio,fim,toast]);

 useEffect(()=>{consultar()},[consultar]);

 const vendasFiltradas=useMemo(()=>rows.map(v=>({
  ...v,
  itens:(v.comercial_venda_itens||[]).filter(i=>!produtoId||i.produto_id===produtoId)
 })).filter(v=>v.itens.length>0),[rows,produtoId]);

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
    if(custoItem==null){semCusto=true;itensSemCusto++}
    else{cv+=custoItem;custo+=custoItem}
    receita+=venda;
    const id=i.produto_id||i.descricao||'sem-produto';
    if(!porProduto[id])porProduto[id]={id,nome:i.descricao||'Produto',quantidade:0,receita:0,custo:0,semCusto:false};
    const p=porProduto[id];
    p.quantidade+=qtd;p.receita+=venda;
    if(custoItem==null)p.semCusto=true;
    else p.custo+=custoItem;
   });
   return{...v,receita:rv,custo:cv,lucro:rv-cv,semCusto};
  });
  return{vendas,produtos:Object.values(porProduto).sort((a,b)=>b.receita-a.receita),receita,custo,lucro:receita-custo,itensSemCusto};
 },[vendasFiltradas]);

 const lucroCompleto=dados.itensSemCusto===0;
 const limpar=()=>{setInicio('');setFim('');setProdutoId('')};

 return <div className="space-y-5">
  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/70 p-5">
   <div className="flex items-center gap-3">
    <div className="rounded-xl border p-3" style={{borderColor:'hsl(var(--neon-comercial)/.3)',color:GREEN}}><TrendingUp/></div>
    <div>
     <p className="text-xs font-semibold uppercase tracking-widest" style={{color:GREEN}}>Consultas</p>
     <h1 className="text-2xl font-bold text-white">Custos e Lucratividade</h1>
     <p className="text-sm text-muted-foreground">Analise receita, custo e lucro bruto das vendas.</p>
    </div>
   </div>
   <Button variant="outline" onClick={consultar} disabled={loading}><RefreshCw className="mr-2 h-4 w-4"/>Atualizar</Button>
  </div>

  <Card className="border-border bg-card">
   <CardHeader><CardTitle style={{color:GREEN}}>Filtros</CardTitle></CardHeader>
   <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
    <div className="space-y-2"><Label>Data inicial</Label><Input type="date" value={inicio} onChange={e=>setInicio(e.target.value)}/></div>
    <div className="space-y-2"><Label>Data final</Label><Input type="date" value={fim} onChange={e=>setFim(e.target.value)}/></div>
    <div className="space-y-2">
     <Label>Produto</Label>
     <select value={produtoId} onChange={e=>setProdutoId(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-white">
      <option value="">Todos os produtos</option>
      {produtos.map(p=><option key={p.id} value={p.id}>{p.nome}{p.codigo?` - ${p.codigo}`:''}</option>)}
     </select>
    </div>
    <div className="flex gap-2 sm:col-span-2 lg:col-span-3">
     <Button onClick={consultar} disabled={loading} className="font-bold text-black" style={{background:GREEN}}>Consultar</Button>
     <Button variant="outline" onClick={limpar}>Limpar filtros</Button>
    </div>
   </CardContent>
  </Card>

  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
   <Card className="border-border bg-card"><CardContent className="p-4"><p className="flex items-center gap-2 text-xs text-muted-foreground"><ShoppingCart className="h-4 w-4"/>Receita das vendas</p><p className="mt-2 text-xl font-bold" style={{color:GREEN}}>{money(dados.receita)}</p></CardContent></Card>
   <Card className="border-border bg-card"><CardContent className="p-4"><p className="flex items-center gap-2 text-xs text-muted-foreground"><Package className="h-4 w-4"/>Custo dos produtos</p><p className="mt-2 text-xl font-bold text-amber-400">{money(dados.custo)}</p></CardContent></Card>
   <Card className="border-border bg-card"><CardContent className="p-4"><p className="flex items-center gap-2 text-xs text-muted-foreground"><TrendingUp className="h-4 w-4"/>Lucro bruto</p><p className={`mt-2 text-xl font-bold ${lucroCompleto?'text-emerald-400':'text-gray-400'}`}>{lucroCompleto?money(dados.lucro):'Incompleto'}</p></CardContent></Card>
   <Card className="border-border bg-card"><CardContent className="p-4"><p className="flex items-center gap-2 text-xs text-muted-foreground"><Wallet className="h-4 w-4"/>Vendas analisadas</p><p className="mt-2 text-xl font-bold text-white">{dados.vendas.length}</p></CardContent></Card>
  </div>

  {!lucroCompleto&&<p className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-400">Existem {dados.itensSemCusto} item(ns) sem custo histórico registrado. O lucro bruto está incompleto e não deve ser considerado definitivo.</p>}

  <Card className="border-border bg-card">
   <CardHeader><CardTitle style={{color:GREEN}}>Lucratividade por produto</CardTitle></CardHeader>
   <CardContent className="overflow-x-auto p-0">
    <table className="w-full min-w-[750px] text-sm">
     <thead><tr className="border-y border-border bg-muted/30 text-left text-muted-foreground"><th className="p-3">Produto</th><th className="p-3 text-right">Quantidade</th><th className="p-3 text-right">Receita</th><th className="p-3 text-right">Custo</th><th className="p-3 text-right">Lucro bruto</th></tr></thead>
     <tbody>
      {loading?<tr><td colSpan={5} className="p-8 text-center"><Loader2 className="mx-auto animate-spin"/></td></tr>:dados.produtos.length?dados.produtos.map(p=><tr key={p.id} className="border-b border-border"><td className="p-3">{p.nome}</td><td className="p-3 text-right">{p.quantidade.toLocaleString('pt-BR')}</td><td className="p-3 text-right">{money(p.receita)}</td><td className="p-3 text-right">{money(p.custo)}</td><td className={`p-3 text-right font-semibold ${p.semCusto?'text-amber-400':'text-emerald-400'}`}>{p.semCusto?'Incompleto':money(p.receita-p.custo)}</td></tr>):<tr><td colSpan={5} className="p-8 text-center text-muted-foreground">Nenhum produto encontrado.</td></tr>}
     </tbody>
    </table>
   </CardContent>
  </Card>

  <Card className="border-border bg-card">
   <CardHeader><CardTitle style={{color:GREEN}}>Lucratividade por venda</CardTitle></CardHeader>
   <CardContent className="overflow-x-auto p-0">
    <table className="w-full min-w-[750px] text-sm">
     <thead><tr className="border-y border-border bg-muted/30 text-left text-muted-foreground"><th className="p-3">Data</th><th className="p-3">Venda</th><th className="p-3 text-right">Receita</th><th className="p-3 text-right">Custo</th><th className="p-3 text-right">Lucro bruto</th></tr></thead>
     <tbody>
      {loading?<tr><td colSpan={5} className="p-8 text-center"><Loader2 className="mx-auto animate-spin"/></td></tr>:dados.vendas.length?dados.vendas.map(v=><tr key={v.id} className="border-b border-border"><td className="p-3">{dateBR(v.data_venda)}</td><td className="p-3">{v.id.slice(0,8).toUpperCase()}</td><td className="p-3 text-right">{money(v.receita)}</td><td className="p-3 text-right">{money(v.custo)}</td><td className={`p-3 text-right font-semibold ${v.semCusto?'text-amber-400':'text-emerald-400'}`}>{v.semCusto?'Incompleto':money(v.lucro)}</td></tr>):<tr><td colSpan={5} className="p-8 text-center text-muted-foreground">Nenhuma venda encontrada.</td></tr>}
     </tbody>
    </table>
   </CardContent>
  </Card>
 </div>;
}
