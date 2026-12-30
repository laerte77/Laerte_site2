import React,{useState,useEffect,useCallback}from'react';
import{Plus,Trash2,Save}from'lucide-react';
import{supabase}from'@/lib/customSupabaseClient';
import{useAuth}from'@/contexts/SupabaseAuthContext';
import{getAccessibleDataQuery}from'@/lib/dataAccessUtils';
import{useToast}from'@/components/ui/use-toast';
import{Button}from'@/components/ui/button';
import{Input}from'@/components/ui/input';
import{Label}from'@/components/ui/label';
import{Card,CardContent,CardHeader,CardTitle}from'@/components/ui/card';

const hoje=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date());
const brl=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const novoItem=()=>({insumo_id:'',quantidade:'1',valor_unitario:'0'});

export default function CadastroCompras(){
 const{user,isAdmin,activeOrganization,organizationLoading}=useAuth(),{toast}=useToast();
 const organizationId=activeOrganization?.id||null;
 const[insumos,setInsumos]=useState([]);
 const[data,setData]=useState(hoje());
 const[descricao,setDescricao]=useState('');
 const[observacoes,setObservacoes]=useState('');
 const[forma,setForma]=useState('PIX');
 const[parcelas,setParcelas]=useState('1');
 const[vencimento,setVencimento]=useState(hoje());
 const[itens,setItens]=useState([novoItem()]);
 const[loading,setLoading]=useState(false);
 const[carregandoInsumos,setCarregandoInsumos]=useState(false);

 const carregarInsumos=useCallback(async()=>{
  if(!user?.id||organizationLoading||!organizationId){setInsumos([]);return}
  setCarregandoInsumos(true);
  try{
   const{data,error}=await getAccessibleDataQuery(user.id,isAdmin,'lm_insumos','id,nome,unidade',organizationId).eq('ativo',true).order('nome');
   if(error)throw error;
   setInsumos(data||[]);
  }catch(error){
   setInsumos([]);
   toast({title:'Erro ao carregar insumos',description:error.message,variant:'destructive'});
  }finally{setCarregandoInsumos(false)}
 },[user?.id,isAdmin,organizationId,organizationLoading,toast]);

 useEffect(()=>{carregarInsumos()},[carregarInsumos]);

 const alterar=(i,campo,valor)=>setItens(old=>old.map((x,n)=>n===i?{...x,[campo]:valor}:x));
 const total=itens.reduce((s,x)=>s+(Number(x.quantidade)||0)*(Number(x.valor_unitario)||0),0);

 const salvar=async e=>{
  e.preventDefault();
  if(!user?.id||organizationLoading||!organizationId){
   toast({title:'Organização não disponível',description:'Selecione uma organização antes de cadastrar.',variant:'destructive'});return;
  }
  if(!descricao.trim())return;
  if(!itens.length||itens.some(x=>!insumos.some(a=>String(a.id)===String(x.insumo_id))||!Number.isFinite(Number(x.quantidade))||Number(x.quantidade)<=0||!Number.isFinite(Number(x.valor_unitario))||Number(x.valor_unitario)<0)){
   toast({title:'Confira os materiais',description:'Selecione insumos da organização ativa e informe quantidades e preços válidos.',variant:'destructive'});return;
  }
  if(!Number.isInteger(Number(parcelas))||Number(parcelas)<1||Number(parcelas)>48){
   toast({title:'Parcelas inválidas',description:'Informe de 1 a 48 parcelas.',variant:'destructive'});return;
  }
  setLoading(true);
  try{
   const payload=itens.map(x=>({insumo_id:x.insumo_id,quantidade:Number(x.quantidade),valor_unitario:Number(x.valor_unitario)}));
   const{error}=await supabase.rpc('lm_criar_compra',{
    p_data:data,
    p_descricao:descricao.trim(),
    p_itens:payload,
    p_organizacao_id:organizationId,
    p_observacoes:observacoes||null,
    p_forma:forma,
    p_parcelas:Number(parcelas),
    p_vencimento:vencimento||null
   });
   if(error)throw error;
   toast({title:'Compra cadastrada',description:`Compra registrada com sucesso. Total: ${brl(total)}.`});
   setDescricao('');setObservacoes('');setForma('PIX');setParcelas('1');setVencimento(hoje());setData(hoje());setItens([novoItem()]);
   await carregarInsumos();
  }catch(error){
   console.error('Erro ao cadastrar compra:',error);
   toast({title:'Erro ao cadastrar compra',description:error.message||'Não foi possível registrar a compra.',variant:'destructive'});
  }finally{setLoading(false)}
 };

 return <div className="dark-lm-impressoes mx-auto max-w-5xl space-y-5 py-4">
  <div><p className="text-xs font-semibold uppercase tracking-widest text-cyan-400">Estoque</p><h1 className="text-2xl font-bold">Nova Compra</h1><p className="text-sm text-muted-foreground">Cadastre os materiais comprados. O estoque só aumenta após o recebimento.</p></div>
  <form onSubmit={salvar} className="space-y-5">
   <Card><CardHeader><CardTitle className="text-base">Dados da compra</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2">
    <div><Label>Data da compra</Label><Input type="date" value={data} onChange={e=>setData(e.target.value)} required/></div>
    <div><Label>Descrição</Label><Input value={descricao} onChange={e=>setDescricao(e.target.value)} placeholder="Ex.: Compra de materiais" required/></div>
    <div><Label>Forma de pagamento</Label><select className="h-10 w-full rounded-md border bg-background px-3" value={forma} onChange={e=>setForma(e.target.value)}>{['PIX','DINHEIRO','BOLETO','CARTÃO DE CRÉDITO','CARTÃO DE DÉBITO','TRANSFERÊNCIA'].map(x=><option key={x}>{x}</option>)}</select></div>
    <div><Label>Quantidade de parcelas</Label><Input type="number" min="1" max="48" step="1" value={parcelas} onChange={e=>setParcelas(e.target.value)} required/></div>
    <div><Label>Primeiro vencimento</Label><Input type="date" value={vencimento} onChange={e=>setVencimento(e.target.value)}/></div>
    <div><Label>Observações</Label><Input value={observacoes} onChange={e=>setObservacoes(e.target.value)} placeholder="Opcional"/></div>
   </CardContent></Card>
   <Card><CardHeader className="flex flex-row items-center justify-between"><CardTitle className="text-base">Materiais da compra</CardTitle><Button type="button" size="sm" variant="outline" onClick={()=>setItens(x=>[...x,novoItem()])}><Plus className="mr-1 h-4 w-4"/>Adicionar</Button></CardHeader><CardContent className="space-y-3">
    {carregandoInsumos?<p className="text-sm text-muted-foreground">Carregando insumos...</p>:null}
    {itens.map((x,i)=><div key={i} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
     <div><Label>Insumo</Label><select className="h-10 w-full rounded-md border bg-background px-3" value={x.insumo_id} onChange={e=>alterar(i,'insumo_id',e.target.value)} required disabled={carregandoInsumos||!organizationId}><option value="">Selecione</option>{insumos.map(a=><option key={a.id} value={a.id}>{a.nome} ({a.unidade})</option>)}</select></div>
     <div><Label>Quantidade</Label><Input type="number" min="0.001" step="0.001" value={x.quantidade} onChange={e=>alterar(i,'quantidade',e.target.value)} required/></div>
     <div><Label>Preço unitário (R$)</Label><Input type="number" min="0" step="0.01" value={x.valor_unitario} onChange={e=>alterar(i,'valor_unitario',e.target.value)} required/></div>
     <Button type="button" variant="ghost" size="icon" disabled={itens.length===1} onClick={()=>setItens(old=>old.filter((_,n)=>n!==i))}><Trash2 className="h-4 w-4 text-red-400"/></Button>
     <p className="text-xs text-muted-foreground sm:col-span-4">Subtotal: {brl(Number(x.quantidade)*Number(x.valor_unitario))}</p>
    </div>)}
    <div className="flex justify-end border-t pt-4 text-lg font-bold">Total: <span className="ml-2 text-cyan-400">{brl(total)}</span></div>
   </CardContent></Card>
   <div className="flex justify-end"><Button type="submit" disabled={loading||carregandoInsumos||organizationLoading||!organizationId||!insumos.length}><Save className="mr-2 h-4 w-4"/>{loading?'Salvando...':'Salvar Compra'}</Button></div>
  </form>
 </div>;
}

